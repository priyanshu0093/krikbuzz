import { env } from '../config/env.js';
import { ServiceUnavailableError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

let geminiCooldownUntilMs = 0;

/**
 * Records a temporary shared cooldown after Gemini returns HTTP 429 so
 * non-critical background jobs (AI ball commentary) pause immediately and
 * preserve RPM quota for interactive fan chat moderation and Ask AI.
 */
export function recordGeminiRateLimit(retryAfterHeader?: string | null, fallbackMs = 15_000): number {
  let cooldownMs = fallbackMs;
  if (retryAfterHeader) {
    const parsedSec = Number(retryAfterHeader);
    if (Number.isFinite(parsedSec) && parsedSec > 0) {
      cooldownMs = Math.min(30_000, Math.max(2_000, Math.round(parsedSec * 1000)));
    }
  }
  const until = Date.now() + cooldownMs;
  if (until > geminiCooldownUntilMs) {
    geminiCooldownUntilMs = until;
  }
  return cooldownMs;
}

export function getGeminiCooldownRemainingMs(): number {
  return Math.max(0, geminiCooldownUntilMs - Date.now());
}

export function resetGeminiCooldownForTests(): void {
  geminiCooldownUntilMs = 0;
}

export interface AIGenerationOptions {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: 'text/plain' | 'application/json';
  signal: AbortSignal;
}

export interface AIGenerationResult {
  text: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generateText(options: AIGenerationOptions): Promise<AIGenerationResult>;
}

export function buildGeminiGenerateContentUrl(model: string, apiKey: string): string {
  if (apiKey.startsWith('AQ.')) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

export class GeminiProvider implements AIProvider {
  public readonly name = 'gemini';
  public readonly model: string;

  constructor(model: string = env.GEMINI_AI_MODEL) {
    this.model = model;
  }

  async generateText(options: AIGenerationOptions): Promise<AIGenerationResult> {
    const apiKey = process.env['GEMINI_API_KEY'] ?? env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableError('AI provider is not configured', 'AI_UNAVAILABLE');
    }

    const url = buildGeminiGenerateContentUrl(this.model, apiKey);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: options.systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: options.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxOutputTokens ?? 256,
          responseMimeType: options.responseMimeType ?? 'text/plain',
        },
      }),
    });

    if (response.status === 429) {
      recordGeminiRateLimit(response.headers.get('retry-after'));
      throw new ServiceUnavailableError('AI provider rate limit exceeded', 'AI_RATE_LIMITED');
    }

    if (!response.ok) {
      throw new ServiceUnavailableError(
        `AI provider returned HTTP ${response.status}`,
        'AI_UNAVAILABLE',
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new ServiceUnavailableError('AI provider returned empty output', 'AI_UNAVAILABLE');
    }

    const usage = data.usageMetadata
      ? {
          ...(data.usageMetadata.promptTokenCount !== undefined
            ? { promptTokens: data.usageMetadata.promptTokenCount }
            : {}),
          ...(data.usageMetadata.candidatesTokenCount !== undefined
            ? { completionTokens: data.usageMetadata.candidatesTokenCount }
            : {}),
          ...(data.usageMetadata.totalTokenCount !== undefined
            ? { totalTokens: data.usageMetadata.totalTokenCount }
            : {}),
        }
      : undefined;

    if (usage) {
      logger.debug({ provider: this.name, model: this.model, usage }, 'Gemini token usage');
    }

    return {
      text,
      ...(usage ? { usage } : {}),
    };
  }
}

export const defaultAIProvider = new GeminiProvider();
