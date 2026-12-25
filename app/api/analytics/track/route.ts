import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { checkRole } from '@/utils/roles';

const RECENT: { userId: string; page: string; time: number }[] = [];

export async function POST(req: NextRequest) {
  try {
    const { userId: sessionUserId } = await auth();
    const { page } = await req.json();
    if (!page || typeof page !== 'string') return NextResponse.json({ ok: true });

    RECENT.push({ userId: sessionUserId || 'anon', page: page.slice(0, 200), time: Date.now() });
    if (RECENT.length > 5000) RECENT.splice(0, RECENT.length - 5000);

    return NextResponse.json({ ok: true, activityCount: RECENT.length });
  } catch {
    return NextResponse.json({ ok: true });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { userId: sessionUserId } = await auth();
    if (!sessionUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const requestedUserId = req.nextUrl.searchParams.get('userId');
    const isAdmin = await checkRole('admin');
    if (requestedUserId && requestedUserId !== sessionUserId && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const targetId = requestedUserId || (isAdmin ? null : sessionUserId);
    const userActivity = targetId ? RECENT.filter(a => a.userId === targetId).slice(-50) : RECENT.slice(-20);

    const pageCounts: Record<string, number> = {};
    userActivity.forEach(a => { pageCounts[a.page] = (pageCounts[a.page] || 0) + 1; });

    return NextResponse.json({
      recentPages: userActivity.map(a => a.page).filter((v, i, arr) => arr.lastIndexOf(v) === i).slice(-10),
      pageViews: Object.entries(pageCounts).map(([page, count]) => ({ page, count })).sort((a, b) => b.count - a.count),
      totalActivities: userActivity.length,
    });
  } catch {
    return NextResponse.json({ recentPages: [], pageViews: [] });
  }
}
