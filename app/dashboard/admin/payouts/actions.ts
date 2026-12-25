'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { PayoutStatus } from '@prisma/client';
import { requireAdmin, logAdminAction } from '@/lib/admin-guard';

const VALID_PAYOUT_STATUSES: PayoutStatus[] = ['PENDING', 'PROCESSING', 'PAID', 'FAILED'];

export async function createPayout(shopId: string, amount: number) {
  try {
    const { adminId } = await requireAdmin();
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Amount must be greater than 0' };
    }
    const payout = await prisma.payout.create({
      data: { shopId, amount, status: 'PENDING' },
    });
    await logAdminAction({
      performedBy: adminId,
      action: 'PAYOUT_CREATED',
      entity: 'Payout',
      entityId: payout.id,
      details: `Manual payout ${amount} SEK for shop ${shopId}`,
    });
    revalidatePath('/dashboard/admin/payouts');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function updatePayoutStatus(payoutId: string, status: PayoutStatus) {
  try {
    const { adminId } = await requireAdmin();
    if (!VALID_PAYOUT_STATUSES.includes(status)) {
      return { success: false, error: 'Invalid payout status' };
    }
    const data: any = { status };
    if (status === 'PAID' || status === 'FAILED') {
      data.processedAt = new Date();
    }
    await prisma.payout.update({ where: { id: payoutId }, data });
    await logAdminAction({
      performedBy: adminId,
      action: 'PAYOUT_STATUS_UPDATED',
      entity: 'Payout',
      entityId: payoutId,
      details: `Status set to ${status}`,
    });
    revalidatePath('/dashboard/admin/payouts');
    revalidatePath('/dashboard/seller/settings');
    revalidatePath('/dashboard/seller/payouts');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function processSellerPayouts(shopId: string) {
  try {
    const { adminId } = await requireAdmin();

    // Eligible orders: DELIVERED, or SHIPPED > 7 days ago without dispute/refund
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      include: {
        products: {
          include: {
            orderItems: {
              where: {
                price: { gt: 0 },
                order: {
                  OR: [
                    { status: 'DELIVERED' },
                    { status: 'SHIPPED', updatedAt: { lte: sevenDaysAgo } },
                  ],
                },
              },
              include: { order: true },
            },
          },
        },
      },
    });

    if (!shop) return { success: false, error: 'Shop not found' };

    let totalEarnings = 0;
    for (const product of shop.products) {
      for (const oi of product.orderItems) {
        totalEarnings += Number(oi.price) * oi.quantity;
      }
    }

    // Subtract ALL non-failed existing payouts (including PENDING) to prevent duplicate payout creation
    const existingPayouts = await prisma.payout.aggregate({
      where: { shopId, status: { in: ['PENDING', 'PROCESSING', 'PAID'] } },
      _sum: { amount: true },
    });
    const alreadyAllocated = Number(existingPayouts._sum.amount || 0);
    const pendingAmount = Number((totalEarnings - alreadyAllocated).toFixed(2));

    if (pendingAmount <= 0) {
      return { success: false, error: 'No new settled earnings eligible for payout' };
    }

    const payout = await prisma.payout.create({
      data: { shopId, amount: pendingAmount, status: 'PENDING' },
    });

    await logAdminAction({
      performedBy: adminId,
      action: 'PAYOUT_CALCULATED',
      entity: 'Payout',
      entityId: payout.id,
      details: `Calculated ${pendingAmount} SEK for shop ${shop.name}`,
    });

    revalidatePath('/dashboard/admin/payouts');
    revalidatePath('/dashboard/seller/payouts');
    return { success: true, payoutId: payout.id, amount: pendingAmount };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}
