"use server";

import { db } from "@/db";
import * as schema from "@/db/schema";
import { v4 as uuidv4 } from "uuid";

export async function submitContactRequest({ name, email, subject, message }) {
  await db.insert(schema.contactRequest).values({ id: uuidv4(), name, email, subject, message });
  return { success: true };
}
