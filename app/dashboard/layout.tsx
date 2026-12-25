import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { ensureCurrentUser } from '@/lib/ensure-user';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in');

  await ensureCurrentUser(userId);
  return children;
}
