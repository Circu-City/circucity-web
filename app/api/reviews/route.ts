import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId");
  if (!productId) return NextResponse.json({ reviews: [] });

  const reviews = await prisma.review.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true } } },
    take: 20,
  });

  return NextResponse.json({
    reviews: reviews.map(r => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      user: r.user,
      createdAt: r.createdAt,
    })),
  });
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { productId, rating, comment } = await req.json();
    const stars = Number(rating);
    if (typeof productId !== "string" || typeof comment !== "string" || !comment.trim()) {
      return NextResponse.json({ error: "All fields required" }, { status: 400 });
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return NextResponse.json({ error: "Rating must be between 1 and 5" }, { status: 400 });
    }

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { shop: { select: { ownerId: true } } },
    });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    if (product.shop.ownerId === userId) {
      return NextResponse.json({ error: "You cannot review your own item" }, { status: 400 });
    }

    const existing = await prisma.review.findFirst({ where: { userId, productId } });
    if (existing) {
      return NextResponse.json({ error: "You've already reviewed this product" }, { status: 400 });
    }

    const review = await prisma.review.create({
      data: { userId, productId, rating: stars, comment: comment.trim().slice(0, 2000) },
      include: { user: { select: { name: true } } },
    });

    // The token bonus is only for people who actually received the item.
    let tokenMessage = "";
    const received = await prisma.order.count({
      where: { userId, status: { in: ["SHIPPED", "DELIVERED"] }, items: { some: { productId } } },
    });
    if (received > 0) {
      await prisma.user.update({ where: { id: userId }, data: { ecoPoints: { increment: 50 } } });
      tokenMessage = "+50 tokens for your review!";
    }

    return NextResponse.json({ review, tokenMessage });
  } catch (e) {
    console.error("Create review failed:", e);
    return NextResponse.json({ error: "Could not save your review" }, { status: 500 });
  }
}
