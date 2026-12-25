'use client';

import { useEffect, useState } from 'react';
import { Download, GraduationCap, Loader2, RefreshCw } from 'lucide-react';

type Stats = any;

function Kpi({ label, value, target, suffix = '' }: { label: string; value: number | null; target?: number; suffix?: string }) {
    const pct = target && value != null ? Math.min(100, Math.round((value / target) * 100)) : null;
    return (
        <div className="bg-white rounded-xl border p-5">
            <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
            <p className="text-3xl font-bold text-gray-900 mt-1">
                {value == null ? '—' : value.toLocaleString()}{value != null ? suffix : ''}
                {target != null && <span className="text-base font-medium text-gray-400"> / {target.toLocaleString()}{suffix}</span>}
            </p>
            {pct != null && (
                <div className="mt-3">
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div className={`h-full ${pct >= 100 ? 'bg-green-500' : 'bg-[#2D5F3F]'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{pct}% of target</p>
                </div>
            )}
        </div>
    );
}

export default function AdminPilotPage() {
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/pilot-stats', { credentials: 'include' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed');
            setStats(data);
        } catch (e: any) {
            setError(e.message || 'Could not load pilot stats');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                    <GraduationCap className="w-8 h-8 text-[#2D5F3F]" />
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">MDU Student Circular Pilot</h1>
                        <p className="text-sm text-gray-500">
                            90-day pilot KPIs{stats?.pilotStart ? ` · first enrolment ${new Date(stats.pilotStart).toLocaleDateString()}` : ''}
                        </p>
                    </div>
                </div>
                <div className="flex gap-2">
                    <button onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border bg-white text-sm font-medium hover:bg-gray-50">
                        <RefreshCw className="w-4 h-4" /> Refresh
                    </button>
                    <a href="/api/admin/pilot-stats?format=csv" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2D5F3F] text-white text-sm font-medium hover:bg-[#1a3a28]">
                        <Download className="w-4 h-4" /> Export CSV for MDU report
                    </a>
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#2D5F3F]" /></div>
            ) : error ? (
                <div className="bg-red-50 text-red-700 rounded-xl p-4">{error}</div>
            ) : stats && (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <Kpi label="Registered students" value={stats.registered.total} target={stats.targets.registered} />
                        <Kpi label="Products listed" value={stats.products.total} target={stats.targets.products} />
                        <Kpi label="Successful exchanges" value={stats.exchanges.total} target={stats.targets.exchanges} />
                        <Kpi label="Satisfaction" value={stats.satisfaction.pct} target={stats.targets.satisfactionPct} suffix="%" />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <div className="bg-white rounded-xl border p-5 space-y-2">
                            <h2 className="font-semibold text-gray-900">Participation</h2>
                            <p className="text-sm text-gray-600">Enrolled via pilot: <b>{stats.registered.enrolled}</b></p>
                            <p className="text-sm text-gray-600">MDU email, not yet enrolled: <b>{stats.registered.academicNotEnrolled}</b></p>
                            {Object.entries(stats.registered.sources).map(([k, v]) => (
                                <p key={k} className="text-xs text-gray-500">Source {k}: {String(v)}</p>
                            ))}
                            <p className="text-sm text-gray-600">Active participants: <b>{stats.engagement.activeUsers}</b></p>
                            <p className="text-sm text-gray-600">Repeat participants: <b>{stats.engagement.repeatUsers}</b> ({stats.engagement.repeatPct}%)</p>
                        </div>
                        <div className="bg-white rounded-xl border p-5 space-y-2">
                            <h2 className="font-semibold text-gray-900">Exchanges &amp; EcoTokens</h2>
                            <p className="text-sm text-gray-600">Completed EcoToken swaps: <b>{stats.exchanges.completedSwaps}</b></p>
                            <p className="text-sm text-gray-600">Second-hand purchases: <b>{stats.exchanges.purchasedItems}</b></p>
                            <p className="text-sm text-gray-600">Open swaps: <b>{stats.exchanges.openSwaps}</b> · disputed: <b>{stats.exchanges.disputedSwaps}</b></p>
                            <p className="text-sm text-gray-600">Welcome tokens minted: <b>{stats.tokens.welcomeTokensMinted.toLocaleString()}</b></p>
                            <p className="text-sm text-gray-600">Tokens exchanged in swaps: <b>{stats.tokens.tokensExchanged.toLocaleString()}</b></p>
                        </div>
                        <div className="bg-white rounded-xl border p-5 space-y-2">
                            <h2 className="font-semibold text-gray-900">Impact</h2>
                            <p className="text-sm text-gray-600">Estimated student savings: <b>{stats.impact.savingsSek.toLocaleString()} kr</b></p>
                            <p className="text-sm text-gray-600">Waste diverted: <b>{stats.impact.wasteDivertedKg} kg</b></p>
                            <p className="text-sm text-gray-600">CO₂ avoided: <b>{stats.impact.co2AvoidedKg} kg CO₂e</b></p>
                            <p className="text-xs text-gray-400">{stats.impact.method}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white rounded-xl border p-5">
                            <h2 className="font-semibold text-gray-900 mb-3">Listings by category</h2>
                            {Object.keys(stats.products.byCategory).length === 0 ? (
                                <p className="text-sm text-gray-500">No listings yet.</p>
                            ) : (
                                <ul className="space-y-1">
                                    {Object.entries(stats.products.byCategory).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]) => (
                                        <li key={k} className="flex justify-between text-sm"><span>{k}</span><b>{String(v)}</b></li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div className="bg-white rounded-xl border p-5">
                            <h2 className="font-semibold text-gray-900 mb-3">Recent feedback comments</h2>
                            {stats.satisfaction.recentComments.length === 0 ? (
                                <p className="text-sm text-gray-500">No comments yet ({stats.satisfaction.responses} ratings).</p>
                            ) : (
                                <ul className="space-y-2">
                                    {stats.satisfaction.recentComments.map((c: any, i: number) => (
                                        <li key={i} className="text-sm"><span>{c.satisfied ? '👍' : '👎'}</span> {c.comment}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
