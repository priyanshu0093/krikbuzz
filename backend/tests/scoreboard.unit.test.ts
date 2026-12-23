import type { Innings } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  calculateOversDecimal,
  calculateRunRate,
  computeInningsScoreboard,
  isDeliveryLegal,
} from '../src/services/scoreboard.service.js';

const baseInnings: Innings = {
  id: 'inn-1',
  matchId: 'demo',
  inningsNumber: 1,
  battingTeam: 'India',
  bowlingTeam: 'Australia',
  totalRuns: 0,
  totalWickets: 0,
  legalBalls: 0,
  extras: 0,
  status: 'IN_PROGRESS',
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('Cricket Scoreboard Engine (Unit)', () => {
  it('handles zero legal balls without division errors', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(5, 0)).toBe(0);
    expect(calculateOversDecimal(0)).toBe(0);

    const sb = computeInningsScoreboard(baseInnings, []);
    expect(sb.totalRuns).toBe(0);
    expect(sb.legalBalls).toBe(0);
    expect(sb.overs).toBe('0.0');
    expect(sb.runRate).toBe(0);
  });

  it('determines legal delivery status accurately', () => {
    expect(isDeliveryLegal('NONE')).toBe(true);
    expect(isDeliveryLegal('BYE')).toBe(true);
    expect(isDeliveryLegal('LEG_BYE')).toBe(true);
    expect(isDeliveryLegal('WIDE')).toBe(false);
    expect(isDeliveryLegal('NO_BALL')).toBe(false);
  });

  it('scores wides, no-balls, byes, leg-byes, boundaries, and wickets accurately', () => {
    const balls = [
      // 1. Legal 4 off bat
      {
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 4,
        extras: 0,
        extraType: 'NONE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 2. Wide (1 extra) -> illegal, no ball faced for batter, charged to bowler
      {
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'WIDE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 3. No-ball (1 extra) + 2 leg-byes -> illegal, 1 ball faced, only no-ball charged to bowler
      {
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'NO_BALL' as const,
        secondaryExtras: 2,
        secondaryExtraType: 'LEG_BYE' as const,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 4. Legal bye (1 extra) -> legal, not batter runs, not charged to bowler
      {
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'BYE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 5. Legal leg-bye (1 extra) -> legal, not batter runs, not charged to bowler
      {
        batter: 'Kohli',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'LEG_BYE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 6. Legal six
      {
        batter: 'Kohli',
        bowler: 'Starc',
        runs: 6,
        extras: 0,
        extraType: 'NONE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
      },
      // 7. Run out on legal ball -> team wicket, NOT credited to bowler
      {
        batter: 'Kohli',
        bowler: 'Starc',
        runs: 1,
        extras: 0,
        extraType: 'NONE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: true,
        wicketType: 'RUN_OUT' as const,
        dismissedPlayer: 'Kohli',
      },
      // 8. Bowled on legal ball -> credited to bowler
      {
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 0,
        extraType: 'NONE' as const,
        secondaryExtras: 0,
        secondaryExtraType: null,
        isLegal: true,
        isWicket: true,
        wicketType: 'BOWLED' as const,
        dismissedPlayer: 'Rohit',
      },
    ];

    const sb = computeInningsScoreboard(baseInnings, balls);

    // Total runs: 4 + 1(wd) + 1(nb) + 2(lb) + 1(b) + 1(lb) + 6 + 1 + 0 = 17
    expect(sb.totalRuns).toBe(17);
    expect(sb.totalWickets).toBe(2);
    expect(sb.legalBalls).toBe(6);
    expect(sb.overs).toBe('1.0');
    expect(sb.oversDecimal).toBe(1);
    expect(sb.runRate).toBe(17);
    expect(sb.extras).toEqual({
      total: 6,
      wides: 1,
      noBalls: 1,
      byes: 1,
      legByes: 3,
      penalty: 0,
    });
    expect(sb.boundaries).toEqual({ fours: 1, sixes: 1 });

    const rohit = sb.batters.find((b) => b.batter === 'Rohit');
    expect(rohit).toEqual({
      batter: 'Rohit',
      runs: 4,
      ballsFaced: 4, // 4, nb, bye, bowled (wide excluded)
      fours: 1,
      sixes: 0,
      strikeRate: 100,
      isOut: true,
      dismissal: 'BOWLED',
    });

    const kohli = sb.batters.find((b) => b.batter === 'Kohli');
    expect(kohli).toEqual({
      batter: 'Kohli',
      runs: 7,
      ballsFaced: 3,
      fours: 0,
      sixes: 1,
      strikeRate: 233.33,
      isOut: true,
      dismissal: 'RUN_OUT',
    });

    const starc = sb.bowlers.find((b) => b.bowler === 'Starc');
    expect(starc).toEqual({
      bowler: 'Starc',
      legalBalls: 6,
      overs: '1.0',
      runsConceded: 13, // 4 + 1(wd) + 1(nb) + 6 + 1 + 0 (byes/leg-byes excluded)
      wickets: 1, // only BOWLED, not RUN_OUT
      economyRate: 13,
    });
  });
});
