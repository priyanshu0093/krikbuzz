-- AlterEnum
ALTER TYPE "AICommentaryStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';

-- AlterTable
ALTER TABLE "ai_commentaries"
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_error" TEXT,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "text" SET DEFAULT '';

-- Drop old partial index if present and enforce unique (match_id, ball_seq)
DROP INDEX IF EXISTS "ai_commentaries_match_ball_completed_uidx";
DROP INDEX IF EXISTS "ai_commentaries_match_id_ball_seq_idx";

CREATE UNIQUE INDEX "ai_commentaries_match_id_ball_seq_key"
  ON "ai_commentaries"("match_id", "ball_seq");

CREATE INDEX "ai_commentaries_status_created_at_idx"
  ON "ai_commentaries"("status", "created_at");
