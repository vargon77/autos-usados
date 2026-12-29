"use server";

import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { v4 as uuidv4 } from "uuid";

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Unauthorized");
  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, session.user.id)).limit(1);
  if (!user || user.role !== "ADMIN") throw new Error("Unauthorized");
  return user;
}

export async function getDealershipInfo() {
  const [dealership] = await db.select().from(schema.dealershipInfo).limit(1);
  if (!dealership) return { success: true, data: null };

  const workingHours = await db
    .select()
    .from(schema.workingHour)
    .where(eq(schema.workingHour.dealershipId, dealership.id));

  return { success: true, data: { ...dealership, workingHours } };
}

export async function saveWorkingHours(workingHours) {
  await requireAdmin();
  let [dealership] = await db.select().from(schema.dealershipInfo).limit(1);
  if (!dealership) {
    const id = uuidv4();
    await db.insert(schema.dealershipInfo).values({ id });
    dealership = { id };
  }
  await db.delete(schema.workingHour).where(eq(schema.workingHour.dealershipId, dealership.id));
  if (workingHours.length) {
    await db.insert(schema.workingHour).values(workingHours.map((hour) => ({
      id: uuidv4(),
      dealershipId: dealership.id,
      dayOfWeek: hour.dayOfWeek,
      openTime: hour.openTime,
      closeTime: hour.closeTime,
      isOpen: Boolean(hour.isOpen),
    })));
  }
  revalidatePath("/admin/settings");
  return { success: true };
}

export async function getUsers() {
  await requireAdmin();
  const users = await db.select().from(schema.user);
  return { success: true, data: users };
}

export async function updateUserRole(userId, role) {
  await requireAdmin();
  await db.update(schema.user).set({ role }).where(eq(schema.user.id, userId));
  revalidatePath("/admin/settings");
  return { success: true };
}
