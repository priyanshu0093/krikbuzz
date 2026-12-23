-- AlterTable
ALTER TABLE "chat_messages"
  ADD COLUMN "moderation_provider" TEXT,
  ADD COLUMN "moderation_timestamp" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "chat_messages_match_id_created_at_idx" ON "chat_messages"("match_id", "created_at" DESC);
CREATE INDEX "chat_messages_user_id_created_at_idx" ON "chat_messages"("user_id", "created_at" DESC);
CREATE INDEX "chat_messages_match_id_id_idx" ON "chat_messages"("match_id", "id");
