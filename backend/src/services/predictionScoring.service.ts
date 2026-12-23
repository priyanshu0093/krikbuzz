import type { PredictionBucket } from '@prisma/client';
import { BadRequestError } from '../utils/errors.js';

export type BucketLabel = '0-5' | '6-10' | '11+';

const LABEL_TO_BUCKET: Record<BucketLabel, PredictionBucket> = {
  '0-5': 'ZERO_TO_FIVE',
  '6-10': 'SIX_TO_TEN',
  '11+': 'ELEVEN_PLUS',
};

const BUCKET_TO_LABEL: Record<PredictionBucket, BucketLabel> = {
  ZERO_TO_FIVE: '0-5',
  SIX_TO_TEN: '6-10',
  ELEVEN_PLUS: '11+',
};

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  ZERO_TO_FIVE: 0,
  SIX_TO_TEN: 1,
  ELEVEN_PLUS: 2,
};

export function parsePredictionBucket(label: string): PredictionBucket {
  const mapped = LABEL_TO_BUCKET[label as BucketLabel];
  if (!mapped) {
    throw new BadRequestError(`Invalid prediction bucket: ${label}`);
  }
  return mapped;
}

export function formatPredictionBucket(bucket: PredictionBucket): BucketLabel {
  return BUCKET_TO_LABEL[bucket];
}

export function determineBucket(totalOverRuns: number): PredictionBucket {
  if (totalOverRuns <= 5) {
    return 'ZERO_TO_FIVE';
  }
  if (totalOverRuns <= 10) {
    return 'SIX_TO_TEN';
  }
  return 'ELEVEN_PLUS';
}

export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): number {
  const distance = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (distance === 0) {
    return 10;
  }
  if (distance === 1) {
    return 3;
  }
  return 0;
}
