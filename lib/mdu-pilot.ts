import prisma from '@/lib/prisma';

export const MDU_WELCOME_TOKENS = 200;
export const PILOT_SECTION = 'pilot_mdu_members';
export const PILOT_SATISFACTION_SECTION = 'pilot_mdu_satisfaction';

export function isMduAcademicEmail(email?: string | null): boolean {
    if (!email) return false;
    const lower = email.trim().toLowerCase();
    return (
        lower.endsWith('@student.mdu.se') ||
        lower.endsWith('@mdu.se') ||
        lower.endsWith('@mdh.se') ||
        /@student\.[a-z0-9-]+\.se$/i.test(lower)
    );
}

export type PilotMemberRecord = {
    userId: string;
    joinedAt: string;
    source: 'mdu_email' | 'qr_cookie' | 'self_claim';
    emailDomain: string;
    welcomeTokens: number;
    campus?: string;
};

/**
 * Atomically enrolls a user in the MDU 90-day circular pilot and awards +200 Welcome EcoTokens once.
 * Uses PlatformSettings @@unique([section, key]) inside a transaction so concurrent calls can never double-grant.
 */
export async function enrollAndGrantPilotWelcome(params: {
    userId: string;
    email?: string | null;
    source: 'mdu_email' | 'qr_cookie' | 'self_claim';
    campus?: string;
}): Promise<{ enrolled: boolean; newlyGranted: boolean; welcomeTokens: number; ecoPoints: number }> {
    const { userId, email, source, campus } = params;

    const existingSetting = await prisma.platformSettings.findUnique({
        where: { section_key: { section: PILOT_SECTION, key: userId } },
    });

    if (existingSetting) {
        const u = await prisma.user.findUnique({ where: { id: userId }, select: { ecoPoints: true } });
        return {
            enrolled: true,
            newlyGranted: false,
            welcomeTokens: MDU_WELCOME_TOKENS,
            ecoPoints: Number(u?.ecoPoints || 0),
        };
    }

    const emailDomain = email && email.includes('@') ? email.split('@')[1].toLowerCase() : 'unknown';
    const record: PilotMemberRecord = {
        userId,
        joinedAt: new Date().toISOString(),
        source,
        emailDomain,
        welcomeTokens: MDU_WELCOME_TOKENS,
        ...(campus ? { campus } : {}),
    };

    try {
        const updatedUser = await prisma.$transaction(async (tx) => {
            await tx.platformSettings.create({
                data: {
                    section: PILOT_SECTION,
                    key: userId,
                    value: JSON.stringify(record),
                    updatedBy: userId.slice(0, 36),
                },
            });

            const u = await tx.user.update({
                where: { id: userId },
                data: { ecoPoints: { increment: MDU_WELCOME_TOKENS } },
                select: { ecoPoints: true },
            });

            await tx.notification.create({
                data: {
                    userId,
                    title: 'Welcome to the MDU Circular Pilot! (+200 EcoTokens)',
                    message: `You received ${MDU_WELCOME_TOKENS} starter EcoTokens. Browse the Swap Market or list textbooks, furniture, and household gear to exchange on campus!`,
                    type: 'SUCCESS',
                    link: '/dashboard/seller/swap',
                },
            });

            await tx.auditLog.create({
                data: {
                    performedBy: userId,
                    action: 'MDU_PILOT_WELCOME_GRANTED',
                    entity: 'User',
                    entityId: userId,
                    details: `+${MDU_WELCOME_TOKENS} EcoTokens (${source})`,
                },
            });

            return u;
        });

        return {
            enrolled: true,
            newlyGranted: true,
            welcomeTokens: MDU_WELCOME_TOKENS,
            ecoPoints: Number(updatedUser.ecoPoints),
        };
    } catch (err: any) {
        // Unique constraint collision under concurrent requests -> already granted
        if (err?.code === 'P2002') {
            const u = await prisma.user.findUnique({ where: { id: userId }, select: { ecoPoints: true } });
            return {
                enrolled: true,
                newlyGranted: false,
                welcomeTokens: MDU_WELCOME_TOKENS,
                ecoPoints: Number(u?.ecoPoints || 0),
            };
        }
        throw err;
    }
}
