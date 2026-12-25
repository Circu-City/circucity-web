'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gift, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export function MduJoinButton({ signedIn }: { signedIn: boolean }) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);

    const join = async () => {
        if (!signedIn) {
            router.push('/sign-up?redirect_url=/mdu');
            return;
        }
        setBusy(true);
        try {
            const res = await fetch('/api/pilot/join', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({}),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not join');
            toast.success(data.message);
            router.push('/dashboard/seller/swap');
        } catch (e: any) {
            toast.error(e.message || 'Could not join right now');
        } finally {
            setBusy(false);
        }
    };

    return (
        <button onClick={join} disabled={busy} className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F4D35E] text-[#2D5F3F] font-bold hover:bg-white disabled:opacity-60">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
            {signedIn ? 'Join pilot & claim 200 EcoTokens' : 'Sign up & get 200 EcoTokens'}
        </button>
    );
}
