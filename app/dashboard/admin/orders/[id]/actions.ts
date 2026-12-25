'use server';

import prisma from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { revalidatePath } from 'next/cache';
import { requireAdmin, logAdminAction } from '@/lib/admin-guard';

export async function processRefund(orderId: string, type: 'FULL' | 'PARTIAL', amount?: number, reason?: string) {
    try {
        const { adminId } = await requireAdmin();

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: { items: true },
        });

        if (!order) {
            return { success: false, error: 'Order not found' };
        }

        if (order.status === 'REFUNDED' || order.status === 'CANCELLED') {
            return { success: false, error: 'Order has already been refunded or cancelled' };
        }

        const orderTotal = Number(order.total);
        const refundAmountNum = type === 'FULL' ? orderTotal : Number(amount || 0);

        if (!Number.isFinite(refundAmountNum) || refundAmountNum <= 0 || refundAmountNum > orderTotal) {
            return { success: false, error: 'Invalid refund amount' };
        }

        const isSwapOrder = (order.stripeChargeId || '').startsWith('swap_');
        let stripeRefundId: string | null = null;

        if (!isSwapOrder && order.stripeChargeId) {
            const stripeRefund = await stripe.refunds.create({
                charge: order.stripeChargeId,
                ...(type === 'PARTIAL' ? { amount: Math.round(refundAmountNum * 100) } : {}),
                reason: 'requested_by_customer',
                metadata: {
                    orderId: order.id,
                    adminId,
                    refundType: type,
                },
            });
            stripeRefundId = stripeRefund.id;
        }

        const newStatus = type === 'FULL' ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

        // Atomically transition from non-refunded status so charge.refunded webhook will skip duplicate stock restoration
        const transitioned = await prisma.order.updateMany({
            where: { id: orderId, status: { notIn: ['REFUNDED', 'CANCELLED'] } },
            data: {
                status: newStatus,
                refundId: stripeRefundId,
                refundAmount: refundAmountNum,
                cancelledAt: new Date(),
                cancellationReason: reason || `Refunded by admin (${type})`,
            },
        });

        if (transitioned.count === 1 && type === 'FULL') {
            for (const item of order.items) {
                await prisma.product.update({
                    where: { id: item.productId },
                    data: { inventory: { increment: item.quantity } },
                }).catch(() => {});

                await prisma.product.updateMany({
                    where: { id: item.productId, status: 'OUT_OF_STOCK', inventory: { gt: 0 } },
                    data: { status: 'ACTIVE' },
                }).catch(() => {});
            }

            // Claw back purchase EcoPoints on full refund (bounded at 0)
            const earnedPoints = Math.floor(orderTotal / 10);
            if (earnedPoints > 0) {
                const buyer = await prisma.user.findUnique({ where: { id: order.userId }, select: { ecoPoints: true } });
                if (buyer && buyer.ecoPoints > 0) {
                    const deduct = Math.min(buyer.ecoPoints, earnedPoints);
                    await prisma.user.update({
                        where: { id: order.userId },
                        data: { ecoPoints: { decrement: deduct } },
                    }).catch(() => {});
                }
            }
        }

        await logAdminAction({
            performedBy: adminId,
            action: 'ORDER_REFUNDED',
            entity: 'Order',
            entityId: orderId,
            details: `${type} refund ${refundAmountNum} SEK${stripeRefundId ? ` (${stripeRefundId})` : ''}`,
        });

        revalidatePath(`/dashboard/admin/orders/${orderId}`);
        revalidatePath('/dashboard/admin/orders');
        revalidatePath('/dashboard/admin/refunds');

        return { success: true, refundId: stripeRefundId };
    } catch (error: any) {
        console.error('Refund error:', error);
        return { success: false, error: error?.message || 'Failed to process refund' };
    }
}
