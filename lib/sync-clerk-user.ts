import prisma from '@/lib/prisma';
import { isMduAcademicEmail, enrollAndGrantPilotWelcome } from '@/lib/mdu-pilot';

export type ClerkUserProfile = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  pilotCookie?: string | null;
};

/** Idempotently reconcile a Clerk identity with the local User record and auto-enroll MDU pilot students. */
export async function syncClerkUser(profile: ClerkUserProfile) {
  const normalizedEmail = profile.email.toLowerCase();
  const core = {
    id: profile.id,
    email: normalizedEmail,
    name: profile.name,
    image: profile.image,
  };

  let user = await prisma.user.findUnique({ where: { id: core.id } });
  let created = false;

  if (user) {
    user = await prisma.user.update({
      where: { id: core.id },
      data: { email: core.email, name: core.name, image: core.image },
    });
  } else {
    const byEmail = await prisma.user.findUnique({ where: { email: core.email } });
    if (byEmail) {
      user = await prisma.user.update({
        where: { email: core.email },
        data: core,
      });
    } else {
      user = await prisma.user.create({ data: core });
      created = true;
    }
  }

  const isAcademic = isMduAcademicEmail(normalizedEmail);
  const fromQrCookie = profile.pilotCookie === 'mdu';

  if (isAcademic || fromQrCookie) {
    try {
      const grant = await enrollAndGrantPilotWelcome({
        userId: user.id,
        email: normalizedEmail,
        source: isAcademic ? 'mdu_email' : 'qr_cookie',
      });
      if (grant.newlyGranted) {
        user = { ...user, ecoPoints: grant.ecoPoints };
      }
    } catch (e) {
      console.error('[MDU Pilot] Auto-enroll failed:', e);
    }
  }

  return { user, created };
}
