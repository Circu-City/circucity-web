import { currentUser } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { syncClerkUser } from '@/lib/sync-clerk-user';

/**
 * Ensure an authenticated Clerk user has a matching local database record,
 * automatically honoring MDU campus QR cookies (`cc_pilot=mdu`) or `@mdu.se` emails.
 */
export async function ensureCurrentUser(userId: string) {
  const clerkUser = await currentUser();
  if (!clerkUser || clerkUser.id !== userId) return null;

  const primaryEmail = clerkUser.emailAddresses.find(
    (address) => address.id === clerkUser.primaryEmailAddressId,
  )?.emailAddress || clerkUser.emailAddresses[0]?.emailAddress;

  if (!primaryEmail) return null;

  let pilotCookie: string | null = null;
  try {
    const cookieStore = await cookies();
    pilotCookie = cookieStore.get('cc_pilot')?.value || null;
  } catch {}

  const profile = {
    id: userId,
    email: primaryEmail.toLowerCase(),
    name: `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || null,
    image: clerkUser.imageUrl || null,
    pilotCookie,
  };

  return (await syncClerkUser(profile)).user;
}
