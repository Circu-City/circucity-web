import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";

// Only bonuses the server can limit by itself. Review bonuses are granted by the reviews API.
const BONUSES = {
  login: { amount: 10, field: "lastLoginDate", label: "daily login" },
  share: { amount: 25, field: "lastShareDate", label: "sharing" },
} as const;

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const action = (body.action || "login") as keyof typeof BONUSES;
    if (!Object.prototype.hasOwnProperty.call(BONUSES, action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
    const { amount, field, label } = BONUSES[action];

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    // One conditional update, so parallel requests cannot collect the bonus twice.
    const awarded = await prisma.user.updateMany({
      where: { id: userId, OR: [{ [field]: null }, { [field]: { lt: startOfDay } }] },
      data: { ecoPoints: { increment: amount }, [field]: new Date() },
    });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { ecoPoints: true } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const bonusAwarded = awarded.count === 1;
    return NextResponse.json({
      success: true,
      ecoPoints: Number(user.ecoPoints),
      bonusAwarded,
      ...(bonusAwarded && { bonus: amount, message: `+${amount} tokens for ${label}!` }),
    });
  } catch (e) {
    console.error("Earn tokens failed:", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
