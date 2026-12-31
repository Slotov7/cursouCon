ALTER TABLE "StudySession"
ADD COLUMN "pausedStartedAt" TIMESTAMP(3);

CREATE TABLE "FlashcardReviewOperation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "flashcardId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "rating" TEXT NOT NULL,
    "today" TEXT NOT NULL,
    "resultSubjectId" TEXT,
    "resultFront" TEXT NOT NULL,
    "resultBack" TEXT NOT NULL,
    "resultIntervalDays" INTEGER NOT NULL,
    "resultEase" INTEGER NOT NULL,
    "resultRepetitions" INTEGER NOT NULL,
    "resultDueDate" TEXT NOT NULL,
    "resultAlgorithmVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlashcardReviewOperation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FlashcardReviewOperation_userId_operationId_key"
ON "FlashcardReviewOperation"("userId", "operationId");

ALTER TABLE "FlashcardReviewOperation"
ADD CONSTRAINT "FlashcardReviewOperation_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FlashcardReviewOperation"
ADD CONSTRAINT "FlashcardReviewOperation_flashcardId_fkey"
FOREIGN KEY ("flashcardId") REFERENCES "Flashcard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
