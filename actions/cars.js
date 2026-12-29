"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { serializeCarData } from "@/lib/helper";
import { v4 as uuidv4 } from "uuid";
import { analyzeCarImage, decodeVinWithDeepSeek } from "@/lib/vehiculoIA";
import { removeCarImages, storeCarImages } from "@/lib/car-image-storage";
import { getListingLifecycle, moveListingToTrash, restoreListingFromTrash } from "@/lib/car-listing-lifecycle";
import { buildPriceSuggestion, valuar } from "@/lib/valuacion";

const MAX_CAR_IMAGES = 10;
const MAX_IMAGE_DATA_URL_LENGTH = 700_000;
const MAX_TOTAL_IMAGE_DATA_URL_LENGTH = 7_000_000;
const IMAGE_DATA_URL_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function getMexicoDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Unauthorized");
  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, session.user.id)).limit(1);
  if (!user || user.role !== "ADMIN") throw new Error("Unauthorized");
  return session.user;
}

export async function addCar({ carData, images = [] }) {
  try {
    await requireAdmin();
    if (!Array.isArray(images) || images.length > MAX_CAR_IMAGES) {
      return { success: false, error: `Puedes agregar hasta ${MAX_CAR_IMAGES} fotos por vehículo.` };
    }
    const totalImageLength = images.reduce((total, image) => {
      if (
        typeof image !== "string" ||
        image.length > MAX_IMAGE_DATA_URL_LENGTH ||
        !IMAGE_DATA_URL_PATTERN.test(image)
      ) {
        throw new Error("Una o más fotos no tienen un formato válido. Vuelve a seleccionarlas.");
      }
      return total + image.length;
    }, 0);
    if (totalImageLength > MAX_TOTAL_IMAGE_DATA_URL_LENGTH) {
      return { success: false, error: "El tamaño total de las fotos es demasiado grande. Quita algunas y vuelve a intentar." };
    }

    const carId = uuidv4();
    const storedImages = await storeCarImages(carId, images);
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.car).values({
          id: carId,
          make: carData.make,
          model: carData.model,
          year: Number(carData.year),
          price: String(carData.price),
          mileage: Number(carData.mileage),
          color: carData.color,
          fuelType: carData.fuelType,
          transmission: carData.transmission,
          bodyType: carData.bodyType,
          vin: carData.vin || null,
          version: carData.version || null,
          motorization: carData.motorization || null,
          damages: carData.damages || null,
          seats: carData.seats ? Number(carData.seats) : null,
          description: carData.description,
          status: carData.status,
          featured: Boolean(carData.featured),
          publishedAt: new Date(),
          images: storedImages.map((image) => image.url),
        });
        if (storedImages.length > 0) {
          await tx.insert(schema.carImage).values(storedImages.map((image) => ({
            id: image.id,
            carId,
          })));
        }
      });
    } catch (error) {
      await removeCarImages(carId);
      throw error;
    }
    revalidatePath("/admin/cars");
    return { success: true, message: "Car added successfully" };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function processCarImageWithAI(imageDataUrl) {
  try {
    await requireAdmin();
    return { success: true, data: await analyzeCarImage(imageDataUrl, "listing") };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function decodeCarVin(vin) {
  try {
    await requireAdmin();
    return { success: true, data: await decodeVinWithDeepSeek(vin) };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function suggestCarPrice({ target, comparables, conditionReserve = 0 } = {}) {
  try {
    await requireAdmin();
    if (!Array.isArray(comparables) || comparables.length > 50) {
      return { success: false, error: "Captura hasta 50 comparables por consulta." };
    }
    if (!target) return { success: false, error: "Completa los datos del vehículo antes de calcular." };
    const year = Number(target.year);
    const mileage = Number(target.mileage);
    if (
      typeof target.make !== "string" ||
      !target.make.trim() ||
      typeof target.model !== "string" ||
      !target.model.trim() ||
      !Number.isInteger(year) ||
      year < 1980 ||
      year > new Date().getFullYear() + 1 ||
      !Number.isFinite(mileage) ||
      mileage < 0
    ) {
      return { success: false, error: "Completa marca, modelo, año y kilometraje del vehículo." };
    }

    const consultationDate = getMexicoDateKey();
    const listings = comparables.map((item) => ({
      fuente: "captura_manual",
      url: item.url,
      precio: Number(item.price),
      moneda: "MXN",
      fechaConsulta: consultationDate,
      fechaPublicacion: item.publishedAt,
      marca: item.make,
      modelo: item.model,
      anio: Number(item.year),
      version: item.version || "",
      km: item.mileage === "" ? null : Number(item.mileage),
      estado: item.state || "",
      tipoVendedor: item.sellerType || "desconocido",
    }));
    const valuation = valuar({
      marca: target.make,
      modelo: target.model,
      anio: year,
      version: target.version || "",
      km: mileage,
      estado: target.state || "",
      identidadConfirmada: Boolean(target.identityConfirmed),
    }, listings, {
      fechaValuacion: consultationDate,
      factorCierre: 1,
    });
    const suggestion = buildPriceSuggestion(valuation, Number(conditionReserve), 5000);
    const prices = valuation.comparablesUsados.map((item) => item.precioAjustado);

    return {
      success: true,
      data: {
        suggestion,
        suggestionReason: suggestion
          ? null
          : valuation.confianza === "insuficiente"
            ? "insufficient_comparables"
            : "condition_reserve_exceeds_reference",
        confidence: valuation.confianza,
        includedCount: valuation.comparablesUsados.length,
        excluded: valuation.comparablesExcluidos.map(({ url, motivo }) => ({ url, motivo })),
        comparables: valuation.comparablesUsados.map((item) => ({
          url: item.url,
          price: item.precio,
          adjustedPrice: item.precioAjustado,
          publishedAt: item.fechaPublicacion,
          make: item.marca,
          model: item.modelo,
          year: item.anio,
          version: item.version,
          mileage: item.km,
          sellerType: item.tipoVendedor,
        })),
        lowestComparable: prices.length ? Math.min(...prices) : null,
        highestComparable: prices.length ? Math.max(...prices) : null,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function getCars(search = "") {
  const condition = search
    ? and(
      inArray(schema.car.listingStatus, ["ACTIVE", "EXPIRED"]),
      or(ilike(schema.car.make, `%${search}%`), ilike(schema.car.model, `%${search}%`), ilike(schema.car.color, `%${search}%`)),
    )
    : inArray(schema.car.listingStatus, ["ACTIVE", "EXPIRED"]);
  const cars = await db.select().from(schema.car).where(condition).orderBy(desc(schema.car.createdAt));
  return { success: true, data: cars.map(serializeCarData) };
}

export async function getLifecycleCars() {
  await requireAdmin();
  const cars = await db.select().from(schema.car)
    .where(inArray(schema.car.listingStatus, ["ACTIVE", "EXPIRED", "TRASH"]))
    .orderBy(desc(schema.car.publishedAt));
  const now = new Date();
  return {
    success: true,
    data: cars
      .map((car) => {
        const lifecycle = getListingLifecycle(car.publishedAt, now);
        return {
          ...serializeCarData(car),
          ...lifecycle,
          expiresAt: lifecycle.expiresAt.toISOString(),
          trashAt: lifecycle.trashAt.toISOString(),
          recoverUntil: car.trashedAt
            ? new Date(new Date(car.trashedAt).getTime() + 15 * 24 * 60 * 60 * 1000).toISOString()
            : null,
        };
      })
      .filter((car) => car.listingStatus !== "ACTIVE" || car.ageInDays >= 23),
  };
}

export async function restoreCarListing(id) {
  try {
    await requireAdmin();
    await restoreListingFromTrash(id);
    revalidatePath("/admin/cars");
    revalidatePath("/admin");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function deleteCar(id) {
  try {
    await requireAdmin();
    await moveListingToTrash(id);
    revalidatePath("/admin/cars");
    revalidatePath("/admin");
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateCarStatus(id, { status, featured }) {
  try {
    await requireAdmin();
    await db.update(schema.car).set({ status, featured }).where(eq(schema.car.id, id));
    revalidatePath("/admin/cars");
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
