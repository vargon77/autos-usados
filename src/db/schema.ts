import { pgTable, text, timestamp, boolean, integer, numeric, pgEnum, unique } from "drizzle-orm/pg-core";

// --- Enums del antiguo Prisma ---
export const userRoleEnum = pgEnum("user_role", ["USER", "ADMIN"]);
export const carStatusEnum = pgEnum("car_status", ["AVAILABLE", "UNAVAILABLE", "SOLD"]);
export const dayOfWeekEnum = pgEnum("day_of_week", ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]);
export const bookingStatusEnum = pgEnum("booking_status", ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"]);
export const listingLifecycleStatusEnum = pgEnum("listing_lifecycle_status", ["ACTIVE", "EXPIRED", "TRASH", "PURGED"]);
export const carImageStatusEnum = pgEnum("car_image_status", ["ACTIVE", "TRASH"]);

// --- Tablas de Better Auth (Obligatorias) ---
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false),
  image: text("image"), // Reemplaza a imageUrl
  phone: text("phone"),
  role: userRoleEnum("role").default("USER"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// --- Tablas de la Aplicación (Traducción fiel de Prisma) ---
export const car = pgTable("car", {
  id: text("id").primaryKey(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  year: integer("year").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  mileage: integer("mileage").notNull(),
  color: text("color").notNull(),
  fuelType: text("fuel_type").notNull(),
  transmission: text("transmission").notNull(),
  bodyType: text("body_type").notNull(),
  vin: text("vin"),
  version: text("version"),
  motorization: text("motorization"),
  damages: text("damages"),
  seats: integer("seats"),
  description: text("description").notNull(),
  status: carStatusEnum("status").default("AVAILABLE"),
  listingStatus: listingLifecycleStatusEnum("listing_status").default("ACTIVE").notNull(),
  publishedAt: timestamp("published_at").defaultNow().notNull(),
  trashedAt: timestamp("trashed_at"),
  featured: boolean("featured").default(false),
  images: text("images").array(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const carImage = pgTable("car_image", {
  id: text("id").primaryKey(),
  carId: text("car_id").notNull().references(() => car.id, { onDelete: "cascade" }),
  status: carImageStatusEnum("status").default("ACTIVE").notNull(),
  trashedAt: timestamp("trashed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const dealershipInfo = pgTable("dealership_info", {
  id: text("id").primaryKey(),
  name: text("name").default("Veylo Inc."),
  address: text("address").default("Kanpur, India"),
  phone: text("phone").default("+91 7309548XXX"),
  email: text("email").default("contact@veylo.com"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const workingHour = pgTable("working_hour", {
  id: text("id").primaryKey(),
  dealershipId: text("dealership_id").notNull().references(() => dealershipInfo.id, { onDelete: "cascade" }),
  dayOfWeek: dayOfWeekEnum("day_of_week").notNull(),
  openTime: text("open_time").notNull(),
  closeTime: text("close_time").notNull(),
  isOpen: boolean("is_open").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const userSavedCar = pgTable("user_saved_car", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  carId: text("car_id").notNull().references(() => car.id, { onDelete: "cascade" }),
  savedAt: timestamp("saved_at").defaultNow(),
}, (t) => [unique().on(t.userId, t.carId)]);

export const testDriveBooking = pgTable("test_drive_booking", {
  id: text("id").primaryKey(),
  carId: text("car_id").notNull().references(() => car.id),
  userId: text("user_id").notNull().references(() => user.id),
  bookingDate: timestamp("booking_date", { mode: "date" }).notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  status: bookingStatusEnum("status").default("PENDING"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const contactRequest = pgTable("contact_request", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});