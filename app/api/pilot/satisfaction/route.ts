import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { PILOT_SATISFACTION_SECTION } from '@/lib/mdu-pilot';

export const dynamic = 'force-dynamic';

type SatisfactionRecord = {
    swapId: string;
    userId: string;
    satisfied: boolean;
    comment?: string;
    role: 'buyer' | 'owner';
    createdAt: string;
};

export async function GET() {
    const { userId } = await auth();

    const rows = await prisma.platformSettings.findMany({
        where: { section: PILOT_SATISFACTION_SECTION },
        select: { key: true, value: true },
    });

    let satisfiedCount = 0;
    const ratedSwapIds: string[] = [];
    for (const r of rows) {
        try {
            const rec = JSON.parse(r.value || '{}') as SatisfactionRecord;
            if (rec.satisfied) satisfiedCount++;
            if (userId && rec.userId === userId) ratedSwapIds.push(rec.swapId);
        } catch {}
    }

    const totalResponses = rows.length;
    return NextResponse.json({
        ratedSwapIds,
        satisfiedCount,
        totalResponses,
        satisfactionPct: totalResponses ? Math.round((satisfiedCount / totalResponses) * 1000) / 10 : null,
    });
}

export async function POST(req: NextRequest) {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const swapId = typeof body.swapId === 'string' ? body.swapId : '';
    if (!swapId || typeof body.satisfied !== 'boolean') {
        return NextResponse.json({ error: 'swapId and satisfied are required' }, { status: 400 });
    }
    const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 500) : undefined;

    const swap = await prisma.swapProposal.findUnique({
        where: { id: swapId },
        select: { status: true, fromUserId: true, toUserId: true },
    });
    if (!swap || (swap.fromUserId !== userId && swap.toUserId !== userId)) {
        return NextResponse.json({ error: 'Swap not found' }, { status: 404 });
    }
    if (swap.status !== 'completed') {
        return NextResponse.json({ error: 'You can rate a swap once it is completed' }, { status: 409 });
    }

    const record: SatisfactionRecord = {
        swapId,
        userId,
        satisfied: body.satisfied,
        ...(comment ? { comment } : {}),
        role: swap.fromUserId === userId ? 'buyer' : 'owner',
        createdAt: new Date().toISOString(),
    };

    try {
        await prisma.platformSettings.create({
            data: {
                section: PILOT_SATISFACTION_SECTION,
                key: `${swapId}_${userId}`.slice(0, 100),
                value: JSON.stringify(record),
                updatedBy: userId.slice(0, 36),
            },
        });
    } catch (e: any) {
        if (e?.code === 'P2002') {
            return NextResponse.json({ error: 'You already rated this swap' }, { status: 409 });
        }
        console.error('[Pilot Satisfaction] Failed:', e);
        return NextResponse.json({ error: 'Could not save feedback' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
}
