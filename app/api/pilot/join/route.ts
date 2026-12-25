import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { ensureCurrentUser } from '@/lib/ensure-user';
import {
    MDU_WELCOME_TOKENS,
    PILOT_SECTION,
    isMduAcademicEmail,
    enrollAndGrantPilotWelcome,
} from '@/lib/mdu-pilot';

export async function GET() {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ authenticated: false, enrolled: false, welcomeTokens: MDU_WELCOME_TOKENS });

    const setting = await prisma.platformSettings.findUnique({
        where: { section_key: { section: PILOT_SECTION, key: userId } },
    });

    let info = null;
    if (setting?.value) {
        try { info = JSON.parse(setting.value); } catch {}
    }

    return NextResponse.json({
        authenticated: true,
        enrolled: Boolean(setting),
        welcomeTokens: MDU_WELCOME_TOKENS,
        member: info,
    });
}

export async function POST(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Sign in first to claim your MDU student starter tokens' }, { status: 401 });

        const user = await ensureCurrentUser(userId);
        if (!user) return NextResponse.json({ error: 'Account not ready yet. Please refresh.' }, { status: 409 });

        const body = await req.json().catch(() => ({}));
        const campus = typeof body.campus === 'string' ? body.campus.slice(0, 60) : undefined;
        const pilotCookie = req.cookies.get('cc_pilot')?.value;
        const source = isMduAcademicEmail(user.email)
            ? 'mdu_email'
            : pilotCookie === 'mdu'
                ? 'qr_cookie'
                : 'self_claim';

        const result = await enrollAndGrantPilotWelcome({
            userId,
            email: user.email,
            source,
            campus,
        });

        const res = NextResponse.json({
            success: true,
            ...result,
            message: result.newlyGranted
                ? `+${result.welcomeTokens} Welcome EcoTokens added! You are ready to start swapping.`
                : 'You are already enrolled in the MDU Circular Pilot.',
        });
        res.cookies.set('cc_pilot', 'mdu', { path: '/', maxAge: 90 * 24 * 60 * 60, sameSite: 'lax' });
        return res;
    } catch (e: any) {
        console.error('[Pilot Join] Error:', e);
        return NextResponse.json({ error: 'Could not enroll right now. Please try again.' }, { status: 500 });
    }
}
