import { env } from '../config/env.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { defaultAIProvider, type AIProvider } from './aiProvider.js';
import { validateCommentaryText } from './aiResponseValidator.js';

const COMMENTARY_SYSTEM_INSTRUCTION = `You are a live cricket commentator.
Generate exactly ONE short, engaging sentence of commentary (under 35 words) for the single cricket delivery provided.
STRICT RULES:
- Use ONLY the delivery fields provided in the JSON payload.
- NEVER invent match totals, partnerships, strike rates, records, or past overs.
- Mention the batter/bowler and outcome accurately.`;

export class AICommentaryService {
  private provider: AIProvider;

  constructor(provider: AIProvider = defaultAIProvider) {
    this.provider = provider;
  }

  setProvider(provider: AIProvider): void {
    this.provider = provider;
  }

  getModelName(): string {
    return this.provider.model;
  }

  async generateForBall(ball: BallEventPayload): Promise<string> {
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
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const aiCommentaryService = new AICommentaryService();
