import type { Product } from '@/types';

export type ParsedItem = {
  product: Product;
  qty: number;
  unit: 'full' | 'half';
};

export type ParseResult = {
  items: ParsedItem[];
  unmatched: string[];
};

const NUMBER_WORDS: Record<string, number> = {
  واحد: 1,
  وحدة: 1,
  حبة: 1,
  اثنين: 2,
  اثنان: 2,
  ثنتين: 2,
  ثلاثة: 3,
  ثلاث: 3,
  اربعة: 4,
  أربعة: 4,
  خمسة: 5,
  خمس: 5,
  ستة: 6,
  ست: 6,
  سبعة: 7,
  سبع: 7,
  ثمانية: 8,
  ثمان: 8,
  تسعة: 9,
  تسع: 9,
  عشرة: 10,
  عشر: 10,
};

const HALF_KEYWORDS = ['نص كرتون', 'نصف كرتون', 'نص', 'نصف'];
const FULL_KEYWORDS = ['كرتون كامل', 'كرتون', 'كراتين', 'باكت', 'باكتات', 'حبة', 'حبات', 'علبة', 'علب'];

function normalize(text: string): string {
  return text
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0600-\u06FF0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractQty(text: string): { qty: number; remaining: string } {
  const digitMatch = text.match(/\d+/);
  if (digitMatch) {
    return { qty: parseInt(digitMatch[0], 10), remaining: text.replace(digitMatch[0], '').trim() };
  }
  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    if (text.includes(word)) {
      return { qty: num, remaining: text.replace(word, '').trim() };
    }
  }
  return { qty: 1, remaining: text };
}

function detectUnit(text: string): { unit: 'full' | 'half'; remaining: string } {
  for (const kw of HALF_KEYWORDS) {
    if (text.includes(kw)) {
      return { unit: 'half' as const, remaining: text.replace(kw, '').trim() };
    }
  }
  for (const kw of FULL_KEYWORDS) {
    if (text.includes(kw)) {
      return { unit: 'full' as const, remaining: text.replace(kw, '').trim() };
    }
  }
  return { unit: 'full' as const, remaining: text };
}

function matchProduct(text: string, products: Product[]): Product | null {
  const normalizedText = normalize(text);
  if (!normalizedText) return null;

  let best: { product: Product; score: number } | null = null;

  for (const product of products) {
    const productName = normalize(product.name);
    if (!productName) continue;

    let score = 0;
    if (normalizedText === productName) {
      score = 100;
    } else if (normalizedText.includes(productName) || productName.includes(normalizedText)) {
      score = 80;
    } else {
      const textWords = normalizedText.split(' ').filter((w) => w.length > 1);
      const nameWords = productName.split(' ').filter((w) => w.length > 1);
      let matches = 0;
      for (const tw of textWords) {
        for (const nw of nameWords) {
          if (tw === nw || tw.includes(nw) || nw.includes(tw)) {
            matches++;
            break;
          }
        }
      }
      if (matches > 0) {
        score = (matches / Math.max(nameWords.length, 1)) * 60;
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { product, score };
    }
  }

  return best && best.score >= 30 ? best.product : null;
}

export function parseCommand(input: string, products: Product[]): ParseResult {
  const normalized = normalize(input);
  if (!normalized) return { items: [], unmatched: [] };

  const separators = [' و ', '،', ',', ' وبعد ', ' كمان ', ' وكمان '];
  let parts: string[] = [normalized];
  for (const sep of separators) {
    parts = parts.flatMap((p) => p.split(sep));
  }
  parts = parts.map((p) => p.trim()).filter(Boolean);

  const items: ParsedItem[] = [];
  const unmatched: string[] = [];

  for (const part of parts) {
    const { qty, remaining: afterQty } = extractQty(part);
    const { unit, remaining: afterUnit } = detectUnit(afterQty);
    const product = matchProduct(afterUnit, products);

    if (product) {
      const finalUnit = unit === 'half' && !product.half_carton_enabled ? 'full' : unit;
      items.push({ product, qty: Math.max(1, qty), unit: finalUnit });
    } else {
      unmatched.push(part);
    }
  }

  return { items, unmatched };
}
