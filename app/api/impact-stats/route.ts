import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DEFAULT_SWAP_CO2_KG = 4.5;
const KG_CO2_PER_TREE_YEAR = 21;

/**
 * Public impact counters. Only counts CO2 from items that actually changed hands:
 * paid/shipped/delivered order items (excluding swap orders, counted separately)
 * plus completed EcoToken swaps. No baselines, no unsold catalogue, no double counting.
 */
export async function GET() {
    try {
        const [userCount, productCount, orderCount, soldItems, completedSwaps, ecoPointsAgg] = await Promise.all([
            prisma.user.count(),
            prisma.product.count({ where: { status: "ACTIVE", moderationStatus: "APPROVED", shop: { status: "ACTIVE" } } }),
            prisma.order.count({ where: { status: { in: ["PAID", "SHIPPED", "DELIVERED"] }, NOT: { id: { startsWith: "swap_order_" } } } }),
            prisma.orderItem.findMany({
                where: { order: { status: { in: ["PAID", "SHIPPED", "DELIVERED"] }, NOT: { id: { startsWith: "swap_order_" } } } },
                select: { quantity: true, co2Saved: true, product: { select: { co2Saved: true } } },
            }),
            prisma.swapProposal.findMany({
                where: { status: "completed" },
                select: { product: { select: { co2Saved: true } } },
            }),
            prisma.user.aggregate({ _sum: { ecoPoints: true } }),
        ]);

        let ordersCo2 = 0;
        for (const item of soldItems) {
            const perItem = Number(item.co2Saved) > 0 ? Number(item.co2Saved) : Number(item.product?.co2Saved) || 0;
            ordersCo2 += perItem * (Number(item.quantity) || 1);
        }

        let swapsCo2 = 0;
        for (const s of completedSwaps) {
            swapsCo2 += Number(s.product?.co2Saved) > 0 ? Number(s.product.co2Saved) : DEFAULT_SWAP_CO2_KG;
        }

        const totalCo2Saved = Math.round((ordersCo2 + swapsCo2) * 10) / 10;

        return NextResponse.json({
            users: userCount,
            totalCo2Saved,
            totalEcoPoints: Math.round(Number(ecoPointsAgg._sum.ecoPoints) || 0),
            ordersCount: orderCount,
            productsCount: productCount,
            treesEquivalent: Math.round((totalCo2Saved / KG_CO2_PER_TREE_YEAR) * 10) / 10,
            waterSavedLiters: Math.round(totalCo2Saved * 120),
            swapsCount: completedSwaps.length,
            method: "CO2 from sold second-hand items and completed swaps only. Trees = kg CO2 / 21 (one tree absorbs about 21 kg CO2 per year).",
            timestamp: new Date().toISOString(),
        }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    } catch (error) {
        console.error("Error in /api/impact-stats:", error);
        return NextResponse.json({ error: "Impact stats unavailable" }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
    }
}
