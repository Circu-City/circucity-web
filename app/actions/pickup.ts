'use server';

import { auth } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';

// The buyer confirms they collected a local pickup order. This is what marks it delivered.
export async function confirmPickup(orderId: string): Promise<{ ok: boolean; error?: string }> {
    const { userId } = await auth();
    if (!userId) return { ok: false, error: 'Please sign in.' };
    const order = await prisma.order.findFirst({ where: { id: orderId, userId } });
    if (!order || order.shippingAddressLine1 !== 'LOCAL PICKUP') return { ok: false, error: 'Order not found.' };
    if (order.status === 'DELIVERED') return { ok: true };
    if (order.status !== 'PAID') return { ok: false, error: 'This order cannot be confirmed right now.' };
    await prisma.order.update({ where: { id: orderId }, data: { status: 'DELIVERED' } });
    revalidatePath('/dashboard/orders/' + orderId);
    return { ok: true };
}
