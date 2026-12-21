-- CreateEnum
CREATE TYPE "CommentaryStatus" AS ENUM ('pending', 'completed', 'fallback', 'failed');

-- AlterTable
ALTER TABLE "balls"
  ADD COLUMN IF NOT EXISTS "commentary_status" "CommentaryStatus" NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS "commentary_model" TEXT,
  ADD COLUMN IF NOT EXISTS "commentary_generated_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "commentary_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "commentary_error" TEXT;

-- AlterTable
ALTER TABLE "innings_summaries"
  ADD COLUMN IF NOT EXISTS "model" TEXT,
  ADD COLUMN IF NOT EXISTS "generated_at" TIMESTAMP(3);

-- CreateIndex (helps restart recovery find pending commentary jobs quickly)
CREATE INDEX IF NOT EXISTS "balls_match_id_commentary_status_seq_idx"
  ON "balls" ("match_id", "commentary_status", "seq");
