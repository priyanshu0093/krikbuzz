import { describe, expect, it } from 'vitest';
import { formatOversFromLegalBalls } from '../src/repositories/innings.repository.js';

describe('Cricket Overs Calculation', () => {
  it('formats legal ball counts into standard cricket over notation', () => {
    expect(formatOversFromLegalBalls(0)).toBe('0.0');
    expect(formatOversFromLegalBalls(1)).toBe('0.1');
    expect(formatOversFromLegalBalls(5)).toBe('0.5');
    expect(formatOversFromLegalBalls(6)).toBe('1.0');
    expect(formatOversFromLegalBalls(19)).toBe('3.1');
    expect(formatOversFromLegalBalls(120)).toBe('20.0');
  });
});
