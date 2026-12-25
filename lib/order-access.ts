import prisma from '@/lib/prisma';

/** The buyer, an admin, or a seller with an item in the order may see its shipping details. */
export async function canAccessOrder(userId: string, orderId: string): Promise<boolean> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role === 'ADMIN') return true;

    const count = await prisma.order.count({
        where: {
            id: orderId,
            OR: [{ userId }, { items: { some: { product: { shop: { ownerId: userId } } } } }],
        },
    });
    return count > 0;
}
