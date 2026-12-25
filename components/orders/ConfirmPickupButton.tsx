'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { confirmPickup } from '@/app/actions/pickup';

export default function ConfirmPickupButton({ orderId }: { orderId: string }) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    return (
        <div className="mt-4">
            <button
                disabled={busy}
                onClick={async () => {
                    setBusy(true);
                    setError(null);
                    const r = await confirmPickup(orderId);
                    if (!r.ok) { setError(r.error || 'Something went wrong.'); setBusy(false); return; }
                    router.refresh();
                }}
                className="w-full py-2.5 rounded-xl bg-[#2D5F3F] text-white font-bold text-sm hover:bg-[#1a3a28] disabled:opacity-50"
            >
                {busy ? 'Saving…' : 'I have collected my item'}
            </button>
            {error && <p role="alert" className="text-xs text-red-600 mt-2">{error}</p>}
        </div>
    );
}
