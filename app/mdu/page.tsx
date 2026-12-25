import Link from 'next/link';
import type { Metadata } from 'next';
import { auth } from '@clerk/nextjs/server';
import { BookOpen, Sofa, UtensilsCrossed, Shirt, Gift, RefreshCw, Leaf, MapPin, Mail, ArrowRight } from 'lucide-react';
import { MduJoinButton } from './MduJoinButton';

export const metadata: Metadata = {
    title: 'MDU Student Circular Marketplace | CircuCity',
    description: 'Swap textbooks, furniture, kitchen gear and clothes with other MDU students using EcoTokens. Join the 90-day pilot and get 200 Welcome EcoTokens.',
};

const steps = [
    { icon: Gift, title: 'Join & get 200 EcoTokens', desc: 'Sign up with your phone. Starter tokens let you make your first swap straight away.' },
    { icon: BookOpen, title: 'List what you no longer need', desc: 'Snap a photo of a textbook, lamp, chair or jacket. It takes about a minute.' },
    { icon: RefreshCw, title: 'Offer EcoTokens on items', desc: 'Tokens are held safely until you confirm you have the item.' },
    { icon: MapPin, title: 'Meet on campus', desc: 'When an offer is accepted you both see each other\u2019s email to agree a handover spot.' },
];

const categories = [
    { name: 'Books & Textbooks', icon: BookOpen, q: 'Books%20%26%20Textbooks' },
    { name: 'Furniture', icon: Sofa, q: 'Furniture' },
    { name: 'Household & Kitchen', icon: UtensilsCrossed, q: 'Household%20%26%20Kitchen' },
    { name: 'Clothing', icon: Shirt, q: 'Sustainable%20Fashion' },
];

export default async function MduPilotPage() {
    const { userId } = await auth();

    return (
        <div className="min-h-screen bg-[#F5F0E6]">
            <section className="bg-gradient-to-br from-[#2D5F3F] to-[#1a3a28] text-white px-4 pt-12 pb-14">
                <div className="max-w-3xl mx-auto text-center">
                    <span className="inline-block px-3 py-1 bg-[#F4D35E] text-[#2D5F3F] text-xs font-bold rounded-full mb-5">
                        Mälardalen University · 90-day pilot
                    </span>
                    <h1 className="text-3xl sm:text-5xl font-bold leading-tight mb-4">
                        Swap, don&apos;t buy new.<br />
                        <span className="text-[#F4D35E]">The MDU student marketplace.</span>
                    </h1>
                    <p className="text-green-100 text-base sm:text-lg mb-8">
                        Exchange textbooks, furniture, kitchen gear and clothes with other students in Västerås and Eskilstuna using EcoTokens instead of money.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <MduJoinButton signedIn={Boolean(userId)} />
                        <Link href={userId ? '/dashboard/seller/swap' : '/swap'} className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 border border-white/20 font-bold hover:bg-white/20">
                            Browse campus swaps <ArrowRight className="w-4 h-4" />
                        </Link>
                    </div>
                    <p className="text-xs text-green-200 mt-4">Free to join. Use your @student.mdu.se email if you can.</p>
                </div>
            </section>

            <section className="px-4 py-12">
                <div className="max-w-5xl mx-auto">
                    <h2 className="text-2xl font-bold text-center text-neutral-900 mb-8">How it works</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {steps.map((s, i) => (
                            <div key={s.title} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                                <div className="flex items-center gap-3 mb-3">
                                    <span className="w-8 h-8 rounded-full bg-[#2D5F3F] text-white text-sm font-bold flex items-center justify-center">{i + 1}</span>
                                    <s.icon className="w-6 h-6 text-[#2D5F3F]" />
                                </div>
                                <h3 className="font-bold text-neutral-900 mb-1">{s.title}</h3>
                                <p className="text-sm text-gray-600">{s.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="px-4 pb-12">
                <div className="max-w-5xl mx-auto">
                    <h2 className="text-2xl font-bold text-center text-neutral-900 mb-6">What students swap</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {categories.map((c) => (
                            <Link key={c.name} href={`/products?category=${c.q}`} className="bg-white rounded-2xl p-5 border border-gray-100 text-center hover:shadow-md">
                                <c.icon className="w-8 h-8 text-[#2D5F3F] mx-auto mb-2" />
                                <span className="font-semibold text-sm text-neutral-900">{c.name}</span>
                            </Link>
                        ))}
                    </div>
                    <div className="mt-6 text-center">
                        <Link href={userId ? '/dashboard/seller/products/new' : '/sign-up?redirect_url=/dashboard/seller/products/new'} className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#2D5F3F] text-white font-bold hover:bg-[#1a3a28]">
                            List an item
                        </Link>
                    </div>
                </div>
            </section>

            <section className="px-4 pb-14">
                <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-gray-100 p-6 space-y-3">
                    <h2 className="text-xl font-bold text-neutral-900 flex items-center gap-2"><Leaf className="w-5 h-5 text-[#2D5F3F]" /> Good to know</h2>
                    <ul className="text-sm text-gray-700 space-y-2 list-disc pl-5">
                        <li>EcoTokens have no cash value. They are used to exchange items within CircuCity and for small discounts.</li>
                        <li>Your email is only shared with your swap partner after an offer is accepted, so you can arrange the handover.</li>
                        <li>Meet in a public place on campus. If something goes wrong, use &ldquo;Report Issue&rdquo; on the swap and our team will step in. Tokens stay held until it is resolved.</li>
                        <li>After each swap you can rate the exchange with one tap. It helps us report the pilot results to MDU.</li>
                    </ul>
                    <p className="text-sm text-gray-600 flex items-center gap-2 pt-2">
                        <Mail className="w-4 h-4" /> Questions? <a href="mailto:support@circucity.com" className="text-[#2D5F3F] underline">support@circucity.com</a>
                    </p>
                </div>
            </section>
        </div>
    );
}
