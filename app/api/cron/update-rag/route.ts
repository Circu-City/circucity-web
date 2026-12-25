import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkRole } from "@/utils/roles";

const RAG_KEY = process.env.RAG_API_KEY || "";
const RAG_URL = process.env.RAG_API_URL?.replace(/\/+$/, "") || "http://127.0.0.1:3003";

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const keyParam = req.nextUrl.searchParams.get("key");
  return bearer === secret || keyParam === secret;
}

export async function GET(req: NextRequest) {
  const authorizedByCron = isAuthorizedCron(req);
  const authorizedByAdmin = authorizedByCron ? true : await checkRole("admin");

  if (!authorizedByCron && !authorizedByAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();

  try {
    if (!RAG_KEY) {
      return NextResponse.json({ ok: false, error: "RAG_API_KEY not configured" }, { status: 500 });
    }

    const products = await prisma.product.findMany({
      where: { status: "ACTIVE", moderationStatus: "APPROVED", shop: { status: "ACTIVE" } },
      include: { category: true, shop: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const catalog = {
      total: products.length,
      updatedAt: new Date().toISOString(),
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        price: Number(p.price),
        description: p.description?.substring(0, 500) || "",
        category: p.category?.name || "",
        shop: p.shop?.name || "",
        stock: p.inventory,
        weight: p.weight,
        co2Saved: Number(p.co2Saved) || 0,
        image: Array.isArray(p.images) ? (p.images as string[])[0] : null,
      })),
    };

    const res = await fetch(`${RAG_URL}/sync/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": RAG_KEY },
      body: JSON.stringify(catalog),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      rag: res?.ok ? "synced" : "degraded",
      productsSynced: catalog.total,
      durationMs: Date.now() - startTime,
    });
  } catch {
    return NextResponse.json({
      ok: false,
      rag: "offline",
      durationMs: Date.now() - startTime,
    });
  }
}
