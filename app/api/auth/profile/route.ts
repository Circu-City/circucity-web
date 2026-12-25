import { NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { deleteOrAnonymizeUser } from "@/lib/gdpr-delete-user";

// GDPR Art. 17: self-service account erasure.
// Personal data is deleted, or anonymised where Swedish bookkeeping law requires order records to be kept.
export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== "DELETE") {
      return NextResponse.json({ error: "Type DELETE to confirm" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role === "ADMIN") {
      return NextResponse.json({ error: "Admin accounts must be removed by another admin." }, { status: 403 });
    }

    const openSwaps = await prisma.swapProposal.count({
      where: { OR: [{ fromUserId: userId }, { toUserId: userId }], status: { in: ["accepted", "shipped", "disputed"] } },
    });
    if (openSwaps > 0) {
      return NextResponse.json({ error: "Please complete or cancel your active swaps before deleting your account." }, { status: 409 });
    }

    const result = await deleteOrAnonymizeUser(userId, userId);

    try {
      const client = await clerkClient();
      await client.users.deleteUser(userId);
    } catch (clerkError) {
      console.error("[GDPR] Clerk user deletion failed (DB data already erased):", clerkError);
    }

    return NextResponse.json({ success: true, mode: result.mode });
  } catch (e: any) {
    console.error("[GDPR] Self-delete failed:", e);
    return NextResponse.json({ error: "Could not delete your account. Please contact support@circucity.com." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { name, email, phone, address, city, country, language, currency, notifications, newsletter, businessType, vatNumber } = body;

    // Update user in DB
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        name: name ?? undefined,
        billingName: name ?? undefined,
        billingAddress: address ?? undefined,
        billingCity: city ?? undefined,
        billingCountry: country ?? undefined,
        businessType: businessType ?? undefined,
        vatNumber: vatNumber ?? undefined,
      },
    });

    // Update or create Stripe Customer with tax data
    try {
      const customerData: any = {
        name: name ?? undefined,
        email: email ?? undefined,
        phone: phone ?? undefined,
        address: {
          line1: address ?? undefined,
          city: city ?? undefined,
          country: country ?? undefined,
        },
      };

      // If business with EU VAT, set tax ID
      if (businessType === 'business' && vatNumber && country && country !== 'NO') {
        customerData.tax_id_data = [
          {
            type: 'eu_vat',
            value: vatNumber,
          },
        ];
      }

      if (user.stripeCustomerId) {
        await stripe.customers.update(user.stripeCustomerId, customerData);
      } else {
        const customer = await stripe.customers.create({
          ...customerData,
          metadata: { clerkUserId: userId },
        });
        await prisma.user.update({
          where: { id: userId },
          data: { stripeCustomerId: customer.id },
        });
      }
    } catch (stripeError: any) {
      console.error("Failed to update Stripe Customer:", stripeError);
    }

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
