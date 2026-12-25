import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { checkRole } from "@/utils/roles";

const MAX_OFFER = 100_000;

class SwapError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function errorResponse(e: unknown) {
  if (e instanceof SwapError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("Swap request failed:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

const CONTACT_VISIBLE_STATUSES = new Set(["accepted", "shipped", "completed", "disputed"]);

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ proposals: [] });

  const data = await prisma.swapProposal.findMany({
    where: { OR: [{ fromUserId: userId }, { toUserId: userId }] },
    include: {
      product: { select: { id: true, name: true, images: true, price: true } },
      fromUser: { select: { name: true, email: true } },
      toUser: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    proposals: data.map(p => {
      const incoming = p.toUserId === userId;
      const showContact = CONTACT_VISIBLE_STATUSES.has(p.status);
      const partnerEmail = showContact
        ? (incoming ? p.fromUser?.email : p.toUser?.email) || null
        : null;
      const partnerName = incoming ? (p.fromUser?.name || "Member") : (p.toUser?.name || "Member");

      return {
        id: p.id,
        product: {
          id: p.product.id,
          name: p.product.name,
          price: Number(p.product.price || 0),
          image: Array.isArray((p.product as any).images) ? ((p.product as any).images as string[])[0] : null,
        },
        fromUser: p.fromUser?.name || "Unknown",
        toUser: p.toUser?.name || "Unknown",
        partnerName,
        partnerEmail,
        amount: p.amount,
        message: p.message,
        swapProductName: p.swapProductName,
        trackingInfo: p.trackingInfo,
        sellerATracking: p.trackingInfo,
        disputeReason: p.disputeReason,
        status: p.status,
        createdAt: p.createdAt,
        completedAt: p.completedAt,
        incoming,
      };
    }),
  });
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { productId } = body;
    const amount = Number(body.amount);
    if (typeof productId !== "string" || !productId) throw new SwapError("Missing product");
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_OFFER) throw new SwapError("Enter a whole number of tokens above zero");

    const message = typeof body.message === "string" ? body.message.slice(0, 1000) : null;
    const swapProductName = typeof body.swapProductName === "string" ? body.swapProductName.slice(0, 255) : null;

    const product = await prisma.product.findUnique({ where: { id: productId }, include: { shop: { select: { ownerId: true, status: true } } } });
    if (!product) throw new SwapError("Product not found", 404);
    if (product.status !== "ACTIVE" || product.inventory < 1 || product.shop.status !== "ACTIVE") {
      throw new SwapError("This item is no longer available");
    }

    const recipientId = product.shop.ownerId;
    if (recipientId === userId) throw new SwapError("You cannot make an offer on your own item");

