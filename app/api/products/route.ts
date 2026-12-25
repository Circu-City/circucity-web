import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { classifyTypeFromText } from '@/lib/complementary-pairings';
import { ensureCurrentUser } from '@/lib/ensure-user';
import { estimateCo2Saved } from '@/lib/co2';
import { isAllowedListingImage, normalizeCategory, shopCanSell } from '@/lib/listing-rules';

// The listing form offers labels that are not all values of the ProductCondition enum.
const CONDITIONS: Record<string, 'NEW' | 'LIKE_NEW' | 'REFURBISHED' | 'GOOD' | 'FAIR' | 'POOR'> = {
  NEW: 'NEW', LIKE_NEW: 'LIKE_NEW', REFURBISHED: 'REFURBISHED', GOOD: 'GOOD', FAIR: 'FAIR', POOR: 'POOR',
  PRE_OWNED: 'GOOD', USED: 'GOOD', UP_CYCLED: 'REFURBISHED', RECLAIMED: 'REFURBISHED',
};

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(req: NextRequest) {
  try {
    // Identity comes only from the verified Clerk session, never from request headers or bodies.
    const { userId } = await auth();
    if (!userId) return fail('Unauthorized', 401);

    let body;
    try { body = await req.json(); } catch {
      return fail('Invalid JSON body');
    }

    const { description, price, inventory, category, imageUrl, weight, condition, attributes, aiRawResponse, aiSuggestedPriceSek } = body;

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return fail('Name is required');
    if (name.length > 150) return fail('Name is too long (150 characters max)');

    const priceValue = Number(price);
    if (!Number.isFinite(priceValue) || priceValue <= 0 || priceValue > 1_000_000) return fail('Please enter a valid price');

    const inventoryValue = inventory === undefined || inventory === '' ? 1 : Number(inventory);
    if (!Number.isInteger(inventoryValue) || inventoryValue < 1 || inventoryValue > 1000) return fail('Inventory must be between 1 and 1000');

    const image = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    if (image && !isAllowedListingImage(image)) return fail('Please upload your photo instead of pasting a link to another site');

    const user = await ensureCurrentUser(userId);
    if (!user) return fail('Your account is not ready yet. Please sign out and in again.', 409);

    let shop = await prisma.shop.findUnique({ where: { ownerId: userId } });
    if (!shop) {
      const shopName = user.name ? `${user.name}'s Shop` : 'My Shop';
      shop = await prisma.shop.create({ data: { ownerId: userId, name: shopName, status: 'ACTIVE' } });
    }
    if (!shopCanSell(shop.status)) return fail('Your shop cannot publish listings. Please contact support.', 403);
    if (user.role === 'BUYER') await prisma.user.update({ where: { id: userId }, data: { role: 'SELLER' } });

    const categoryName = normalizeCategory(category);
    const productDescription = (typeof description === 'string' && description.trim() ? description.trim() : name).slice(0, 5000);
    const aiAttributes: Record<string, string> = attributes && typeof attributes === 'object' ? attributes : {};
    const type = aiAttributes.type || aiAttributes.Type || classifyTypeFromText(name, productDescription, categoryName);
    const weightValue = Number(weight);
    if (Number.isFinite(weightValue) && weightValue > 1000) return fail('Weight must be 1000 kg or less');
    const co2Value = await estimateCo2Saved({ name, description: productDescription, category: categoryName, weight: weightValue > 0 ? weightValue : null });

    await prisma.product.create({
      data: {
        name,
        description: productDescription,
        price: priceValue,
        inventory: inventoryValue,
        status: 'ACTIVE',
        co2Saved: co2Value,
        weight: Number.isFinite(weightValue) && weightValue > 0 ? weightValue : null,
        condition: CONDITIONS[condition] || 'GOOD',
        images: image ? [image] : [],
        shop: { connect: { id: shop.id } },
        category: { connectOrCreate: { where: { name: categoryName }, create: { name: categoryName } } },
        attributes: { ...aiAttributes, type },
        aiRawResponse: aiRawResponse ?? undefined,
        aiSuggestedPriceSek: aiSuggestedPriceSek ? parseInt(aiSuggestedPriceSek) || undefined : undefined,
        aiAnalyzedAt: aiRawResponse ? new Date() : undefined,
      },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error('Create listing failed:', e);
    return fail('Could not publish your listing. Please try again.', 500);
  }
}
