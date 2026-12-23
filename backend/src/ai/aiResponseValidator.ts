export function validateCommentaryText(
  rawText: string,
  ball: { runs: number; isWicket: boolean },
): { valid: boolean; text: string; reason?: string } {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text || text.length < 5) {
    return { valid: false, text: '', reason: 'Commentary too short' };
  }
  if (text.length > 280) {
    return { valid: false, text: text.slice(0, 280), reason: 'Commentary exceeds 280 chars' };
  }
  if (text.includes('```')) {
    return { valid: false, text: '', reason: 'Unexpected markdown code block' };
  }

  // Prevent contradictory outcome hallucinations
  if (ball.runs !== 6 && /\bsix\b/i.test(text)) {
    return { valid: false, text: '', reason: 'Commentary mentions six on non-six delivery' };
  }
  if (!ball.isWicket && /\b(wicket|bowled|caught|lbw|stumped|run out)\b/i.test(text)) {
    return { valid: false, text: '', reason: 'Commentary mentions wicket on non-wicket delivery' };
  }

  return { valid: true, text };
}

export function validateGroundedNumericClaims(
  answer: string,
  allowedNumbers: Set<string>,
): { valid: boolean; reason?: string } {
  const trimmed = answer.trim();
  if (!trimmed || trimmed.length > 1000) {
    return { valid: false, reason: 'Answer empty or too long' };
  }

  const matches = trimmed.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  for (const num of matches) {
    // Normalize trailing .0 if needed or check exact string
    if (!allowedNumbers.has(num)) {
      return {
        valid: false,
        reason: `Unverified numeric claim '${num}' not present in retrieved match facts`,
      };
    }
  }

  return { valid: true };
}
