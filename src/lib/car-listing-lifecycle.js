import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  moveCarImagesToTrash,
  removeCarImages,
  removeStoredCarImages,
  restoreCarImagesFromTrash,
  storeCarImages,
} from "@/lib/car-image-storage";

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const LISTING_LIFETIME_DAYS = 30;
const LISTING_RETENTION_DAYS = 15;
const LEGACY_IMAGE_DATA_URL_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function getListingLifecycle(publishedAt, now = new Date()) {
  const ageInDays = Math.floor((now.getTime() - new Date(publishedAt).getTime()) / DAY_IN_MS);
  return {
    ageInDays,
    expiresAt: new Date(new Date(publishedAt).getTime() + LISTING_LIFETIME_DAYS * DAY_IN_MS),
    trashAt: new Date(new Date(publishedAt).getTime() + (LISTING_LIFETIME_DAYS + LISTING_RETENTION_DAYS) * DAY_IN_MS),
  };
}

export async function moveListingToTrash(carId, now = new Date()) {
  const [car] = await db.select().from(schema.car).where(eq(schema.car.id, carId)).limit(1);
  if (!car) throw new Error("No se encontró el anuncio.");
  if (car.listingStatus === "TRASH" || car.listingStatus === "PURGED") return false;

  const images = await db.select({ id: schema.carImage.id }).from(schema.carImage).where(eq(schema.carImage.carId, carId));
  const moved = await moveCarImagesToTrash(carId, images.length > 0);
  try {
    await db.transaction(async (tx) => {
      await tx.update(schema.car).set({
        listingStatus: "TRASH",
        trashedAt: now,
        updatedAt: now,
      }).where(eq(schema.car.id, carId));
      await tx.update(schema.carImage).set({ status: "TRASH", trashedAt: now }).where(eq(schema.carImage.carId, carId));
    });
    return true;
  } catch (error) {
    if (moved) await restoreCarImagesFromTrash(carId, images.length > 0);
    throw error;
  }
}

export async function restoreListingFromTrash(carId, now = new Date()) {
  const [car] = await db.select().from(schema.car).where(eq(schema.car.id, carId)).limit(1);
  if (!car || car.listingStatus !== "TRASH" || !car.trashedAt) {
    throw new Error("El anuncio no está disponible en papelera.");
  }
  if (now.getTime() >= new Date(car.trashedAt).getTime() + LISTING_RETENTION_DAYS * DAY_IN_MS) {
    throw new Error("El periodo de recuperación de este anuncio ya terminó.");
  }

  const images = await db.select({ id: schema.carImage.id }).from(schema.carImage).where(eq(schema.carImage.carId, carId));
  const moved = await restoreCarImagesFromTrash(carId, images.length > 0);
  try {
    await db.transaction(async (tx) => {
      await tx.update(schema.car).set({
        listingStatus: "ACTIVE",
        publishedAt: now,
        trashedAt: null,
        updatedAt: now,
      }).where(eq(schema.car.id, carId));
      await tx.update(schema.carImage).set({ status: "ACTIVE", trashedAt: null }).where(eq(schema.carImage.carId, carId));
    });
    return true;
  } catch (error) {
    if (moved) await moveCarImagesToTrash(carId, images.length > 0);
    throw error;
  }
}

export async function processCarListingLifecycle(now = new Date()) {
  const cars = await db.select().from(schema.car).where(inArray(schema.car.listingStatus, ["ACTIVE", "EXPIRED", "TRASH"]));
  const processed = { expired: 0, trashed: 0, purged: 0 };

  for (const car of cars) {
    const legacyImages = (car.images || []).filter((image) =>
      typeof image === "string" && LEGACY_IMAGE_DATA_URL_PATTERN.test(image)
    );
    if (legacyImages.length === 0 || car.listingStatus === "TRASH") continue;

    const storedImages = await storeCarImages(car.id, legacyImages);
    let imageIndex = 0;
    const imageUrls = (car.images || []).map((image) =>
      typeof image === "string" && LEGACY_IMAGE_DATA_URL_PATTERN.test(image)
        ? storedImages[imageIndex++].url
        : image
    );
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.carImage).values(storedImages.map((image) => ({ id: image.id, carId: car.id })));
        await tx.update(schema.car).set({ images: imageUrls, updatedAt: now }).where(eq(schema.car.id, car.id));
      });
    } catch (error) {
      await removeStoredCarImages(car.id, storedImages);
      throw error;
    }
    car.images = imageUrls;
  }

  for (const car of cars) {
    if (car.listingStatus === "TRASH") {
      const retentionEndsAt = car.trashedAt
        ? new Date(car.trashedAt).getTime() + LISTING_RETENTION_DAYS * DAY_IN_MS
        : Number.POSITIVE_INFINITY;
      if (now.getTime() >= retentionEndsAt) {
        await removeCarImages(car.id);
        await db.transaction(async (tx) => {
          await tx.delete(schema.carImage).where(eq(schema.carImage.carId, car.id));
          await tx.update(schema.car).set({
            listingStatus: "PURGED",
            images: [],
            updatedAt: now,
          }).where(and(eq(schema.car.id, car.id), eq(schema.car.listingStatus, "TRASH")));
        });
        processed.purged += 1;
      }
      continue;
    }

    const { ageInDays } = getListingLifecycle(car.publishedAt, now);
    if (ageInDays >= LISTING_LIFETIME_DAYS + LISTING_RETENTION_DAYS) {
      if (await moveListingToTrash(car.id, now)) processed.trashed += 1;
    } else if (ageInDays >= LISTING_LIFETIME_DAYS && car.listingStatus === "ACTIVE") {
      await db.update(schema.car).set({ listingStatus: "EXPIRED", updatedAt: now })
        .where(and(eq(schema.car.id, car.id), eq(schema.car.listingStatus, "ACTIVE")));
      processed.expired += 1;
    }
  }

  return processed;
}
