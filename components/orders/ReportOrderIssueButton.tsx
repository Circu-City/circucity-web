'use client';

import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

export function ReportOrderIssueButton({ orderId, status }: { orderId: string; status: string }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('Item damaged or not as described');
    const [details, setDetails] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const router = useRouter();

    if (['CANCELLED', 'REFUNDED'].includes(status)) return null;

    const handleSubmit = async () => {
        if (!details.trim()) {
            toast.error('Please describe the issue and any defects');
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch('/api/tickets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId,
                    subject: reason,
                    message: details,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                toast.success('Issue reported to Buyer Protection support. We will respond within 48 hours.');
                setOpen(false);
                setDetails('');
                router.refresh();
            } else {
                toast.error(data.error || 'Could not submit report');
            }
        } catch {
            toast.error('Network error while submitting report');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors"
            >
                <AlertTriangle className="w-3.5 h-3.5" />
                Report a Problem
            </button>

            {open && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="font-bold text-gray-900 text-lg">Buyer Protection — Report Issue</h3>
                            <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <p className="text-xs text-gray-500">
                            Report non-delivery, shipping damage, or major condition mismatches within 2 days of delivery.
                        </p>
                        <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Issue Type</label>
                            <select
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                            >
                                <option>Item damaged or not as described</option>
                                <option>Package did not arrive / lost in transit</option>
                                <option>Wrong or incomplete item received</option>
                                <option>Counterfeit / authenticity concern</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Details &amp; Evidence *</label>
                            <textarea
                                rows={4}
                                value={details}
                                onChange={(e) => setDetails(e.target.value)}
                                placeholder="Describe what happened, tracking status, or visible defects..."
                                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                            />
                        </div>
                        <div className="flex gap-2 justify-end pt-2">
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={handleSubmit}
                                className="px-4 py-2 rounded-lg bg-[#2D5F3F] text-white text-sm font-bold hover:bg-[#1a3a28] disabled:opacity-50"
                            >
                                {submitting ? 'Submitting...' : 'Submit Claim'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
