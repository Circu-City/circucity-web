export const LISTING_CATEGORIES = [
  'Books & Textbooks', 'Furniture', 'Household & Kitchen', 'Electronics', 'Sustainable Fashion', 'Eco Home',
  'Green Gadgets', 'Recycled Items', 'Skincare', 'General', 'Bag',
];

/** Map free text (CSV, AI suggestions such as "Clothing > Coats") onto a real category. */
export function normalizeCategory(value: unknown): string {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const exact = LISTING_CATEGORIES.find(c => c.toLowerCase() === text);
  if (exact) return exact;
  if (/cloth|fashion|shoe|jacket|coat|hoodie/.test(text)) return 'Sustainable Fashion';
  if (/book/.test(text)) return 'Books & Textbooks';
  if (/electronic|phone|computer/.test(text)) return 'Electronics';
  if (/furniture/.test(text)) return 'Furniture';
  if (/kitchen|home|household/.test(text)) return 'Household & Kitchen';
  if (/skin|beauty/.test(text)) return 'Skincare';
  if (/\bbags?\b/.test(text)) return 'Bag';
  return 'General';
}

/** Our own uploads plus the hosts the site's CSP already lets browsers load. */
export function isAllowedListingImage(url: string): boolean {
  if (url.length > 500) return false;
  if (/^\/api\/uploads\?file=[\w.-]+$/.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && ['utfs.io', 'images.unsplash.com'].includes(u.hostname);
  } catch { return false; }
}

export function shopCanSell(status: string): boolean {
  return status !== 'SUSPENDED' && status !== 'REJECTED';
}

const CONDITION_VALUES = ['NEW', 'LIKE_NEW', 'REFURBISHED', 'GOOD', 'FAIR', 'POOR'] as const;

/** Filter links use labels such as "like-new"; unknown values are ignored instead of crashing the page. */
export function normalizeConditions(value: string | string[] | undefined): (typeof CONDITION_VALUES)[number][] {
  const wanted = (Array.isArray(value) ? value : value ? [value] : []).map(v => v.trim().toUpperCase().replace(/[\s-]+/g, '_'));
  return CONDITION_VALUES.filter(c => wanted.includes(c));
}
