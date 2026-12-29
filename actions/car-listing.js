"use server";

import { headers } from "next/headers";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { serializeCarData } from "@/lib/helper";
import { v4 as uuidv4 } from "uuid";

async function getSessionUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

export async function getCarFilters() {
  const cars = await db.select().from(schema.car).where(eq(schema.car.listingStatus, "ACTIVE"));
  return {
    success: true,
    data: {
      makes: [...new Set(cars.map((car) => car.make))],
      bodyTypes: [...new Set(cars.map((car) => car.bodyType))],
      fuelTypes: [...new Set(cars.map((car) => car.fuelType))],
      transmissions: [...new Set(cars.map((car) => car.transmission))],
      priceRange: {
        min: 0,
        max: Math.max(0, ...cars.map((car) => Number(car.price))),
      },
    },
  };
}

export async function getCars({ search = "", make = "", bodyType = "", fuelType = "", transmission = "", color = "", minPrice = "", maxPrice = "", sortBy = "newest", page = 1, limit = 12 } = {}) {
  let cars = await db.select().from(schema.car).where(eq(schema.car.listingStatus, "ACTIVE"));
  if (search) cars = cars.filter((car) => `${car.make} ${car.model} ${car.color}`.toLowerCase().includes(search.toLowerCase()));
  if (make) cars = cars.filter((car) => car.make === make);
  if (bodyType) cars = cars.filter((car) => car.bodyType === bodyType);
  if (fuelType) cars = cars.filter((car) => car.fuelType === fuelType);
  if (transmission) cars = cars.filter((car) => car.transmission === transmission);
  if (color) cars = cars.filter((car) => car.color.toLowerCase().includes(color.toLowerCase()));
  if (minPrice) cars = cars.filter((car) => Number(car.price) >= Number(minPrice));
  if (maxPrice) cars = cars.filter((car) => Number(car.price) <= Number(maxPrice));
  if (sortBy === "priceAsc") cars.sort((a, b) => Number(a.price) - Number(b.price));
  else if (sortBy === "priceDesc") cars.sort((a, b) => Number(b.price) - Number(a.price));
  else cars.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const total = cars.length;
  const start = (Number(page) - 1) * Number(limit);
  const pageCars = cars.slice(start, start + Number(limit));
  const user = await getSessionUser();
  const saved = user ? await db.select().from(schema.userSavedCar).where(eq(schema.userSavedCar.userId, user.id)) : [];
  const savedIds = new Set(saved.map((item) => item.carId));
  return {
    success: true,
    data: pageCars.map((car) => ({ ...serializeCarData(car), wishlisted: savedIds.has(car.id) })),
    pagination: { total, page: Number(page), limit: Number(limit), pages: Math.ceil(total / Number(limit)) },
  };
}

export async function toggleSavedCar(carId) {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  const [existing] = await db.select().from(schema.userSavedCar).where(and(eq(schema.userSavedCar.userId, user.id), eq(schema.userSavedCar.carId, carId))).limit(1);
  if (existing) {
    await db.delete(schema.userSavedCar).where(eq(schema.userSavedCar.id, existing.id));
    return { success: true, saved: false, message: "Removed from wishlist" };
  }
  await db.insert(schema.userSavedCar).values({ id: uuidv4(), userId: user.id, carId });
  return { success: true, saved: true, message: "Added to wishlist" };
}

export async function getCarById(carId) {
  const [car] = await db.select().from(schema.car).where(and(
    eq(schema.car.id, carId),
    eq(schema.car.listingStatus, "ACTIVE"),
  )).limit(1);
  if (!car) throw new Error("Car not found");
  const user = await getSessionUser();
  const saved = user ? await db.select().from(schema.userSavedCar).where(and(eq(schema.userSavedCar.userId, user.id), eq(schema.userSavedCar.carId, carId))).limit(1) : [];
  const [dealership] = await db.select().from(schema.dealershipInfo).limit(1);
  const workingHours = dealership
    ? await db.select().from(schema.workingHour).where(eq(schema.workingHour.dealershipId, dealership.id))
    : [];
  const existingBookings = await db
    .select()
    .from(schema.testDriveBooking)
    .where(and(
      eq(schema.testDriveBooking.carId, carId),
      inArray(schema.testDriveBooking.status, ["PENDING", "CONFIRMED"])
    ));
  const userTestDrive = user
    ? existingBookings.find((booking) => booking.userId === user.id) || null
    : null;

  return {
    success: true,
    data: {
      ...serializeCarData(car),
      wishlisted: saved.length > 0,
      testDriveInfo: {
        dealership: dealership ? { ...dealership, workingHours } : null,
        existingBookings: existingBookings.map((booking) => ({
          date: booking.bookingDate.toISOString().slice(0, 10),
          startTime: booking.startTime,
          endTime: booking.endTime,
        })),
        userTestDrive,
      },
    },
  };
}

export async function getSavedCars() {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  const rows = await db.select({ car: schema.car }).from(schema.userSavedCar)
    .innerJoin(schema.car, eq(schema.userSavedCar.carId, schema.car.id))
    .where(and(
      eq(schema.userSavedCar.userId, user.id),
      eq(schema.car.listingStatus, "ACTIVE"),
    ));
  return { success: true, data: rows.map((row) => ({ ...serializeCarData(row.car), wishlisted: true })) };
}
