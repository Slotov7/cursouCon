-- AlterTable
ALTER TABLE "UserPreference"
ADD COLUMN "weeklyGoalMinutes" INTEGER NOT NULL DEFAULT 1200,
ADD COLUMN "monthlyGoalMinutes" INTEGER NOT NULL DEFAULT 4800,
ADD COLUMN "reviewIntervalsDays" INTEGER[] DEFAULT ARRAY[1, 7, 30]::INTEGER[],
ADD COLUMN "weeklyRoutineJson" JSONB,
ADD COLUMN "uiSettingsJson" JSONB;

-- AlterTable
ALTER TABLE "StudySession"
ADD COLUMN "pagesRead" INTEGER,
ADD COLUMN "videoLessonsCount" INTEGER;

-- CreateTable
CREATE TABLE "ExternalSimulation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "board" TEXT,
    "takenOn" TEXT NOT NULL,
    "totalQuestions" INTEGER NOT NULL,
    "correctCount" INTEGER NOT NULL,
    "wrongCount" INTEGER NOT NULL,
    "blankCount" INTEGER NOT NULL DEFAULT 0,
    "netScore" DOUBLE PRECISION,
    "notes" TEXT,
    "subjectsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalSimulation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalSimulation_userId_takenOn_idx" ON "ExternalSimulation"("userId", "takenOn");

-- AddForeignKey
ALTER TABLE "ExternalSimulation" ADD CONSTRAINT "ExternalSimulation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
