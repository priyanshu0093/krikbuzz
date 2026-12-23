-- AlterTable
ALTER TABLE "matches"
  ADD COLUMN "next_ball_seq" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_next_ball_seq_check" CHECK ("next_ball_seq" >= 1);
