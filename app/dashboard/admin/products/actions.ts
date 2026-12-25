'use server';

import prisma from '@/lib/prisma';
import { ProductModerationStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { requireAdmin, logAdminAction } from '@/lib/admin-guard';

const VALID_MOD_STATUSES: ProductModerationStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];

export async function updateProductModerationStatus(productId: string, status: ProductModerationStatus) {
    try {
        const { adminId } = await requireAdmin();
        if (!VALID_MOD_STATUSES.includes(status)) {
            return { success: false, error: 'Invalid moderation status' };
        }
        await prisma.product.update({
            where: { id: productId },
            data: { moderationStatus: status },
        });
        await logAdminAction({
            performedBy: adminId,
            action: 'PRODUCT_MODERATION_UPDATED',
            entity: 'Product',
            entityId: productId,
            details: `Moderation set to ${status}`,
        });
        revalidatePath('/dashboard/admin/products');
        revalidatePath('/products');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to update product moderation status:', error);
        return { success: false, error: error?.message || 'Failed to update product status' };
    }
}

export async function updateProductFeaturedStatus(productId: string, isFeatured: boolean) {
    try {
        const { adminId } = await requireAdmin();
        await prisma.product.update({
            where: { id: productId },
            data: { isFeatured: Boolean(isFeatured) },
        });
        await logAdminAction({
            performedBy: adminId,
            action: 'PRODUCT_FEATURED_UPDATED',
            entity: 'Product',
            entityId: productId,
            details: `isFeatured=${Boolean(isFeatured)}`,
        });
        revalidatePath('/dashboard/admin/products');
        revalidatePath('/');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to update product featured status:', error);
        return { success: false, error: error?.message || 'Failed to update featured status' };
    }
}

export async function deleteProduct(productId: string) {
    try {
        const { adminId } = await requireAdmin();

        // Never delete historical OrderItem rows; archive products with order/swap history.
        const [orderItemCount, swapCount] = await Promise.all([
            prisma.orderItem.count({ where: { productId } }),
            prisma.swapProposal.count({ where: { productId, status: { notIn: ['declined', 'cancelled'] } } }),
        ]);

        if (orderItemCount > 0 || swapCount > 0) {
            await prisma.product.update({
                where: { id: productId },
                data: { status: 'ARCHIVED', inventory: 0, isFeatured: false },
            });
            await logAdminAction({
                performedBy: adminId,
                action: 'PRODUCT_ARCHIVED',
                entity: 'Product',
                entityId: productId,
                details: 'Archived product to preserve historical order/swap records',
            });
        } else {
            await prisma.$transaction([
                prisma.productView.deleteMany({ where: { productId } }),
                prisma.review.deleteMany({ where: { productId } }),
                prisma.wishlistItem.deleteMany({ where: { productId } }),
                prisma.swapProposal.deleteMany({ where: { productId } }),
                prisma.product.delete({ where: { id: productId } }),
            ]);
            await logAdminAction({
                performedBy: adminId,
                action: 'PRODUCT_DELETED',
                entity: 'Product',
                entityId: productId,
                details: 'Hard-deleted product with zero orders',
            });
        }

        revalidatePath('/dashboard/admin/products');
        revalidatePath('/products');
        revalidatePath('/swap');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to delete product:', error?.message || error);
        return { success: false, error: error?.message || 'Failed to delete product' };
    }
}
