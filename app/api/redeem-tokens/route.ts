import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { stripe } from '@/lib/stripe';

const VOUCHER_SECTION = 'reward_vouchers';

export const REWARD_CATALOG: Record<string, { id: string; name: string; cost: number; amountOffSek: number; prefix: string }> = {
  reward_5kr: { id: 'reward_5kr', name: '5 kr Off Next Order', cost: 500, amountOffSek: 5, prefix: 'ECO5' },
  reward_shipping: { id: 'reward_shipping', name: '85 kr Shipping Discount', cost: 750, amountOffSek: 85, prefix: 'ECOSHIP' },
  reward_10kr: { id: 'reward_10kr', name: '10 kr Off Next Order', cost: 1000, amountOffSek: 10, prefix: 'ECO10' },
  reward_25kr: { id: 'reward_25kr', name: '25 kr Gift Discount', cost: 2500, amountOffSek: 25, prefix: 'ECO25' },
};

export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ vouchers: [] });

  const row = await prisma.platformSettings.findUnique({
    where: { section_key: { section: VOUCHER_SECTION, key: userId } },
  });

  let vouchers: any[] = [];
  if (row?.value) {
    try { vouchers = JSON.parse(row.value); } catch {}
  }

  return NextResponse.json({ vouchers });
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const rewardId = typeof body.rewardId === 'string' ? body.rewardId : '';
  const rewardDef = REWARD_CATALOG[rewardId];

  if (!rewardDef) {
    return NextResponse.json({ error: 'Invalid reward selection' }, { status: 400 });
  }

  // 1. Atomically debit EcoTokens first
  const debited = await prisma.user.updateMany({
    where: { id: userId, ecoPoints: { gte: rewardDef.cost } },
    data: { ecoPoints: { decrement: rewardDef.cost } },
  });

  if (debited.count !== 1) {
    return NextResponse.json({ error: 'Insufficient Eco Tokens for this reward' }, { status: 400 });
  }

  const codeSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const promoCodeStr = `${rewardDef.prefix}-${codeSuffix}`;

  try {
    // 2. Create real single-use Stripe Coupon + Promotion Code in SEK
    const coupon = await stripe.coupons.create({
      amount_off: rewardDef.amountOffSek * 100,
      currency: 'sek',
      duration: 'once',
      name: `CircuCity ${rewardDef.name}`,
      max_redemptions: 1,
      metadata: { userId, rewardId: rewardDef.id, tokenCost: String(rewardDef.cost) },
    });

    const promo = await stripe.promotionCodes.create({
      promotion: { type: 'coupon', coupon: coupon.id },
      code: promoCodeStr,
      max_redemptions: 1,
      metadata: { userId, rewardId: rewardDef.id },
    });

    const voucher = {
      code: promo.code,
      rewardId: rewardDef.id,
      rewardName: rewardDef.name,
      cost: rewardDef.cost,
      amountOffSek: rewardDef.amountOffSek,
      createdAt: new Date().toISOString(),
    };

    // 3. Persist voucher to user's reward history
    const existingRow = await prisma.platformSettings.findUnique({
      where: { section_key: { section: VOUCHER_SECTION, key: userId } },
    });
    let vouchers: any[] = [];
    if (existingRow?.value) {
      try { vouchers = JSON.parse(existingRow.value); } catch {}
    }
    vouchers.unshift(voucher);

    await prisma.platformSettings.upsert({
      where: { section_key: { section: VOUCHER_SECTION, key: userId } },
      update: { value: JSON.stringify(vouchers.slice(0, 30)), updatedBy: userId.slice(0, 36) },
      create: { section: VOUCHER_SECTION, key: userId, value: JSON.stringify([voucher]), updatedBy: userId.slice(0, 36) },
    });

    await prisma.auditLog.create({
      data: {
        performedBy: userId,
        action: 'ECO_TOKENS_REDEEMED',
        entity: 'User',
        entityId: userId,
        details: `Spent ${rewardDef.cost} tokens -> ${promo.code}`,
      },
    }).catch(() => {});

    const updatedUser = await prisma.user.findUnique({ where: { id: userId }, select: { ecoPoints: true } });

    return NextResponse.json({
      success: true,
      code: promo.code,
      voucher,
      vouchers,
      ecoPoints: Number(updatedUser?.ecoPoints || 0),
    });
  } catch (err: any) {
    // Refund debited EcoTokens immediately if Stripe coupon generation fails
    await prisma.user.update({
      where: { id: userId },
      data: { ecoPoints: { increment: rewardDef.cost } },
    }).catch(() => {});

    console.error('[Redeem Tokens] Stripe promotion code creation failed:', err);
    return NextResponse.json(
      { error: 'Could not generate your discount code right now. Your tokens were not spent.' },
      { status: 502 }
    );
  }
}
