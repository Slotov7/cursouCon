-- Add optional support text (texto de apoio) for reading comprehension questions
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "supportTextMarkdown" TEXT;
