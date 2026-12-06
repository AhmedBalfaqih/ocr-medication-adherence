-- Follow the Part A class diagram (Figure 5) and keep every row.
-- Written by hand: keys are renamed in place, never dropped and added.
BEGIN;

-- Keys named after their class, with their sequences to match
ALTER TABLE "User" RENAME COLUMN "id" TO "userId";
ALTER SEQUENCE "User_id_seq" RENAME TO "User_userId_seq";
ALTER TABLE "Medicine" RENAME COLUMN "id" TO "medicineId";
ALTER SEQUENCE "Medicine_id_seq" RENAME TO "Medicine_medicineId_seq";
ALTER TABLE "Schedule" RENAME COLUMN "id" TO "scheduleId";
ALTER SEQUENCE "Schedule_id_seq" RENAME TO "Schedule_scheduleId_seq";
ALTER TABLE "Reminder" RENAME COLUMN "id" TO "reminderId";
ALTER SEQUENCE "Reminder_id_seq" RENAME TO "Reminder_reminderId_seq";
ALTER TABLE "DoseLog" RENAME COLUMN "id" TO "logId";
ALTER SEQUENCE "DoseLog_id_seq" RENAME TO "DoseLog_logId_seq";
ALTER TABLE "OCRScan" RENAME COLUMN "id" TO "scanId";
ALTER SEQUENCE "OCRScan_id_seq" RENAME TO "OCRScan_scanId_seq";
ALTER TABLE "PushSubscription" RENAME COLUMN "id" TO "subscriptionId";
ALTER SEQUENCE "PushSubscription_id_seq" RENAME TO "PushSubscription_subscriptionId_seq";
ALTER TABLE "SystemEvent" RENAME COLUMN "id" TO "eventId";
ALTER SEQUENCE "SystemEvent_id_seq" RENAME TO "SystemEvent_eventId_seq";

-- Fixed lists become text with the same values
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE TEXT USING "role"::text;
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'PATIENT';
ALTER TABLE "User" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "User" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
ALTER TABLE "Schedule" ALTER COLUMN "frequency" DROP DEFAULT;
ALTER TABLE "Schedule" ALTER COLUMN "frequency" TYPE TEXT USING "frequency"::text;
ALTER TABLE "Schedule" ALTER COLUMN "frequency" SET DEFAULT 'DAILY';
ALTER TABLE "Reminder" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Reminder" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "Reminder" ALTER COLUMN "status" SET DEFAULT 'PENDING';
ALTER TABLE "DoseLog" ALTER COLUMN "status" TYPE TEXT USING "status"::text;

-- Patient and Administrator inherit User
CREATE TABLE "Patient" (
    "patientId" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "dateOfBirth" DATE,
    "conditions" TEXT,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("patientId")
);

CREATE TABLE "Administrator" (
    "adminId" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "accessLevel" TEXT NOT NULL DEFAULT 'full',

    CONSTRAINT "Administrator_pkey" PRIMARY KEY ("adminId")
);

CREATE UNIQUE INDEX "Patient_userId_key" ON "Patient"("userId");
CREATE UNIQUE INDEX "Administrator_userId_key" ON "Administrator"("userId");

ALTER TABLE "Patient" ADD CONSTRAINT "Patient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Administrator" ADD CONSTRAINT "Administrator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Each patient keeps their date of birth and conditions
INSERT INTO "Patient" ("userId", "dateOfBirth", "conditions")
SELECT "userId", "dateOfBirth", "conditions" FROM "User" WHERE "role" = 'PATIENT' ORDER BY "userId";

INSERT INTO "Administrator" ("userId", "accessLevel")
SELECT "userId", 'full' FROM "User" WHERE "role" = 'ADMIN' ORDER BY "userId";

-- Chosen days move into frequency, such as "1,3" (Sunday is 0)
UPDATE "Schedule"
SET "frequency" = (SELECT string_agg(day::text, ',' ORDER BY day) FROM unnest("daysOfWeek") AS day)
WHERE "frequency" = 'SPECIFIC_DAYS';

-- "HH:mm" text becomes a time of day
ALTER TABLE "Schedule" ALTER COLUMN "time" TYPE TIME(0) USING "time"::time(0);
ALTER TABLE "DoseLog" ALTER COLUMN "time" TYPE TIME(0) USING "time"::time(0);

-- Fields no diagram or table needs
ALTER TABLE "User" DROP COLUMN "timezone", DROP COLUMN "dateOfBirth", DROP COLUMN "conditions", DROP COLUMN "createdAt";
ALTER TABLE "Medicine" DROP COLUMN "source", DROP COLUMN "createdAt", DROP COLUMN "updatedAt";
ALTER TABLE "Schedule" DROP COLUMN "daysOfWeek";
ALTER TABLE "Reminder" DROP COLUMN "sentAt";
ALTER TABLE "DoseLog" DROP COLUMN "loggedAt";
ALTER TABLE "OCRScan" DROP COLUMN "createdAt";
ALTER TABLE "PushSubscription" DROP COLUMN "createdAt";

-- handleIssues() marks an event as handled
ALTER TABLE "SystemEvent" ADD COLUMN "handled" BOOLEAN NOT NULL DEFAULT false;

DROP TYPE "Role";
DROP TYPE "AccountStatus";
DROP TYPE "Frequency";
DROP TYPE "ReminderStatus";
DROP TYPE "DoseStatus";
DROP TYPE "MedicineSource";

COMMIT;
