import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getPostNordClient } from '@/lib/postnord';
import { getShipmondoShipment } from '@/lib/shipmondo';
import { checkRole } from '@/utils/roles';

function isAuthorizedCron(req: NextRequest): boolean {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
    const keyParam = req.nextUrl.searchParams.get('key');
    return bearer === secret || keyParam === secret;
}

export async function GET(req: NextRequest) {
    const okCron = isAuthorizedCron(req);
    const okAdmin = okCron ? true : await checkRole('admin');
    if (!okCron && !okAdmin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const activeShipments = await prisma.shipment.findMany({
        where: {
            status: { notIn: ['DELIVERED', 'CANCELLED', 'RETURNED'] },
            order: { status: 'SHIPPED' },
        },
        take: 40,
        orderBy: { updatedAt: 'asc' },
    });

    let checked = 0;
    let delivered = 0;

    for (const s of activeShipments) {
        checked++;
        try {
            let isDelivered = false;
            if (s.carrier === 'Shipmondo' || s.shipmondoShipmentId) {
                const track = await getShipmondoShipment(s.shipmondoShipmentId || s.trackingNumber).catch(() => null);
                const st = String((track as any)?.status || (track as any)?.shipment_status || '').toUpperCase();
                if (st.includes('DELIVERED')) isDelivered = true;
            } else {
                const pn = getPostNordClient();
                const info = await pn.trackShipment(s.trackingNumber).catch(() => null);
                const st = String(info?.status || '').toUpperCase();
                if (st === 'DELIVERED') isDelivered = true;
            }

            if (isDelivered) {
                delivered++;
                await prisma.$transaction([
                    prisma.shipment.update({
                        where: { id: s.id },
                        data: { status: 'DELIVERED', actualDelivery: new Date() },
                    }),
                    prisma.order.updateMany({
                        where: { id: s.orderId, status: 'SHIPPED' },
                        data: { status: 'DELIVERED' },
                    }),
                ]);
            }
        } catch {}
    }

    return NextResponse.json({ ok: true, checked, delivered });
}