    await prisma.$transaction(async tx => {
      const debit = await tx.user.updateMany({
        where: { id: userId, ecoPoints: { gte: amount } },
        data: { ecoPoints: { decrement: amount }, escrowBalance: { increment: amount } },
      });
      if (debit.count !== 1) throw new SwapError("You do not have enough eco tokens");

      const open = await tx.swapProposal.count({ where: { productId, fromUserId: userId, status: "pending" } });
      if (open > 0) throw new SwapError("You already have a pending offer for this item");

      await tx.swapProposal.create({
        data: { productId, fromUserId: userId, toUserId: recipientId, amount, message, swapProductName },
      });
      await tx.notification.create({
        data: {
          userId: recipientId,
          title: "New Swap Offer",
          message: `You received an offer of ${amount} EcoTokens for "${product.name}"`,
          type: "SWAP",
          link: "/dashboard/seller/swap",
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    return errorResponse(e);
  }
}

type Tx = Prisma.TransactionClient;

async function move(tx: Tx, id: string, from: string[], data: Prisma.SwapProposalUpdateManyMutationInput) {
  const result = await tx.swapProposal.updateMany({ where: { id, status: { in: from } }, data });
  if (result.count !== 1) throw new SwapError("This swap has already moved on. Refresh the page.", 409);
}

async function releaseEscrowToUser(tx: Tx, fromUserId: string, creditUserId: string, amount: number) {
  const sender = await tx.user.findUnique({ where: { id: fromUserId }, select: { escrowBalance: true } });
  const decEscrow = Math.min(Number(sender?.escrowBalance || 0), amount);
  if (decEscrow > 0) {
    await tx.user.update({ where: { id: fromUserId }, data: { escrowBalance: { decrement: decEscrow } } });
  }
  await tx.user.update({ where: { id: creditUserId }, data: { ecoPoints: { increment: amount } } });
}

async function notify(tx: Tx, userId: string, title: string, message: string, link: string) {
  await tx.notification.create({ data: { userId, title, message, type: "SWAP", link } });
}

export async function PUT(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { id, status } = body;
    const tracking = String(body.trackingInfo || body.tracking || "").slice(0, 500);
    const disputeReasonInput = String(body.evidence?.reason || body.disputeReason || "").trim().slice(0, 480);
    if (typeof id !== "string" || !id || typeof status !== "string") throw new SwapError("Missing fields");

    const proposal = await prisma.swapProposal.findUnique({
      where: { id },
      include: { product: { select: { name: true, co2Saved: true } } },
    });
    if (!proposal) throw new SwapError("Swap not found", 404);

    const isAdmin = await checkRole("admin");
    const isSeller = proposal.toUserId === userId;
    const isBuyer = proposal.fromUserId === userId;
    if (!isSeller && !isBuyer && !isAdmin) throw new SwapError("Swap not found", 404);

    const { productId, amount, fromUserId, toUserId } = proposal;
    const itemName = proposal.product.name;
    const itemCo2 = Number(proposal.product.co2Saved) > 0 ? Number(proposal.product.co2Saved) : 4.5;
    const orderId = `swap_order_${proposal.id}`;

    await prisma.$transaction(async tx => {
      if (status === "accepted") {
        if (!isSeller) throw new SwapError("Only the owner can accept", 403);
        await move(tx, id, ["pending"], { status: "accepted" });

        const held = await tx.checkoutReservation.aggregate({
          where: { productId, status: "ACTIVE", expiresAt: { gt: new Date() } },
          _sum: { quantity: true },
        });
        const taken = await tx.product.updateMany({
          where: { id: productId, status: "ACTIVE", inventory: { gt: held._sum.quantity || 0 } },
          data: { inventory: { decrement: 1 } },
        });
        if (taken.count !== 1) throw new SwapError("This item is no longer available", 409);

        const left = await tx.product.findUnique({ where: { id: productId }, select: { inventory: true } });
        if (left && left.inventory < 1) {
          await tx.product.update({ where: { id: productId }, data: { status: "SOLD" } });
          const others = await tx.swapProposal.findMany({ where: { productId, status: "pending", id: { not: id } } });
          for (const other of others) {
            await move(tx, other.id, ["pending"], { status: "declined" });
            await releaseEscrowToUser(tx, other.fromUserId, other.fromUserId, other.amount);
            await notify(tx, other.fromUserId, "Item no longer available", `"${itemName}" went to another member. Your ${other.amount} EcoTokens have been refunded.`, "/dashboard/seller/swap");
          }
        }

        await tx.order.create({
          data: {
            id: orderId,
            userId: fromUserId,
            total: 0,
            status: "PAID",
            stripeChargeId: "swap_" + id,
            items: { create: { productId, quantity: 1, price: 0, co2Saved: itemCo2 } },
          },
        });
        await notify(tx, fromUserId, "Swap Offer Accepted!", `Your offer for "${itemName}" was accepted! Open Swap Market -> Swaps to view contact email for campus handover, or pay shipping from your order.`, "/dashboard/seller/swap");
        await notify(tx, toUserId, "Swap Accepted — Coordinate Handover", `You accepted the offer for "${itemName}". Contact your swap partner to meet on campus or post the item.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "declined") {
        if (!isSeller) throw new SwapError("Only the owner can decline", 403);
        await move(tx, id, ["pending"], { status: "declined" });
        await releaseEscrowToUser(tx, fromUserId, fromUserId, amount);
        await notify(tx, fromUserId, "Swap Offer Declined", `Your offer for "${itemName}" was declined. Your ${amount} EcoTokens have been refunded.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "cancelled") {
        if (proposal.status === "pending") {
          if (!isBuyer) throw new SwapError("Only the sender can cancel a pending offer", 403);
          await move(tx, id, ["pending"], { status: "cancelled" });
        } else {
          if (!isBuyer && !isSeller && !isAdmin) throw new SwapError("Forbidden", 403);
          const order = await tx.order.findUnique({ where: { id: orderId }, select: { shippingName: true } });
          if (order?.shippingName && !isAdmin) throw new SwapError("Shipping has been paid for this swap. Please file a dispute or contact support.", 409);
          await move(tx, id, ["accepted"], { status: "cancelled" });
          await tx.product.update({ where: { id: productId }, data: { inventory: { increment: 1 } } });
          await tx.product.updateMany({ where: { id: productId, status: "SOLD" }, data: { status: "ACTIVE" } });
          await tx.order.updateMany({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "Swap cancelled" } });
        }
        await releaseEscrowToUser(tx, fromUserId, fromUserId, amount);
        await notify(tx, isBuyer ? toUserId : fromUserId, "Swap Cancelled", `The swap for "${itemName}" was cancelled and the tokens returned.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "shipped") {
        if (!isSeller) throw new SwapError("Only the owner can mark the item as sent", 403);
        await move(tx, id, ["accepted"], { status: "shipped", ...(tracking && { trackingInfo: tracking }) });
        await notify(tx, fromUserId, "Item Sent / Ready", `"${itemName}" is on its way${tracking ? `. Tracking / Note: ${tracking}` : ""}. Confirm "Received" when you have it.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "disputed") {
        if (!isBuyer && !isSeller) throw new SwapError("Forbidden", 403);
        if (!disputeReasonInput) throw new SwapError("Please describe the issue");
        await move(tx, id, ["accepted", "shipped"], {
          status: "disputed",
          disputeReason: disputeReasonInput,
          disputeEvidence: JSON.stringify({ filedBy: userId, filedAt: new Date().toISOString(), reason: disputeReasonInput }),
        });
        await notify(tx, isBuyer ? toUserId : fromUserId, "Swap Dispute Opened", `A dispute was opened on "${itemName}". Tokens remain safely held while support reviews.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "admin_release") {
        if (!isAdmin) throw new SwapError("Admin access required", 403);
        const now = new Date();
        await move(tx, id, ["disputed", "accepted", "shipped"], {
          status: "completed",
          completedAt: now,
          swapCompletedAt: now,
          disputeResolvedBy: userId,
        });
        await releaseEscrowToUser(tx, fromUserId, toUserId, amount);
        await tx.user.update({ where: { id: fromUserId }, data: { totalCo2Saved: { increment: itemCo2 } } }).catch(() => {});
        await tx.order.updateMany({ where: { id: orderId }, data: { status: "DELIVERED" } });
        await tx.auditLog.create({
          data: { performedBy: userId, action: "SWAP_DISPUTE_RELEASED", entity: "SwapProposal", entityId: id, details: `Released ${amount} tokens to owner` },
        });
        await notify(tx, toUserId, "Dispute Resolved — Tokens Released", `Support completed the swap for "${itemName}" and released ${amount} EcoTokens to you.`, "/dashboard/seller/swap");
        await notify(tx, fromUserId, "Dispute Resolved", `Support closed the dispute on "${itemName}" and completed the exchange.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "admin_refund") {
        if (!isAdmin) throw new SwapError("Admin access required", 403);
        await move(tx, id, ["disputed", "accepted", "shipped"], {
          status: "cancelled",
          disputeResolvedBy: userId,
        });
        await releaseEscrowToUser(tx, fromUserId, fromUserId, amount);
        await tx.product.update({ where: { id: productId }, data: { inventory: { increment: 1 } } });
        await tx.product.updateMany({ where: { id: productId, status: "SOLD" }, data: { status: "ACTIVE" } });
        await tx.order.updateMany({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "Dispute refunded by admin" } });
        await tx.auditLog.create({
          data: { performedBy: userId, action: "SWAP_DISPUTE_REFUNDED", entity: "SwapProposal", entityId: id, details: `Refunded ${amount} tokens to buyer` },
        });
        await notify(tx, fromUserId, "Dispute Resolved — Tokens Refunded", `Support refunded your ${amount} EcoTokens for "${itemName}".`, "/dashboard/seller/swap");
        await notify(tx, toUserId, "Dispute Resolved — Swap Cancelled", `Support cancelled the swap for "${itemName}" and returned the listing to active stock.`, "/dashboard/seller/swap");
        return;
      }

      if (status === "received" || status === "completed") {
        if (!isBuyer) throw new SwapError("Only the receiver can confirm receipt", 403);
        const now = new Date();
        await move(tx, id, ["accepted", "shipped"], { status: "completed", completedAt: now, swapCompletedAt: now });
        await releaseEscrowToUser(tx, fromUserId, toUserId, amount);
        await tx.user.update({ where: { id: fromUserId }, data: { totalCo2Saved: { increment: itemCo2 } } }).catch(() => {});
        await tx.order.updateMany({ where: { id: orderId }, data: { status: "DELIVERED" } });
        await notify(tx, toUserId, "Swap Completed!", `"${itemName}" was received. You earned ${amount} EcoTokens.`, "/dashboard/seller/swap");
        await notify(tx, fromUserId, "Swap Completed!", `Your swap for "${itemName}" is complete (+${itemCo2.toFixed(1)} kg CO₂ saved!).`, "/dashboard/seller/swap");
        return;
      }

      throw new SwapError("Invalid status");
    });

    return NextResponse.json({ success: true, completed: status === "received" || status === "completed" || status === "admin_release" });
  } catch (e) {
    return errorResponse(e);
  }
}
