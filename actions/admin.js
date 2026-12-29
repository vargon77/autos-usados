"use server";

import { headers } from "next/headers";
import { desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { serializeCarData } from "@/lib/helper";

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Unauthorized");
  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, session.user.id)).limit(1);
  if (!user || user.role !== "ADMIN") throw new Error("Unauthorized");
  return user;
}

export async function getAdmin() {
  try {
    const user = await requireAdmin();
    return { authorized: true, user };
  } catch {
    return { authorized: false, reason: "not-admin" };
  }
}

export async function getAdminTestDrives() {
  await requireAdmin();
  const rows = await db
    .select({
      booking: schema.testDriveBooking,
      car: {
        id: schema.car.id,
        make: schema.car.make,
        model: schema.car.model,
        year: schema.car.year,
        images: schema.car.images,
      },
      user: {
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
      },
    })
    .from(schema.testDriveBooking)
    .innerJoin(schema.car, eq(schema.testDriveBooking.carId, schema.car.id))
    .innerJoin(schema.user, eq(schema.testDriveBooking.userId, schema.user.id))
    .orderBy(desc(schema.testDriveBooking.createdAt));
  return {
    success: true,
    data: rows.map(({ booking, car, user }) => ({ ...booking, car, user })),
  };
}

export async function updateTestDriveStatus(bookingId, status) {
  await requireAdmin();
  await db.update(schema.testDriveBooking).set({ status }).where(eq(schema.testDriveBooking.id, bookingId));
  revalidatePath("/admin/test-drives");
  return { success: true };
}

export async function getDashboardData() {
  await requireAdmin();
  const cars = await db.select().from(schema.car)
    .where(inArray(schema.car.listingStatus, ["ACTIVE", "EXPIRED"]));
  const testDrives = await db.select().from(schema.testDriveBooking);
  return {
    success: true,
    data: {
      cars: {
        total: cars.length,
        available: cars.filter((car) => car.status === "AVAILABLE").length,
        sold: cars.filter((car) => car.status === "SOLD").length,
        unavailable: cars.filter((car) => car.status === "UNAVAILABLE").length,
        featured: cars.filter((car) => car.featured).length,
      },
      testDrives: {
        total: testDrives.length,
        pending: testDrives.filter((item) => item.status === "PENDING").length,
        confirmed: testDrives.filter((item) => item.status === "CONFIRMED").length,
        completed: testDrives.filter((item) => item.status === "COMPLETED").length,
        cancelled: testDrives.filter((item) => item.status === "CANCELLED").length,
        noShow: testDrives.filter((item) => item.status === "NO_SHOW").length,
      },
    },
  };
}
