import { searchEmissionFactors, estimateEmissions } from '@/lib/climatiq';

const FALLBACK_FACTORS: Record<string, number> = {
    // Categories (kg CO2e per kg)
    'Clothing': 15.0,
    'Electronics': 50.0,
    'Furniture': 2.5,
    'Home & Garden': 3.0,
    'Toys': 4.0,
    'Books': 1.0,
    'Sports': 8.0,
    'Beauty': 5.0,

    // Materials (kg CO2e per kg)
    'cotton': 8.3,
    'polyester': 14.2,
    'nylon': 18.0,
    'wool': 13.9,
    'silk': 20.0,
    'leather': 40.0, // High impact
    'denim': 12.0,
    'linen': 4.5,
    'wood': 0.5,
    'bamboo': 0.2, // Very low impact
    'metal': 8.0,
    'steel': 1.8,
    'aluminum': 12.0,
    'copper': 3.5,
    'plastic': 3.5,
    'glass': 0.9,
    'ceramic': 0.7,
    'paper': 0.9,
    'cardboard': 0.8,
    'rubber': 2.5,
    'silicone': 3.0,
    'electronics': 45.0
};

export function getFallbackFactor(category: string, description: string): { factor: number, source: string } {
    const text = (category + ' ' + description).toLowerCase();

    // Check materials first (more specific)
    for (const [key, value] of Object.entries(FALLBACK_FACTORS)) {
        if (text.includes(key.toLowerCase()) && key !== 'Clothing') { // Avoid generic 'clothing' if specific material exists? actually key != category is better
            // If the key is 'cotton' and text includes 'cotton', we match.
            return { factor: value, source: `Fallback - Material: ${key}` };
        }
    }

    // Check category matches
    for (const [key, value] of Object.entries(FALLBACK_FACTORS)) {
        if (category.toLowerCase().includes(key.toLowerCase())) {
            return { factor: value, source: `Fallback - Category: ${key}` };
        }
    }

    return { factor: 5.0, source: 'Fallback - Generic Average' }; // Generic fallback
}

/** Savings from the local factor table only (no network). */
export function fallbackCo2Saved(i: { name: string; description?: string; category: string; weight: number | null }): number {
    if (!i.weight || !Number.isFinite(i.weight) || i.weight <= 0) return 0;
    return Number((i.weight * getFallbackFactor(i.category, i.description || i.name).factor * 0.9).toFixed(2));
}

/** CO2 saved for a listing, always worked out here and never taken from the seller. */
export async function estimateCo2Saved(i: { name: string; description?: string; category: string; weight: number | null }): Promise<number> {
    if (!i.weight || !Number.isFinite(i.weight) || i.weight <= 0) return 0;
    const weight = i.weight;
    const lookup = (async () => {
        let factors = await searchEmissionFactors(`${i.category} ${i.name}`);
        if (factors.length === 0) factors = await searchEmissionFactors(i.category);
        const factor = factors.find(f => f.unit_type === 'Weight');
        if (!factor) return null;
        const estimate = await estimateEmissions(factor.id, weight, 'kg', 'Weight');
        return estimate && estimate.co2e > 0 ? estimate.co2e * 0.9 : null;
    })().catch(() => null);
    const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), 5000));
    const saved = await Promise.race([lookup, timeout]);
    return saved === null ? fallbackCo2Saved(i) : Number(saved.toFixed(2));
}
