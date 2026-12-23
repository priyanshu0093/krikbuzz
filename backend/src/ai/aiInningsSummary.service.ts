import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getPrismaClient } from '../database/prisma.js';
import { ballRepository, inningsRepository, matchRepository } from '../repositories/index.js';
import { computeInningsScoreboard } from '../services/scoreboard.service.js';
import { NotFoundError, UnprocessableEntityError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { defaultAIProvider, type AIProvider } from './aiProvider.js';
import { validateGroundedNumericClaims } from './aiResponseValidator.js';

export interface InningsSummaryResult {
  matchId: string;
  inningsNumber: number;
  summary: string;
  highlights: [string, string, string];
  model: string;
}

const summarySchema = z.object({
  summary: z.string().min(10).max(500),
  highlights: z.tuple([z.string().min(5), z.string().min(5), z.string().min(5)]),
});

export class AIInningsSummaryService {
  private provider: AIProvider;

  constructor(provider: AIProvider = defaultAIProvider) {
    this.provider = provider;
  }

  setProvider(provider: AIProvider): void {
    this.provider = provider;
  }

  async getOrGenerateSummary(
    matchId: string,
    inningsNumber: number,
    client?: PrismaClient,
  ): Promise<InningsSummaryResult> {
    const match = await matchRepository.findById(matchId, client);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const innings = await inningsRepository.findByMatchAndNumber(matchId, inningsNumber, client);
    if (!innings) {
      throw new NotFoundError(`Innings ${inningsNumber} not found for match ${matchId}`);
    }

    if (innings.status !== 'COMPLETED') {
      throw new UnprocessableEntityError(
        `Cannot generate AI summary for incomplete innings ${inningsNumber} (status: ${innings.status})`,
      );
    }

    const db = client ?? getPrismaClient();
    const existing = await db.aIInningsSummary.findUnique({
      where: {
        matchId_inningsNumber: { matchId, inningsNumber },
      },
    });
    if (existing) {
      const parsed = JSON.parse(existing.summary) as {
        summary: string;
        highlights: [string, string, string];
      };
      return {
        matchId,
        inningsNumber,
        summary: parsed.summary,
        highlights: parsed.highlights,
        model: existing.model,
      };
    }

    const balls = await ballRepository.findByInnings(matchId, innings.id, db);
    const board = computeInningsScoreboard(innings, balls);

    const topBatter =
      board.batters.length > 0
        ? board.batters.reduce((b, c) => (c.runs > b.runs ? c : b))
        : null;
    const bestBowler =
      board.bowlers.length > 0
        ? board.bowlers.reduce((b, c) =>
            c.wickets > b.wickets || (c.wickets === b.wickets && c.runsConceded < b.runsConceded)
              ? c
              : b,
          )
        : null;

    const fallbackHighlights: [string, string, string] = [
      `${board.battingTeam} posted ${board.totalRuns}/${board.totalWickets} in ${board.overs} overs (RR ${board.runRate}).`,
      topBatter
        ? `Top batter: ${topBatter.batter} with ${topBatter.runs} runs off ${topBatter.ballsFaced} balls.`
        : `Total boundaries hit: ${board.boundaries.fours} fours and ${board.boundaries.sixes} sixes.`,
      bestBowler
        ? `Best bowler: ${bestBowler.bowler} took ${bestBowler.wickets} wicket(s) for ${bestBowler.runsConceded} runs.`
        : `Extras conceded: ${board.extras.total} runs.`,
    ];
    const fallbackSummary = `${board.battingTeam} finished innings ${inningsNumber} at ${board.totalRuns}/${board.totalWickets} (${board.overs} overs).`;

    let finalSummary = fallbackSummary;
    let finalHighlights: [string, string, string] = fallbackHighlights;
    let usedModel = 'deterministic-fallback';

    const hasKey = Boolean(process.env['GEMINI_API_KEY'] ?? env.GEMINI_API_KEY);
    if (hasKey || this.provider !== defaultAIProvider) {
      const facts = {
        battingTeam: board.battingTeam,
        bowlingTeam: board.bowlingTeam,
        totalRuns: board.totalRuns,
        totalWickets: board.totalWickets,
        overs: board.overs,
        runRate: board.runRate,
        boundaries: board.boundaries,
        topBatter,
        bestBowler,
      };
      const allowedNumbers = new Set<string>();
      for (const m of JSON.stringify(facts).match(/\b\d+(?:\.\d+)?\b/g) ?? []) {
        allowedNumbers.add(m);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
      try {
        const res = await this.provider.generateText({
          systemInstruction:
            'Generate a concise innings summary and exactly 3 key highlights using ONLY the provided JSON stats. Respond in JSON: {"summary": string, "highlights": [string, string, string]}',
          userPrompt: JSON.stringify(facts),
          temperature: 0.3,
          maxOutputTokens: 250,
          responseMimeType: 'application/json',
          signal: controller.signal,
        });

        const parsed = summarySchema.safeParse(JSON.parse(res.text));
        if (
          parsed.success &&
          validateGroundedNumericClaims(
            `${parsed.data.summary} ${parsed.data.highlights.join(' ')}`,
            allowedNumbers,
          ).valid
        ) {
          finalSummary = parsed.data.summary;
          finalHighlights = parsed.data.highlights;
          usedModel = this.provider.model;
        }
      } catch (err) {
        logger.warn({ err, matchId, inningsNumber }, 'AI innings summary failed; using verified fallback');
      } finally {
        clearTimeout(timeoutId);
      }
    }

    await db.aIInningsSummary.create({
      data: {
        matchId,
        inningsNumber,
        summary: JSON.stringify({ summary: finalSummary, highlights: finalHighlights }),
        model: usedModel,
      },
    });

    return {
      matchId,
      inningsNumber,
      summary: finalSummary,
      highlights: finalHighlights,
      model: usedModel,
    };
  }
}

export const aiInningsSummaryService = new AIInningsSummaryService();
