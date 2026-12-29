"use server";

import { headers } from "next/headers";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { v4 as uuidv4 } from "uuid";

async function getSessionUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Unauthorized");
  return session.user;
}

const MEXICO_TIME_ZONE = "America/Mexico_City";
const ACTIVE_BOOKING_STATUSES = ["PENDING", "CONFIRMED"];

function getMexicoDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MEXICO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getMexicoMinutesOfDay(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MEXICO_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
}

function parseTime(time) {
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export async function bookTestDrive({ carId, bookingDate, startTime, endTime, notes }) {
  const user = await getSessionUser();
  if (typeof bookingDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
    return { success: false, error: "Selecciona una fecha válida." };
  }

  const requestedDate = new Date(`${bookingDate}T00:00:00.000Z`);
  if (Number.isNaN(requestedDate.getTime()) || requestedDate.toISOString().slice(0, 10) !== bookingDate) {
    return { success: false, error: "Selecciona una fecha válida." };
  }

  const today = getMexicoDateKey(new Date());
  const maxDate = new Date(`${today}T00:00:00.000Z`);
  maxDate.setUTCDate(maxDate.getUTCDate() + 15);
  const maxDateKey = maxDate.toISOString().slice(0, 10);
  if (bookingDate < today || bookingDate > maxDateKey) {
    return { success: false, error: "Solo puedes reservar desde hoy y hasta 15 días adelante." };
  }

  const weekdays = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  const dayOfWeek = weekdays[requestedDate.getUTCDay()];
  const [dealership] = await db.select().from(schema.dealershipInfo).limit(1);
  if (!dealership) {
    return { success: false, error: "La agencia todavía no tiene horarios de atención configurados." };
  }
  const [schedule] = await db
    .select()
    .from(schema.workingHour)
    .where(and(
      eq(schema.workingHour.dealershipId, dealership.id),
      eq(schema.workingHour.dayOfWeek, dayOfWeek)
    ))
    .limit(1);
  if (!schedule?.isOpen) {
    return { success: false, error: "La agencia no atiende en la fecha seleccionada." };
  }

  const openMinute = parseTime(schedule.openTime);
  const closeMinute = parseTime(schedule.closeTime);
  const startMinute = parseTime(startTime);
  const endMinute = parseTime(endTime);
  if (
    openMinute === null ||
    closeMinute === null ||
    startMinute === null ||
    endMinute === null ||
    endMinute - startMinute !== 60 ||
    startMinute < openMinute ||
    endMinute > closeMinute ||
    (startMinute - openMinute) % 60 !== 0
  ) {
    return { success: false, error: "El horario seleccionado no está dentro de las horas de atención." };
  }

  if (bookingDate === today && startMinute <= getMexicoMinutesOfDay(new Date())) {
    return { success: false, error: "Ese horario ya pasó. Selecciona uno posterior." };
  }

  const [car] = await db.select().from(schema.car).where(eq(schema.car.id, carId)).limit(1);
  if (!car || car.status !== "AVAILABLE" || car.listingStatus !== "ACTIVE") {
    return { success: false, error: "Este vehículo ya no está disponible para pruebas de manejo." };
  }

  const bookingCreated = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${carId}), hashtext(${bookingDate}))`);
    const existingBookings = await tx
      .select({
        startTime: schema.testDriveBooking.startTime,
        endTime: schema.testDriveBooking.endTime,
      })
      .from(schema.testDriveBooking)
      .where(and(
        eq(schema.testDriveBooking.carId, carId),
        eq(schema.testDriveBooking.bookingDate, requestedDate),
        inArray(schema.testDriveBooking.status, ACTIVE_BOOKING_STATUSES)
      ));
    const overlaps = existingBookings.some((booking) => {
      const bookedStart = parseTime(booking.startTime);
      const bookedEnd = parseTime(booking.endTime);
      return bookedStart !== null && bookedEnd !== null &&
        startMinute < bookedEnd && endMinute > bookedStart;
    });
    if (overlaps) return false;

    await tx.insert(schema.testDriveBooking).values({
      id: uuidv4(),
      carId,
      userId: user.id,
      bookingDate: requestedDate,
      startTime,
      endTime,
      status: "PENDING",
      notes: notes || null,
    });
    return true;
  });
  if (!bookingCreated) {
    return { success: false, error: "Ese horario acaba de ser reservado. Elige otro disponible." };
  }

  revalidatePath("/reservations");
  revalidatePath(`/cars/${carId}`);
  return {
    success: true,
    message: "Prueba de manejo reservada correctamente.",
    data: { bookingDate, startTime, endTime, notes: notes || "" },
  };
}

export async function getUserTestDrives() {
  const user = await getSessionUser();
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
    })
    .from(schema.testDriveBooking)
    .innerJoin(schema.car, eq(schema.testDriveBooking.carId, schema.car.id))
    .where(eq(schema.testDriveBooking.userId, user.id));
  return {
    success: true,
    data: rows.map(({ booking, car }) => ({ ...booking, car })),
  };
}

export async function cancelTestDrive(bookingId) {
  const user = await getSessionUser();
  await db.update(schema.testDriveBooking).set({ status: "CANCELLED" }).where(and(eq(schema.testDriveBooking.id, bookingId), eq(schema.testDriveBooking.userId, user.id)));
  revalidatePath("/reservations");
  return { success: true };
}
