import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';

export async function POST(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json().catch(() => ({}));
        const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
        const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 180) : '';
        const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';

        if (!subject || !message) {
            return NextResponse.json({ error: 'Subject and description are required' }, { status: 400 });
        }

        if (orderId) {
            const order = await prisma.order.findFirst({ where: { id: orderId, userId } });
            if (!order) {
                return NextResponse.json({ error: 'Order not found' }, { status: 404 });
            }
            if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
                await prisma.order.update({
                    where: { id: orderId },
                    data: { status: 'DISPUTED' },
                }).catch(() => {});
            }
        }

        const ticket = await prisma.ticket.create({
            data: {
                userId,
                subject: orderId ? `[Order #${orderId.slice(-6).toUpperCase()}] ${subject}` : subject,
                message,
                priority: orderId ? 'HIGH' : 'MEDIUM',
                status: 'OPEN',
            },
        });

        return NextResponse.json({ success: true, ticketId: ticket.id });
    } catch (e: any) {
        console.error('Ticket creation failed:', e);
        return NextResponse.json({ error: 'Could not submit issue. Please try again.' }, { status: 500 });
    }
}
