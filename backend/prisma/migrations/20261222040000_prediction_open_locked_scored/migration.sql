-- AlterEnum: Replace PredictionStatus (PENDING, SETTLED, VOID) with (OPEN, LOCKED, SCORED)
CREATE TYPE "PredictionStatus_new" AS ENUM ('OPEN', 'LOCKED', 'SCORED');

ALTER TABLE "predictions" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "predictions"
  ALTER COLUMN "status" TYPE "PredictionStatus_new"
  USING (
    CASE "status"::text
      WHEN 'PENDING' THEN 'OPEN'
      WHEN 'SETTLED' THEN 'SCORED'
      ELSE 'OPEN'
    END
  )::"PredictionStatus_new";

ALTER TYPE "PredictionStatus" RENAME TO "PredictionStatus_old";
ALTER TYPE "PredictionStatus_new" RENAME TO "PredictionStatus";
DROP TYPE "PredictionStatus_old";

ALTER TABLE "predictions" ALTER COLUMN "status" SET DEFAULT 'OPEN';
