import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const ids = Array.isArray(body.ids) ? body.ids.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100) : [];
        if (ids.length === 0) {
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
