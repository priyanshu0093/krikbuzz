-- AlterTable
ALTER TABLE "refresh_tokens"
  ADD COLUMN "family_id" TEXT NOT NULL,
  ADD COLUMN "replaced_by_token_id" TEXT;

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");
