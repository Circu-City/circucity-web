import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';

export const runtime = 'nodejs';

const requestSchema = z.object({
  imageDataUrl: z.string().max(8_000_000).optional(),
  titleHint: z.string().trim().max(120).optional().default(''),
}).refine((value) => value.imageDataUrl || value.titleHint, { message: 'Add a product photo or title' });

const analysisSchema = z.object({
  category: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(500),
  condition: z.enum(['new', 'like_new', 'good', 'fair', 'poor']),
  suggested_price_sek: z.coerce.number().int().positive().max(1_000_000),
  estimated_age: z.coerce.string().trim().max(80).optional().default('Unknown'),
  estimated_weight_kg: z.coerce.number().positive().max(200).optional().default(0.5),
  attributes: z.preprocess((val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) return val;
    if (typeof val === 'string') {
      const result: Record<string, string> = {};
      val.split(/,\s*(?=[^,:]+:)/).forEach((pair) => {
        const idx = pair.indexOf(':');
        if (idx > -1) {
          const key = pair.slice(0, idx).trim();
          const value = pair.slice(idx + 1).trim();
          if (key) result[key] = value;
        }
      });
      return result;
    }
    return {};
  }, z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number(), z.boolean()]))]),
  )).optional().default({}),
  grounded: z.boolean().optional().default(false),
});
type Analysis = z.infer<typeof analysisSchema>;

const categoryMedians: Record<string, number> = {
  electronics: 1400,
  smartphones: 2200,
  clothing: 350,
  hoodies: 350,
  coats: 650,
  jackets: 550,
  fashion: 350,
  furniture: 900,
  books: 80,
  home: 300,
  skincare: 180,
  sports: 450,
  general: 250,
};

const categoryWeightsKg: Record<string, number> = {
  electronics: 1.5,
  smartphones: 0.2,
  clothing: 0.4,
  hoodies: 0.7,
  coats: 1.2,
  jackets: 0.9,
  fashion: 0.4,
  furniture: 8,
  books: 0.3,
  home: 1,
  skincare: 0.2,
  sports: 1,
  general: 0.5,
};

const conditionMultipliers = { new: 1, like_new: 0.85, good: 0.65, fair: 0.45, poor: 0.25 };

const CATALOGUE_INSTRUCTIONS = `You catalogue second-hand marketplace products for a Swedish circular resale platform (CircuCity).
Respond ONLY with a JSON object matching this schema:
{
  "category": "e.g. Clothing > Hoodies or Clothing > Coats or Electronics > Audio",
  "title": "Clear, concise, specific product title in English (max 80 chars)",
  "description": "2-3 sentence appealing second-hand listing description highlighting color, style, visible brand, and condition (max 300 chars)",
  "condition": "new" | "like_new" | "good" | "fair" | "poor",
  "suggested_price_sek": integer estimate in Swedish kronor (SEK),
  "estimated_age": "e.g. 1-2 years or Unknown",
  "estimated_weight_kg": float number in kg,
  "attributes": { "color": "...", "brand": "...", "material": "..." }
}
Be accurate about visible details, visible branding (e.g. labels on collar or tags), style, and color. Never output generic placeholders if details are visible.`;

function fallbackAnalysis(titleHint: string): Analysis {
  const title = titleHint.trim() || 'Second-hand item';
  const lower = title.toLowerCase();
  const category = lower.match(/phone|laptop|tablet|camera/) ? 'Electronics'
    : lower.match(/hoodie|sweater/) ? 'Clothing > Hoodies'
    : lower.match(/coat|jacket|trench/) ? 'Clothing > Coats'
    : lower.match(/shirt|dress|shoe|trouser/) ? 'Clothing'
    : lower.match(/chair|table|desk|sofa|lamp/) ? 'Furniture'
    : lower.match(/book|novel/) ? 'Books'
    : 'General';
  return {
    category,
    title: title.slice(0, 80),
    description: `${title} offered second-hand. Review the photo and add any wear, dimensions, or included accessories before publishing.`.slice(0, 300),
    condition: 'good' as const,
    suggested_price_sek: Math.round((categoryMedians[category.toLowerCase()] || categoryMedians.general) * conditionMultipliers.good),
    estimated_age: 'Unknown',
    estimated_weight_kg: categoryWeightsKg[category.toLowerCase()] || categoryWeightsKg.general,
    attributes: {},
    grounded: false,
  };
}

function extractJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return undefined;
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      return undefined;
    }
  }
}

async function analyzeWithOpenRouterVision(imageDataUrl: string, titleHint: string): Promise<unknown> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, '');

  const primaryModel = process.env.OPENAI_VISION_MODEL || 'openrouter/free';
  const modelsToTry = Array.from(new Set([primaryModel, 'openrouter/free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free']));

  for (const model of modelsToTry) {
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://circucity.com',
          'X-Title': 'CircuCity Marketplace',
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 800,
          messages: [
            { role: 'system', content: CATALOGUE_INSTRUCTIONS },
            {
              role: 'user',
              content: [
                { type: 'text', text: `Analyse this item for a seller listing.${titleHint ? ` Seller hint: ${titleHint}` : ''} Reply ONLY with valid JSON.` },
                { type: 'image_url', image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (response.ok) {
        const payload = await response.json();
        const content = payload.choices?.[0]?.message?.content;
        if (content) {
          const parsed = typeof content === 'string' ? extractJson(content) : content;
          if (parsed && typeof parsed === 'object') {
            console.log(`[AI Listing] Successfully analyzed image with model: ${model}`);
            return parsed;
          }
        }
      }
    } catch (e: any) {
      console.warn(`[AI Listing] Model ${model} failed, trying next:`, e?.message || e);
    }
  }
  return null;
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const seller = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, shop: { select: { id: true, status: true } } },
  });
  if (!seller || (seller.role !== 'SELLER' && seller.role !== 'ADMIN') || seller.shop?.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'An active seller shop is required' }, { status: 403 });
  }

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request' }, { status: 400 });
  if (parsed.data.imageDataUrl && !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(parsed.data.imageDataUrl)) {
    return NextResponse.json({ error: 'AI analysis supports JPEG, PNG, and WEBP images' }, { status: 400 });
  }

  let raw: unknown;
  let source: 'vision' | 'fallback' = 'fallback';

  if (parsed.data.imageDataUrl) {
    try {
      raw = await analyzeWithOpenRouterVision(parsed.data.imageDataUrl, parsed.data.titleHint);
      if (raw) source = 'vision';
    } catch (error) {
      console.error('[AI Listing] Vision analysis failed:', error);
    }
  }

  let analysis = analysisSchema.safeParse(raw);
  if (!analysis.success) {
    source = 'fallback';
    analysis = analysisSchema.safeParse(fallbackAnalysis(parsed.data.titleHint));
  }
  if (!analysis.success) return NextResponse.json({ error: 'Could not produce a valid listing draft' }, { status: 502 });

  const value = analysis.data;
  const attributes = Object.fromEntries(
    Object.entries(value.attributes).map(([key, item]) => [key, Array.isArray(item) ? item.join(', ') : String(item)]),
  );

  return NextResponse.json({
    source,
    priceGrounded: false,
    category: value.category,
    subcategories: value.category.split(/\s*>\s*/).slice(1),
    title: value.title,
    description: value.description,
    condition: value.condition,
    suggestedPriceSek: value.suggested_price_sek,
    estimatedAge: value.estimated_age,
    estimatedWeightKg: value.estimated_weight_kg,
    attributes,
    attributeOptions: Object.fromEntries(Object.entries(attributes).map(([key, item]) => [key, [item]])),
    tags: [...new Set(value.category.split(/\s*>\s*/).concat(Object.values(attributes)).filter(Boolean))].slice(0, 8),
    rawResponse: value,
  });
}
