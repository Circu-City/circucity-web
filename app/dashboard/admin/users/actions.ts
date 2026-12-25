'use server';

import prisma from '@/lib/prisma';
import { Role } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { requireAdmin, logAdminAction } from '@/lib/admin-guard';
import { deleteOrAnonymizeUser } from '@/lib/gdpr-delete-user';

const VALID_ROLES: Role[] = ['BUYER', 'SELLER', 'ADMIN'];

export async function updateUserRole(userId: string, role: Role) {
    try {
        const { adminId } = await requireAdmin();
        if (!VALID_ROLES.includes(role)) {
            return { success: false, error: 'Invalid role' };
        }
        await prisma.user.update({
            where: { id: userId },
            data: { role },
        });
        await logAdminAction({
            performedBy: adminId,
            action: 'USER_ROLE_UPDATED',
            entity: 'User',
            entityId: userId,
            details: `Role set to ${role}`,
        });
        revalidatePath('/dashboard/admin/users');
        revalidatePath('/', 'layout');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to update user role:', error);
        return { success: false, error: error?.message || 'Failed to update user role' };
    }
}

export async function deleteUser(userId: string) {
    try {
        const { adminId } = await requireAdmin();
        if (userId === adminId) {
            return { success: false, error: 'Cannot delete your own active admin account' };
        }
        const { mode } = await deleteOrAnonymizeUser(userId, adminId);
        revalidatePath('/dashboard/admin/users');
        revalidatePath('/', 'layout');
        return { success: true, mode };
    } catch (error: any) {
        console.error('Failed to delete user:', error);
        return { success: false, error: error?.message || 'Failed to delete user' };
    }
}

export async function updateUserProfile(userId: string, data: { name?: string; email?: string }) {
    try {
        const { adminId } = await requireAdmin();
        const cleanData: { name?: string; email?: string } = {};
        if (typeof data.name === 'string') cleanData.name = data.name.trim().slice(0, 120);
        if (typeof data.email === 'string' && data.email.includes('@')) {
            cleanData.email = data.email.trim().toLowerCase().slice(0, 190);
        }
        await prisma.user.update({
            where: { id: userId },
            data: cleanData,
        });
        await logAdminAction({
            performedBy: adminId,
            action: 'USER_PROFILE_UPDATED',
            entity: 'User',
            entityId: userId,
            details: 'Updated user profile fields',
        });
        revalidatePath('/dashboard/admin/users');
        revalidatePath('/', 'layout');
        return { success: true };
    } catch (error: any) {
        console.error('Failed to update user profile:', error);
        return { success: false, error: error?.message || 'Failed to update user profile' };
    }
}
