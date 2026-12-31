-- AlterTable
ALTER TABLE "Notebook" ADD COLUMN "filterJson" JSONB;

-- AlterTable
ALTER TABLE "ManualContest"
  ALTER COLUMN "status" SET DEFAULT 'expected',
  ADD COLUMN "sourceUrl" TEXT,
  ADD COLUMN "registrationStartsOn" TEXT,
  ADD COLUMN "feeDeadline" TEXT,
  ADD COLUMN "notes" TEXT;
