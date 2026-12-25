import { Router } from 'express';
import { logger } from '../utils/logger.js';

export interface CricketNewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  imageUrl: string | null;
  source: string;
}

const RSS_FEED_URL = 'https://feeds.bbci.co.uk/sport/cricket/rss.xml';
const CACHE_TTL_MS = 5 * 60_000;

let cachedPayload: {
  articles: CricketNewsItem[];
  updatedAt: string;
  expiresAt: number;
} | null = null;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
  return match?.[1] ? decodeXmlEntities(match[1]) : '';
}

function parseCricketRss(xml: string): CricketNewsItem[] {
  const items: CricketNewsItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1] ?? '';
    const title = extractTag(block, 'title');
    const summary = extractTag(block, 'description');
    const url = extractTag(block, 'link');
    const pubDateRaw = extractTag(block, 'pubDate');
    const guid = extractTag(block, 'guid') || url || title;
    const thumbMatch = /<media:thumbnail[^>]+url="([^"]+)"/i.exec(block);

    if (!title || !url) continue;

    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    items.push({
      id: guid,
      title,
      summary,
      url,
      publishedAt,
      imageUrl: thumbMatch?.[1] ? decodeXmlEntities(thumbMatch[1]) : null,
      source: 'BBC Sport Cricket',
    });
  }

  return items.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
}

const newsRouter = Router();

newsRouter.get('/', async (_req, res) => {
  const now = Date.now();
  if (cachedPayload && cachedPayload.expiresAt > now) {
    res.json({
      articles: cachedPayload.articles,
      updatedAt: cachedPayload.updatedAt,
      source: 'BBC Sport Cricket',
    });
    return;
  }

  try {
    const response = await fetch(RSS_FEED_URL, {
      headers: { 'User-Agent': 'KrikbuzzLive/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      throw new Error(`RSS feed returned HTTP ${response.status}`);
    }
    const xml = await response.text();
    const articles = parseCricketRss(xml).slice(0, 20);
    const updatedAt = new Date().toISOString();

    cachedPayload = {
      articles,
      updatedAt,
      expiresAt: now + CACHE_TTL_MS,
    };

    res.json({
      articles,
      updatedAt,
      source: 'BBC Sport Cricket',
    });
  } catch (err) {
    logger.warn({ err }, 'Failed to fetch live cricket news RSS');
    if (cachedPayload) {
      res.json({
        articles: cachedPayload.articles,
        updatedAt: cachedPayload.updatedAt,
        source: 'BBC Sport Cricket',
      });
      return;
    }
    res.status(503).json({
      error: 'Live cricket news feed is temporarily unavailable.',
      articles: [],
    });
  }
});

export { newsRouter };
