import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function POST(req: NextRequest) {
    try {
        const { ids } = await req.json();
        if (!Array.isArray(ids) || ids.length === 0) {
            return NextResponse.json({ stock: {} });
        }
        const products = await prisma.product.findMany({
            where: { id: { in: ids } },
            select: { id: true, inventory: true, status: true },
        });
        const stock: Record<string, number> = {};
        for (const p of products) {
            stock[p.id] = p.status !== 'ACTIVE' ? 0 : p.inventory;
        }
        for (const id of ids) {
            if (!(id in stock)) stock[id] = 0;
        }
        return NextResponse.json({ stock });
    } catch {
        return NextResponse.json({ stock: {} });
    }
}
