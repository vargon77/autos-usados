"use server";

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { serializeCarData } from "@/lib/helper";
import { analyzeCarImage } from "@/lib/vehiculoIA";

export async function processImageSearch(imageDataUrl) {
  const data = await analyzeCarImage(imageDataUrl, "search");
  if (!data.make && !data.model && !data.bodyType && !data.color) {
    throw new Error("DeepSeek could not identify searchable details in this image.");
  }
  return { success: true, data };
}

export async function getPublicStats() {
  const [cars, reservations] = await Promise.all([
    db.select().from(schema.car).where(eq(schema.car.listingStatus, "ACTIVE")),
    db.select().from(schema.testDriveBooking),
  ]);
  return {
    success: true,
    data: {
      totalCars: cars.length,
      availableCars: cars.filter((car) => car.status === "AVAILABLE").length,
      reservations: reservations.length,
      conversionRate: cars.length ? 100 * (cars.filter((car) => car.status === "SOLD").length / cars.length) : 0,
    },
  };
}

export async function getNewestCars(limit = 4) {
  const cars = await db.select().from(schema.car).where(eq(schema.car.listingStatus, "ACTIVE")).orderBy(desc(schema.car.createdAt)).limit(limit);
  return cars.map(serializeCarData);
}

export async function getFeaturedCars(limit = 4) {
  const cars = await db.select().from(schema.car).where(and(
    eq(schema.car.featured, true),
    eq(schema.car.listingStatus, "ACTIVE"),
  )).orderBy(desc(schema.car.createdAt)).limit(limit);
  return cars.map(serializeCarData);
}
