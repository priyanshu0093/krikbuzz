-- CreateEnum
CREATE TYPE "MatchSource" AS ENUM ('SIMULATOR', 'EXTERNAL');

-- AlterTable
ALTER TABLE "matches"
  ADD COLUMN "source" "MatchSource" NOT NULL DEFAULT 'SIMULATOR',
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "external_match_id" TEXT,
  ADD COLUMN "external_status_text" TEXT,
  ADD COLUMN "last_synced_at" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "matches_provider_external_match_id_key" ON "matches"("provider", "external_match_id");

-- CreateIndex
CREATE INDEX "matches_source_status_idx" ON "matches"("source", "status");
