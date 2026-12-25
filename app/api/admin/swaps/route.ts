import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkRole } from '@/utils/roles';

export const dynamic = 'force-dynamic';

const STATUS_ORDER: Record<string, number> = {
    disputed: 0,
    shipped: 1,
    accepted: 2,
    pending: 3,
    completed: 4,
    cancelled: 5,
    declined: 6,
};

export async function GET(req: NextRequest) {
    if (!(await checkRole('admin'))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const filter = req.nextUrl.searchParams.get('status') || 'all';
    const where = filter === 'all' ? {} : filter === 'open' ? { status: { in: ['disputed', 'accepted', 'shipped'] } } : { status: filter };

    const swaps = await prisma.swapProposal.findMany({
        where,
        include: {
            product: { select: { id: true, name: true, price: true } },
            fromUser: { select: { id: true, name: true, email: true } },
            toUser: { select: { id: true, name: true, email: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 300,
    });

    const counts = await prisma.swapProposal.groupBy({ by: ['status'], _count: { _all: true } });

    const rows = swaps
        .map((s) => ({
            id: s.id,
            status: s.status,
            amount: s.amount,
            product: { id: s.product.id, name: s.product.name, price: Number(s.product.price || 0) },
            buyer: { name: s.fromUser?.name || 'Member', email: s.fromUser?.email || '' },
            owner: { name: s.toUser?.name || 'Member', email: s.toUser?.email || '' },
            disputeReason: s.disputeReason,
            trackingInfo: s.trackingInfo,
            disputeResolvedBy: s.disputeResolvedBy,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
            completedAt: s.completedAt,
        }))
        .sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9));

    return NextResponse.json({
        swaps: rows,
        counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    });
}
