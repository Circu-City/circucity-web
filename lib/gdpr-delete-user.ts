import crypto from 'crypto';
import prisma from '@/lib/prisma';

/**
 * GDPR-compliant user erasure / anonymization.
 * - Refunds any pending outgoing/incoming swap escrows so counterparty EcoTokens are never stranded.
 * - Cleans up non-accounting user data (wishlist, follows, notifications, feedback) and scrubs shop bank PII.
 * - If the user has historical accounting/transaction rows (Orders, completed/active Swaps, Reviews, Tickets)
 *   required under Swedish Bokföringslagen (7-year retention), anonymizes PII in place instead of throwing P2003 FK errors.
 * - Otherwise hard-deletes the User row.
 */
export async function deleteOrAnonymizeUser(targetUserId: string, performedBy = 'SELF'): Promise<{ mode: 'deleted' | 'anonymized' }> {
    const existing = await prisma.user.findUnique({
        where: { id: targetUserId },
        include: { shop: { select: { id: true } } },
    });

    if (!existing) {
        return { mode: 'deleted' };
    }

    const hash = crypto.createHash('sha256').update(targetUserId).digest('hex').slice(0, 16);

    const result = await prisma.$transaction(async (tx) => {
        // 1. Refund & cancel any pending outgoing swap offers from this user
        const outgoingPending = await tx.swapProposal.findMany({
            where: { fromUserId: targetUserId, status: 'pending' },
        });
        for (const p of outgoingPending) {
            await tx.swapProposal.update({
                where: { id: p.id },
                data: { status: 'cancelled' },
            });
        }

        // 2. Decline & refund counterparty tokens on any pending incoming swap offers to this user
        const incomingPending = await tx.swapProposal.findMany({
            where: { toUserId: targetUserId, status: 'pending' },
        });
        for (const p of incomingPending) {
            const moved = await tx.swapProposal.updateMany({
                where: { id: p.id, status: 'pending' },
                data: { status: 'declined' },
            });
            if (moved.count === 1) {
                const sender = await tx.user.findUnique({ where: { id: p.fromUserId }, select: { escrowBalance: true } });
                const decEscrow = Math.min(Number(sender?.escrowBalance || 0), p.amount);
                await tx.user.update({
                    where: { id: p.fromUserId },
                    data: { ecoPoints: { increment: p.amount }, ...(decEscrow > 0 ? { escrowBalance: { decrement: decEscrow } } : {}) },
                });
            }
        }

        // 3. Remove personal non-financial records
        const wishlist = await tx.wishlist.findUnique({ where: { userId: targetUserId }, select: { id: true } });
        if (wishlist) {
            await tx.wishlistItem.deleteMany({ where: { wishlistId: wishlist.id } });
            await tx.wishlist.delete({ where: { id: wishlist.id } });
        }
        await tx.shopFollow.deleteMany({ where: { userId: targetUserId } });
        await tx.notification.deleteMany({ where: { userId: targetUserId } });
        await tx.sellerFeedback.deleteMany({ where: { userId: targetUserId } });

        // 4. Scrub Shop PII & archive listings if user owns a shop
        let shopHasHistory = false;
        if (existing.shop) {
            const shopId = existing.shop.id;
            const [shopOrderItems, shopPayouts, shopSwaps] = await Promise.all([
                tx.orderItem.count({ where: { product: { shopId } } }),
                tx.payout.count({ where: { shopId } }),
                tx.swapProposal.count({ where: { product: { shopId } } }),
            ]);
            shopHasHistory = shopOrderItems + shopPayouts + shopSwaps > 0;

            if (!shopHasHistory) {
                await tx.productView.deleteMany({ where: { shopId } });
                await tx.review.deleteMany({ where: { product: { shopId } } });
                await tx.wishlistItem.deleteMany({ where: { product: { shopId } } });
                await tx.product.deleteMany({ where: { shopId } });
                await tx.shopFollow.deleteMany({ where: { shopId } });
                await tx.shop.delete({ where: { id: shopId } });
            } else {
                await tx.product.updateMany({
                    where: { shopId },
                    data: { status: 'ARCHIVED', inventory: 0 },
                });
                await tx.shop.update({
                    where: { id: shopId },
                    data: {
                        name: `Archived Shop (${hash.slice(0, 6)})`,
                        description: null,
                        logo: null,
                        coverImage: null,
                        status: 'REJECTED',
                        verified: false,
                        postnordCustomerNumber: null,
                        bankName: null,
                        accountHolder: null,
                        clearingNumber: null,
                        accountNumber: null,
                        swiftIban: null,
                        organizationNumber: null,
                        legalName: null,
                        website: null,
                        address: null,
                        postalCode: null,
                        city: null,
                    },
                });
            }
        }

        // 5. Check remaining relational history
        const [ordersCount, swapsCount, reviewsCount, ticketsCount, repliesCount] = await Promise.all([
            tx.order.count({ where: { userId: targetUserId } }),
            tx.swapProposal.count({ where: { OR: [{ fromUserId: targetUserId }, { toUserId: targetUserId }] } }),
            tx.review.count({ where: { userId: targetUserId } }),
            tx.ticket.count({ where: { userId: targetUserId } }),
            tx.ticketReply.count({ where: { userId: targetUserId } }),
        ]);

        const hasHistory = shopHasHistory || (ordersCount + swapsCount + reviewsCount + ticketsCount + repliesCount > 0);

        if (!hasHistory) {
            await tx.user.delete({ where: { id: targetUserId } });
            await tx.auditLog.create({
                data: {
                    performedBy,
                    action: 'GDPR_USER_DELETED',
                    entity: 'User',
                    entityId: targetUserId,
                    details: 'Hard-deleted user with no accounting history',
                },
            });
            return { mode: 'deleted' as const };
        }

        await tx.user.update({
            where: { id: targetUserId },
            data: {
                email: `deleted-${hash}@anonymized.circucity.local`,
                name: 'Deleted Member',
                image: null,
                role: 'BUYER',
                ecoPoints: 0,
                escrowBalance: 0,
                referredBy: null,
                stripeCustomerId: null,
                billingName: null,
                billingAddress: null,
                billingCity: null,
                billingPostalCode: null,
                vatNumber: null,
                vatValidated: 0,
            },
        });

        await tx.auditLog.create({
            data: {
                performedBy,
                action: 'GDPR_USER_ANONYMIZED',
                entity: 'User',
                entityId: targetUserId,
                details: 'Anonymized PII while preserving ledger integrity',
            },
        });

        return { mode: 'anonymized' as const };
    });

    return result;
}
