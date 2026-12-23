-- AlterTable
ALTER TABLE "matches"
  ADD COLUMN "team_a_players" JSONB,
  ADD COLUMN "team_b_players" JSONB;

-- AlterTable
ALTER TABLE "balls"
  ADD COLUMN "secondary_extras" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "secondary_extra_type" "ExtraType",
  ADD COLUMN "total_runs" INTEGER NOT NULL DEFAULT 0;

-- Check constraints
ALTER TABLE "balls"
  ADD CONSTRAINT "balls_secondary_extras_check" CHECK ("secondary_extras" >= 0),
  ADD CONSTRAINT "balls_total_runs_check" CHECK ("total_runs" >= 0);

-- CreateIndex
CREATE INDEX "matches_team_a_idx" ON "matches"("team_a");
CREATE INDEX "matches_team_b_idx" ON "matches"("team_b");
CREATE INDEX "balls_innings_id_seq_idx" ON "balls"("innings_id", "seq");
