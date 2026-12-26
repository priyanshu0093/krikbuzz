import { env } from '../config/env.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { ServiceUnavailableError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  defaultAIProvider,
  getGeminiCooldownRemainingMs,
  type AIProvider,
} from './aiProvider.js';
import { validateCommentaryText } from './aiResponseValidator.js';

const MIN_COMMENTARY_LLM_INTERVAL_MS = 10_000;

const COMMENTARY_SYSTEM_INSTRUCTION = `You are a live cricket commentator.
Generate exactly ONE short, engaging sentence of commentary (under 35 words) for the single cricket delivery provided.
STRICT RULES:
- Use ONLY the delivery fields provided in the JSON payload.
- NEVER invent match totals, partnerships, strike rates, records, or past overs.
- Mention the batter/bowler and outcome accurately.`;

/**
 * Generates deterministic commentary strictly from persisted/emitted ball fields
 * without calling external LLMs or inventing match totals/records.
 */
export function formatDeterministicBallCommentary(ball: BallEventPayload): string {
  const overLabel = `${ball.overNumber}.${ball.ballNumber}`;
  if (ball.isWicket) {
    const outBatter = ball.dismissedPlayer || ball.batter;
    const how = ball.wicketType ? ball.wicketType.toLowerCase().replace(/_/g, ' ') : 'out';
    return `${overLabel}: WICKET! ${ball.bowler} dismisses ${outBatter} (${how}).`;
  }
  if (ball.extraType === 'WIDE') {
    return `${overLabel}: Wide delivery from ${ball.bowler}, ${ball.runs + ball.extras} extra run(s) to ${ball.batter}.`;
  }
  if (ball.extraType === 'NO_BALL') {
    return `${overLabel}: No ball by ${ball.bowler}, ${ball.batter} scores ${ball.runs} off the bat.`;
  }
  if (ball.runs === 6) {
    return `${overLabel}: SIX! ${ball.batter} deposits ${ball.bowler} cleanly over the ropes for 6!`;
  }
  if (ball.runs === 4) {
    return `${overLabel}: FOUR! ${ball.batter} dispatches ${ball.bowler} to the boundary for 4.`;
  }
  if (ball.runs === 0) {
    return `${overLabel}: ${ball.bowler} beats the bat or keeps ${ball.batter} quiet — 0 runs.`;
  }
  return `${overLabel}: ${ball.batter} works ${ball.bowler} away for ${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}.`;
}

export class AICommentaryService {
  private provider: AIProvider;
  private lastDefaultLlmCallAt = 0;

  constructor(provider: AIProvider = defaultAIProvider) {
    this.provider = provider;
  }

  setProvider(provider: AIProvider): void {
    this.provider = provider;
    this.lastDefaultLlmCallAt = 0;
  }

  getModelName(): string {
    return this.provider.model;
  }

  async generateForBall(ball: BallEventPayload): Promise<string> {
    const usingDefaultLiveProvider = this.provider === defaultAIProvider;
    const isKeyEvent = ball.isWicket || ball.runs >= 4;

    if (usingDefaultLiveProvider) {
      const hasApiKey = Boolean(process.env['GEMINI_API_KEY'] ?? env.GEMINI_API_KEY);
      if (!hasApiKey || getGeminiCooldownRemainingMs() > 0) {
        return formatDeterministicBallCommentary(ball);
      }

      const now = Date.now();
      if (!isKeyEvent && now - this.lastDefaultLlmCallAt < MIN_COMMENTARY_LLM_INTERVAL_MS) {
        return formatDeterministicBallCommentary(ball);
      }
      this.lastDefaultLlmCallAt = now;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);

    // Strictly ball-level context only — no match totals or historical data
    const ballContext = {
      over: ball.overNumber,
      ball: ball.ballNumber,
      batter: ball.batter,
      bowler: ball.bowler,
      runsOffBat: ball.runs,
      extras: ball.extras,
      extraType: ball.extraType,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedPlayer: ball.dismissedPlayer,
    };

    try {
      const result = await this.provider.generateText({
        systemInstruction: COMMENTARY_SYSTEM_INSTRUCTION,
        userPrompt: `Delivery data:\n${JSON.stringify(ballContext)}`,
        temperature: 0.4,
        maxOutputTokens: 100,
        signal: controller.signal,
      });

      const validation = validateCommentaryText(result.text, {
        runs: ball.runs,
        isWicket: ball.isWicket,
      });
      if (!validation.valid) {
        throw new Error(`Invalid AI commentary: ${validation.reason}`);
      }

      return validation.text;
    } catch (err) {
      if (usingDefaultLiveProvider && err instanceof ServiceUnavailableError) {
        logger.warn(
          { matchId: ball.matchId, ballSeq: ball.seq, code: err.code },
          'AI commentary provider busy/unavailable; using deterministic ball-level commentary',
        );
        return formatDeterministicBallCommentary(ball);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const aiCommentaryService = new AICommentaryService();
