import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { checkRole } from '@/utils/roles';

/**
 * Cancel an order and process refund atomically without double-restoring inventory
 * POST /api/orders/[orderId]/cancel
 */
export async function POST(
    req: Request,
    { params }: { params: Promise<{ orderId: string }> }
) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return new NextResponse('Unauthorized', { status: 401 });
        }

        const { orderId } = await params;
        const body = await req.json().catch(() => ({}));
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: { items: true },
        });

        if (!order) {
            return new NextResponse('Order not found', { status: 404 });
        }

        const isAdmin = await checkRole('admin');
        if (order.userId !== userId && !isAdmin) {
            return new NextResponse('Forbidden', { status: 403 });
        }

        // Swaps hold tokens in escrow and restore their own stock, so they are cancelled from the swap page.
        if (order.id.startsWith('swap_order_')) {
            return new NextResponse('Please cancel this swap from your swaps page', { status: 400 });
        }

        if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
            return new NextResponse('Order already cancelled', { status: 400 });
        }

        if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
            return new NextResponse('Cannot cancel shipped/delivered orders', { status: 400 });
        }

        // Without a Stripe charge we cannot refund, so never cancel a paid order silently.
        if (order.status === 'PAID' && Number(order.total) > 0 && !order.stripeChargeId?.startsWith('ch_')) {
            return new NextResponse('This order needs a manual refund. Please contact support.', { status: 409 });
        }

        // Claim cancellation atomically first so concurrent requests or fast charge.refunded webhooks never double-restore stock
        const claimed = await prisma.order.updateMany({
            where: { id: orderId, status: { in: ['PENDING', 'PAID'] } },
            data: {
                status: 'CANCELLED',
                cancelledAt: new Date(),
                cancellationReason: reason || 'Customer requested cancellation',
            },
        });

        if (claimed.count !== 1) {
            return new NextResponse('Order already cancelled', { status: 409 });
        }

        let refundId: string | null = null;
        const isRealCharge = order.stripeChargeId && order.stripeChargeId.startsWith('ch_');
        if (order.status === 'PAID' && isRealCharge) {
            try {
                const refund = await stripe.refunds.create({
                    charge: order.stripeChargeId!,
                    reason: 'requested_by_customer',
                    metadata: {
                        orderId: order.id,
                        userId,
                        cancellationReason: reason || 'Customer requested cancellation',
                    },
                });
                refundId = refund.id;
                await prisma.order.update({
                    where: { id: orderId },
                    data: { refundId, refundAmount: order.total },
                });
            } catch (error: any) {
                // Roll back order status so buyer/admin can retry
                await prisma.order.update({
                    where: { id: orderId },
                    data: { status: order.status, cancelledAt: null, cancellationReason: null },
                });
                return new NextResponse(
                    JSON.stringify({ error: 'Refund processing failed', details: error.message }),
                    { status: 500, headers: { 'Content-Type': 'application/json' } }
                );
            }
        }

        // Restore inventory & claw back earned purchase EcoPoints / CO2
        let totalCo2ToReverse = 0;
        for (const item of order.items) {
            totalCo2ToReverse += (Number(item.co2Saved) || 0) * item.quantity;
            try {
                await prisma.product.update({
                    where: { id: item.productId },
                    data: { inventory: { increment: item.quantity } },
                });
                await prisma.product.updateMany({
                    where: { id: item.productId, status: 'OUT_OF_STOCK', inventory: { gt: 0 } },
                    data: { status: 'ACTIVE' },
                });
            } catch (e: any) {
                console.error(`Error restoring inventory for product ${item.productId}:`, e?.message);
            }
        }

        const earnedPoints = Math.floor(Number(order.total) / 10);
        if (earnedPoints > 0 || totalCo2ToReverse > 0) {
            const buyer = await prisma.user.findUnique({
                where: { id: order.userId },
                select: { ecoPoints: true, totalCo2Saved: true },
            });
            if (buyer) {
                await prisma.user.update({
                    where: { id: order.userId },
                    data: {
                        ecoPoints: Math.max(0, buyer.ecoPoints - earnedPoints),
                        totalCo2Saved: Math.max(0, Number(buyer.totalCo2Saved) - totalCo2ToReverse),
                    },
                }).catch(() => {});
            }
        }

        const updatedOrder = await prisma.order.findUnique({ where: { id: orderId } });
        return NextResponse.json({
            success: true,
            order: updatedOrder,
            refundId,
            message: 'Order cancelled successfully',
        });
    } catch (error: any) {
        console.error('Error cancelling order:', error);
        return new NextResponse(
            JSON.stringify({ error: 'Failed to cancel order', details: error.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}
