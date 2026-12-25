import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkRole } from '@/utils/roles';
import { PILOT_SECTION, PILOT_SATISFACTION_SECTION, isMduAcademicEmail } from '@/lib/mdu-pilot';

export const dynamic = 'force-dynamic';

const TARGETS = {
    registered: 300,
    registeredMin: 100,
    products: 200,
    exchanges: 100,
    satisfactionPct: 80,
};

const DEFAULT_ITEM_KG = 0.5;
const DEFAULT_SWAP_CO2_KG = 4.5;

export async function GET(req: NextRequest) {
    if (!(await checkRole('admin'))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // 1. Pilot members: explicit enrolments plus anyone signed up with an MDU address
    const memberRows = await prisma.platformSettings.findMany({
        where: { section: PILOT_SECTION },
        select: { key: true, value: true, createdAt: true },
    });
    const memberIds = new Set<string>(memberRows.map((r) => r.key));
    const sources: Record<string, number> = {};
    let welcomeTokensMinted = 0;
    let pilotStart: Date | null = null;
    for (const r of memberRows) {
        try {
            const rec = JSON.parse(r.value || '{}');
            sources[rec.source || 'unknown'] = (sources[rec.source || 'unknown'] || 0) + 1;
            welcomeTokensMinted += Number(rec.welcomeTokens || 0);
            const joined = rec.joinedAt ? new Date(rec.joinedAt) : r.createdAt;
            if (joined && (!pilotStart || joined < pilotStart)) pilotStart = joined;
        } catch {}
    }

    const academicUsers = await prisma.user.findMany({
        where: { OR: [{ email: { endsWith: '@student.mdu.se' } }, { email: { endsWith: '@mdu.se' } }, { email: { endsWith: '@mdh.se' } }] },
        select: { id: true, email: true },
    });
    let academicNotEnrolled = 0;
    for (const u of academicUsers) {
        if (isMduAcademicEmail(u.email) && !memberIds.has(u.id)) {
            memberIds.add(u.id);
            academicNotEnrolled++;
        }
    }
    const ids = Array.from(memberIds);

    // 2. Listings by pilot members
    const products = ids.length
        ? await prisma.product.findMany({
              where: { shop: { ownerId: { in: ids } }, status: { not: 'ARCHIVED' } },
              select: { id: true, shop: { select: { ownerId: true } }, category: { select: { name: true } } },
          })
        : [];
    const byCategory: Record<string, number> = {};
    const listingsPerUser: Record<string, number> = {};
    for (const p of products) {
        const c = p.category?.name || 'Other';
        byCategory[c] = (byCategory[c] || 0) + 1;
        listingsPerUser[p.shop.ownerId] = (listingsPerUser[p.shop.ownerId] || 0) + 1;
    }

    // 3. Completed swaps involving pilot members
    const swaps = ids.length
        ? await prisma.swapProposal.findMany({
              where: { OR: [{ fromUserId: { in: ids } }, { toUserId: { in: ids } }] },
              select: {
                  id: true,
                  status: true,
                  amount: true,
                  fromUserId: true,
                  toUserId: true,
                  product: { select: { price: true, weight: true, co2Saved: true } },
              },
          })
        : [];
    const completedSwaps = swaps.filter((s) => s.status === 'completed');
    const swapsPerUser: Record<string, number> = {};
    let tokensExchanged = 0;
    let savingsSek = 0;
    let wasteKg = 0;
    let co2Kg = 0;
    for (const s of completedSwaps) {
        tokensExchanged += s.amount;
        savingsSek += Number(s.product.price || 0);
        wasteKg += Number(s.product.weight) > 0 ? Number(s.product.weight) : DEFAULT_ITEM_KG;
        co2Kg += Number(s.product.co2Saved) > 0 ? Number(s.product.co2Saved) : DEFAULT_SWAP_CO2_KG;
        for (const u of [s.fromUserId, s.toUserId]) if (memberIds.has(u)) swapsPerUser[u] = (swapsPerUser[u] || 0) + 1;
    }

    // 4. Paid purchases (second-hand sales) by pilot members, excluding swap orders
    const orders = ids.length
        ? await prisma.order.findMany({
              where: { userId: { in: ids }, status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] }, NOT: { id: { startsWith: 'swap_order_' } } },
              select: { items: { select: { quantity: true, co2Saved: true, product: { select: { weight: true } } } } },
          })
        : [];
    let purchasedItems = 0;
    for (const o of orders) {
        for (const it of o.items) {
            purchasedItems += it.quantity;
            wasteKg += (Number(it.product.weight) > 0 ? Number(it.product.weight) : DEFAULT_ITEM_KG) * it.quantity;
            co2Kg += Number(it.co2Saved || 0) * it.quantity;
        }
    }

    // 5. Satisfaction
    const satRows = await prisma.platformSettings.findMany({ where: { section: PILOT_SATISFACTION_SECTION }, select: { value: true } });
    let satisfied = 0;
    const comments: { satisfied: boolean; comment: string; createdAt: string }[] = [];
    for (const r of satRows) {
        try {
            const rec = JSON.parse(r.value || '{}');
            if (rec.satisfied) satisfied++;
            if (rec.comment) comments.push({ satisfied: !!rec.satisfied, comment: rec.comment, createdAt: rec.createdAt });
        } catch {}
    }
    const satisfactionPct = satRows.length ? Math.round((satisfied / satRows.length) * 1000) / 10 : null;

    // 6. Engagement
    const activeUsers = new Set<string>([...Object.keys(listingsPerUser), ...Object.keys(swapsPerUser)]);
    const repeatUsers = Array.from(activeUsers).filter((u) => (listingsPerUser[u] || 0) + (swapsPerUser[u] || 0) >= 2).length;

    const stats = {
        generatedAt: new Date().toISOString(),
        pilotStart: pilotStart ? (pilotStart as Date).toISOString() : null,
        targets: TARGETS,
        registered: { total: ids.length, enrolled: memberRows.length, academicNotEnrolled, sources },
        products: { total: products.length, byCategory },
        exchanges: {
            total: completedSwaps.length + purchasedItems,
            completedSwaps: completedSwaps.length,
            purchasedItems,
            openSwaps: swaps.filter((s) => ['pending', 'accepted', 'shipped'].includes(s.status)).length,
            disputedSwaps: swaps.filter((s) => s.status === 'disputed').length,
        },
        satisfaction: { responses: satRows.length, satisfied, pct: satisfactionPct, recentComments: comments.slice(-20).reverse() },
        tokens: { welcomeTokensMinted, tokensExchanged },
        engagement: {
            activeUsers: activeUsers.size,
            repeatUsers,
            repeatPct: activeUsers.size ? Math.round((repeatUsers / activeUsers.size) * 1000) / 10 : 0,
        },
        impact: {
            savingsSek: Math.round(savingsSek),
            wasteDivertedKg: Math.round(wasteKg * 10) / 10,
            co2AvoidedKg: Math.round(co2Kg * 10) / 10,
            method: `Savings = listed price of items exchanged with EcoTokens. Waste = item weight (or ${DEFAULT_ITEM_KG} kg if unknown) for completed swaps and second-hand purchases. CO2 = listing CO2 estimate (or ${DEFAULT_SWAP_CO2_KG} kg per swap if missing).`,
        },
    };

    if (req.nextUrl.searchParams.get('format') === 'csv') {
        const lines: [string, string | number, string | number][] = [
            ['Registered pilot students', stats.registered.total, TARGETS.registered],
            ['Products listed', stats.products.total, TARGETS.products],
            ['Successful exchanges', stats.exchanges.total, TARGETS.exchanges],
            ['  of which EcoToken swaps', stats.exchanges.completedSwaps, ''],
            ['  of which second-hand purchases', stats.exchanges.purchasedItems, ''],
            ['Participant satisfaction (%)', stats.satisfaction.pct ?? 'n/a', TARGETS.satisfactionPct],
            ['Satisfaction responses', stats.satisfaction.responses, ''],
            ['Welcome EcoTokens minted', stats.tokens.welcomeTokensMinted, ''],
            ['EcoTokens exchanged in swaps', stats.tokens.tokensExchanged, ''],
            ['Active participants', stats.engagement.activeUsers, ''],
            ['Repeat participants (2+ listings/swaps)', stats.engagement.repeatUsers, ''],
            ['Repeat participation (%)', stats.engagement.repeatPct, ''],
            ['Estimated student savings (SEK)', stats.impact.savingsSek, ''],
            ['Waste diverted (kg)', stats.impact.wasteDivertedKg, ''],
            ['CO2 avoided (kg CO2e)', stats.impact.co2AvoidedKg, ''],
        ];
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const csv = ['Metric,Value,Target', ...lines.map((l) => l.map(esc).join(','))].join('\n') + `\n\n${esc('Method: ' + stats.impact.method)}\n${esc('Generated ' + stats.generatedAt)}\n`;
        return new NextResponse(csv, {
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="mdu-pilot-report-${stats.generatedAt.slice(0, 10)}.csv"`,
            },
        });
    }

    return NextResponse.json(stats);
}
