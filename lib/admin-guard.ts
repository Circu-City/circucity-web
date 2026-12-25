import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';

export async function requireAdmin(): Promise<{ adminId: string }> {
    const { userId } = await auth();
    if (!userId) {
        throw new Error('Unauthorized: Sign-in required');
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true },
    });

    if (!user || user.role !== 'ADMIN') {
        throw new Error('Forbidden: Admin privileges required');
    }

    return { adminId: user.id };
}

export async function logAdminAction(params: {
    performedBy: string;
    action: string;
    entity: string;
    entityId: string;
    details?: string;
}) {
    try {
        await prisma.auditLog.create({
            data: {
                performedBy: params.performedBy,
                action: params.action,
                entity: params.entity,
                entityId: params.entityId,
                details: params.details?.slice(0, 190) || null,
            },
        });
    } catch (e) {
        console.error('[AuditLog] Failed to record admin action:', e);
    }
}
