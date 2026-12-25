import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { formatPrice } from '@/lib/pricing';
import { Banknote, CheckCircle2, Clock, AlertCircle, Store } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SellerPayoutsPage() {
    const { userId } = await auth();
    if (!userId) redirect('/sign-in');

    const shop = await prisma.shop.findUnique({
        where: { ownerId: userId },
        include: {
            payouts: { orderBy: { createdAt: 'desc' } },
            products: {
                include: {
                    orderItems: {
                        where: { price: { gt: 0 }, order: { status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] } } },
                        include: { order: { select: { status: true, createdAt: true } } },
                    },
                },
            },
        },
    });

    if (!shop) redirect('/become-seller');

    let grossSales = 0;
    let settledSales = 0;
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    for (const p of shop.products) {
        for (const oi of p.orderItems) {
            const line = Number(oi.price) * oi.quantity;
            grossSales += line;
            if (oi.order.status === 'DELIVERED' || (oi.order.status === 'SHIPPED' && oi.order.createdAt <= sevenDaysAgo)) {
                settledSales += line;
            }
        }
    }

    const totalPaid = shop.payouts
        .filter((p) => p.status === 'PAID')
        .reduce((acc, p) => acc + Number(p.amount), 0);
    const totalPending = shop.payouts
        .filter((p) => p.status === 'PENDING' || p.status === 'PROCESSING')
        .reduce((acc, p) => acc + Number(p.amount), 0);
    const awaitingSettlement = Math.max(0, grossSales - totalPaid - totalPending);
    const hasBankDetails = Boolean(shop.bankName && (shop.accountNumber || shop.swiftIban));

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Earnings &amp; Payouts</h1>
                    <p className="text-sm text-gray-500">You keep 100% of your listed item price. Earnings settle upon confirmed delivery.</p>
                </div>
                <Link
                    href="/dashboard/seller/settings"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2D5F3F] text-white text-sm font-semibold hover:bg-[#1a3a28]"
                >
                    <Store className="w-4 h-4" />
                    {hasBankDetails ? 'Update Bank Account' : 'Add Bank Account'}
                </Link>
            </div>

            {!hasBankDetails && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-800 text-sm">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <div>
                        <p className="font-semibold">Bank account required for withdrawals</p>
                        <p className="text-xs mt-0.5">Add your Swedish clearing &amp; account number or IBAN under My Store Settings so payouts can be transferred.</p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
                    <span className="text-xs text-gray-500 font-medium">Total Gross Sales</span>
                    <p className="text-2xl font-bold text-gray-900 mt-1">{formatPrice(grossSales)}</p>
                    <p className="text-xs text-gray-400 mt-1">Settled: {formatPrice(settledSales)}</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
                    <span className="text-xs text-gray-500 font-medium">Scheduled / In Transit</span>
                    <p className="text-2xl font-bold text-amber-600 mt-1">{formatPrice(totalPending + awaitingSettlement)}</p>
                    <p className="text-xs text-gray-400 mt-1">Queued payout: {formatPrice(totalPending)}</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
                    <span className="text-xs text-gray-500 font-medium">Paid Out to Bank</span>
                    <p className="text-2xl font-bold text-[#2D5F3F] mt-1">{formatPrice(totalPaid)}</p>
                    <p className="text-xs text-gray-400 mt-1">{shop.bankName ? `${shop.bankName}` : 'No bank configured'}</p>
                </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 font-semibold text-gray-900 flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-[#2D5F3F]" />
                    Payout History
                </div>
                {shop.payouts.length === 0 ? (
                    <div className="p-10 text-center text-sm text-gray-500">
                        No payouts yet. CircuCity pays sellers by hand after a buyer confirms delivery, and each payment will appear here.
                    </div>
                ) : (
                    <div className="divide-y divide-gray-100">
                        {shop.payouts.map((p) => (
                            <div key={p.id} className="p-4 flex items-center justify-between text-sm">
                                <div className="flex items-center gap-3">
                                    {p.status === 'PAID' ? (
                                        <CheckCircle2 className="w-5 h-5 text-green-600" />
                                    ) : (
                                        <Clock className="w-5 h-5 text-amber-500" />
                                    )}
                                    <div>
                                        <p className="font-semibold text-gray-900">{formatPrice(Number(p.amount))}</p>
                                        <p className="text-xs text-gray-400">
                                            Created {new Date(p.createdAt).toLocaleDateString()}
                                            {p.processedAt ? ` · Paid ${new Date(p.processedAt).toLocaleDateString()}` : ''}
                                        </p>
                                    </div>
                                </div>
                                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                    p.status === 'PAID' ? 'bg-green-100 text-green-700' :
                                    p.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                                    'bg-amber-100 text-amber-700'
                                }`}>
                                    {p.status}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
