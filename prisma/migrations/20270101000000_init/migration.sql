-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "BookingState" AS ENUM ('HELD', 'PAID', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('SALDO', 'DEBIT');

-- CreateTable
CREATE TABLE "Profile" (
    "uid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "show" TEXT NOT NULL,
    "film" TEXT NOT NULL,
    "cinema" TEXT NOT NULL,
    "studio" INTEGER NOT NULL,
    "sofa" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "price" INTEGER NOT NULL,
    "fee" INTEGER NOT NULL,
    "method" "PaymentMethod",
    "status" "BookingState" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "paidAt" TIMESTAMPTZ(3),
    "code" TEXT,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateWindow" (
    "bucket" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateWindow_pkey" PRIMARY KEY ("bucket")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_code_key" ON "Booking"("code");

-- CreateIndex
CREATE INDEX "Booking_uid_startsAt_idx" ON "Booking"("uid", "startsAt");

-- CreateIndex
CREATE INDEX "Booking_show_status_idx" ON "Booking"("show", "status");

-- CreateIndex
CREATE INDEX "Booking_status_expiresAt_idx" ON "Booking"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_uid_key_key" ON "Booking"("uid", "key");

-- CreateIndex
CREATE INDEX "RateWindow_until_idx" ON "RateWindow"("until");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_uid_fkey" FOREIGN KEY ("uid") REFERENCES "Profile"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Akun yang memesan bersamaan tetap bersaing untuk satu sofa.
CREATE UNIQUE INDEX "one_live_booking_per_sofa" ON "Booking" ("show", "sofa") WHERE status IN ('HELD', 'PAID');
ALTER TABLE "Booking" ADD CONSTRAINT "booking_payment_state" CHECK (
  ("status" = 'PAID') = ("paidAt" IS NOT NULL AND "method" IS NOT NULL AND "code" IS NOT NULL)
);
