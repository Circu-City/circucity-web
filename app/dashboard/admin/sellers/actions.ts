'use server';

import prisma from '@/lib/prisma';
import { ShopStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { requireAdmin, logAdminAction } from '@/lib/admin-guard';

const VALID_SHOP_STATUSES: ShopStatus[] = ['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED'];

export async function updateShopStatus(shopId: string, status: ShopStatus) {
    try {
        const { adminId } = await requireAdmin();
        if (!VALID_SHOP_STATUSES.includes(status)) {
            return { success: false, error: 'Invalid shop status' };
        }
        await prisma.shop.update({
            where: { id: shopId },
            data: { status },
        });
        await logAdminAction({
            performedBy: adminId,
            action: 'SHOP_STATUS_UPDATED',
            entity: 'Shop',
            entityId: shopId,
            details: `Shop status set to ${status}`,
        });
        revalidatePath('/dashboard/admin/sellers');
        revalidatePath('/products');
        revalidatePath('/shops');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to update shop status:', error);
        return { success: false, error: error?.message || 'Failed to update shop status' };
    }
}
