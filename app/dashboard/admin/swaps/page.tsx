'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Loader2, RefreshCw, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

type SwapRow = {
    id: string;
    status: string;
    amount: number;
    product: { id: string; name: string; price: number };
    buyer: { name: string; email: string };
    owner: { name: string; email: string };
    disputeReason: string | null;
    trackingInfo: string | null;
    disputeResolvedBy: string | null;
    createdAt: string;
    updatedAt: string;
};

const FILTERS = [
    { key: 'disputed', label: 'Disputed' },
    { key: 'open', label: 'Open (accepted / sent / disputed)' },
    { key: 'completed', label: 'Completed' },
    { key: 'all', label: 'All' },
];

const badge: Record<string, string> = {
    disputed: 'bg-orange-100 text-orange-700',
    accepted: 'bg-blue-100 text-blue-700',
    shipped: 'bg-purple-100 text-purple-700',
    pending: 'bg-yellow-100 text-yellow-700',
    completed: 'bg-green-100 text-green-700',
    cancelled: 'bg-gray-100 text-gray-600',
    declined: 'bg-red-100 text-red-700',
};

export default function AdminSwapsPage() {
    const [filter, setFilter] = useState('disputed');
    const [rows, setRows] = useState<SwapRow[]>([]);
    const [counts, setCounts] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/swaps?status=${filter}`, { credentials: 'include' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed');
            setRows(data.swaps || []);
            setCounts(data.counts || {});
        } catch (e: any) {
            toast.error(e.message || 'Could not load swaps');
        } finally {
            setLoading(false);
        }
    }, [filter]);

    useEffect(() => { load(); }, [load]);

    const resolve = async (id: string, action: 'admin_release' | 'admin_refund') => {
        const msg = action === 'admin_release'
            ? 'Complete this swap and release the held tokens to the item owner?'
            : 'Cancel this swap, refund the tokens to the buyer and return the item to stock?';
        if (!confirm(msg)) return;
        setBusy(id);
        try {
            const res = await fetch('/api/swap/proposals', {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, status: action }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed');
            toast.success(action === 'admin_release' ? 'Tokens released to owner' : 'Tokens refunded and swap cancelled');
            load();
        } catch (e: any) {
            toast.error(e.message || 'Action failed');
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Swap Disputes</h1>
                    <p className="text-sm text-gray-500">Review EcoToken swaps and resolve disputes. Every resolution is written to the audit log.</p>
                </div>
                <button onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border bg-white text-sm font-medium hover:bg-gray-50">
                    <RefreshCw className="w-4 h-4" /> Refresh
                </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {['disputed', 'accepted', 'shipped', 'completed', 'cancelled'].map((s) => (
                    <div key={s} className="bg-white rounded-xl border p-4">
                        <p className="text-xs uppercase text-gray-500">{s}</p>
                        <p className="text-2xl font-bold">{counts[s] || 0}</p>
                    </div>
                ))}
            </div>

            <div className="flex gap-2 flex-wrap">
                {FILTERS.map((f) => (
                    <button key={f.key} onClick={() => setFilter(f.key)} className={`px-3 py-1.5 rounded-full text-xs font-semibold ${filter === f.key ? 'bg-[#2D5F3F] text-white' : 'bg-white border text-gray-600'}`}>
                        {f.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#2D5F3F]" /></div>
            ) : rows.length === 0 ? (
                <div className="bg-white rounded-xl border p-12 text-center text-gray-500">No swaps in this view.</div>
            ) : (
                <div className="space-y-3">
                    {rows.map((r) => {
                        const resolvable = ['disputed', 'accepted', 'shipped'].includes(r.status);
                        return (
                            <div key={r.id} className={`bg-white rounded-xl border p-4 ${r.status === 'disputed' ? 'border-orange-300' : ''}`}>
                                <div className="flex items-start justify-between gap-4 flex-wrap">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-gray-900">{r.product.name}</p>
                                        <p className="text-xs text-gray-500">
                                            {r.amount} tokens held · listed at {r.product.price} kr · updated {new Date(r.updatedAt).toLocaleString()}
                                        </p>
                                        <p className="text-xs text-gray-600 mt-1">
                                            Buyer: {r.buyer.name} ({r.buyer.email}) → Owner: {r.owner.name} ({r.owner.email})
                                        </p>
                                        {r.trackingInfo && <p className="text-xs text-gray-500 mt-1">Tracking / note: {r.trackingInfo}</p>}
                                    </div>
                                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${badge[r.status] || 'bg-gray-100 text-gray-600'}`}>{r.status}</span>
                                </div>
                                {r.disputeReason && (
                                    <p className="mt-3 text-sm text-orange-800 bg-orange-50 rounded-lg p-3">
                                        <AlertTriangle className="w-4 h-4 inline mr-1" /> {r.disputeReason}
                                    </p>
                                )}
                                {resolvable && (
                                    <div className="mt-3 flex gap-2 flex-wrap">
                                        <button disabled={busy === r.id} onClick={() => resolve(r.id, 'admin_release')} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 disabled:opacity-60">
                                            <Check className="w-4 h-4" /> Release tokens to owner
                                        </button>
                                        <button disabled={busy === r.id} onClick={() => resolve(r.id, 'admin_refund')} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-gray-800 text-white text-xs font-bold hover:bg-gray-900 disabled:opacity-60">
                                            <Undo2 className="w-4 h-4" /> Refund tokens &amp; cancel
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
