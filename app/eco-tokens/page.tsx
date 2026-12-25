import Link from 'next/link';
import { Sparkles, ArrowRight, ShoppingBag, Gift, Leaf, Trophy } from 'lucide-react';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Eco Tokens - Earn Rewards | CircuCity',
    description: 'Earn Eco Tokens for sustainable choices and use them to swap items.',
};

export default function EcoTokensPage() {
    return (
        <div className="min-h-screen bg-[#F5F0E6]">
            <section className="bg-gradient-to-br from-[#2D5F3F] via-[#2D5F3F] to-[#2d5a45] text-white py-20 px-4 text-center">
                <div className="max-w-4xl mx-auto">
                    <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full text-sm mb-6">
                        <Sparkles className="w-4 h-4 text-[#F4D35E]" />
                        <span className="text-[#F4D35E] font-medium">Rewards Program</span>
                    </div>
                    <h1 className="text-4xl md:text-6xl font-bold mb-6">
                        Earn <span className="text-[#F4D35E]">Eco Tokens</span>
                    </h1>
                    <p className="text-lg text-gray-300 max-w-2xl mx-auto mb-10">
                        Every sustainable choice earns you Eco Tokens. Use them to get items in the Swap Market.
                    </p>
                    <div className="flex flex-wrap justify-center gap-4">
                        <Link href="/redeem-tokens" className="px-8 py-4 bg-[#F4D35E] text-[#2D5F3F] rounded-full font-bold flex items-center gap-2 hover:bg-white transition-all shadow-lg">
                            My Wallet &amp; Redeem <ArrowRight className="w-5 h-5" />
                        </Link>
                        <Link href="/mdu" className="px-8 py-4 bg-white/15 backdrop-blur-sm text-white rounded-full font-bold flex items-center gap-2 hover:bg-white/25 transition-all border border-[#F4D35E]/40">
                            MDU Student Pilot (+200 Tokens) <Sparkles className="w-5 h-5 text-[#F4D35E]" />
                        </Link>
                        <Link href="/leaderboard" className="px-8 py-4 bg-white/10 backdrop-blur-sm text-white rounded-full font-bold flex items-center gap-2 hover:bg-white/20 transition-all border border-white/20">
                            View Leaderboard <Trophy className="w-5 h-5" />
                        </Link>
                    </div>
                </div>
            </section>

            <section className="py-20">
                <div className="max-w-7xl mx-auto px-4">
                    <div className="text-center mb-16">
                        <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-4">How It Works</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        {[
                            { icon: ShoppingBag, title: 'Shop Sustainably', desc: 'Every purchase of eco-friendly products earns you Eco Tokens based on the CO₂ saved.', color: 'bg-[#E7F0E9]', textColor: 'text-[#2D5F3F]' },
                            { icon: Sparkles, title: 'Collect & Grow', desc: 'Tokens accumulate in your account. The more you shop sustainably, the more you earn.', color: 'bg-[#FDF8E4]', textColor: 'text-[#D4A373]' },
                            { icon: Gift, title: 'Swap With Them', desc: 'Offer your tokens for items other members have listed.', color: 'bg-[#E8F8F5]', textColor: 'text-[#1ABC9C]' },
                        ].map((item, i) => (
                            <div key={i} className="bg-white rounded-[2rem] p-8 shadow-sm border border-gray-100 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 text-center">
                                <div className={`w-16 h-16 ${item.color} rounded-2xl flex items-center justify-center mx-auto mb-6`}>
                                    <item.icon className={`w-7 h-7 ${item.textColor}`} />
                                </div>
                                <h3 className="font-bold text-xl text-neutral-900 mb-3">{item.title}</h3>
                                <p className="text-gray-500 leading-relaxed">{item.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="py-20 bg-white">
                <div className="max-w-4xl mx-auto px-4 text-center">
                    <div className="bg-gradient-to-r from-[#2D5F3F] to-[#2d5a45] rounded-[2rem] p-12 text-white">
                        <Leaf className="w-12 h-12 text-[#F4D35E] mx-auto mb-6" />
                        <h2 className="text-3xl font-bold mb-4">Your Impact Matters</h2>
                        <p className="text-gray-300 text-lg mb-8 max-w-xl mx-auto">
                            Every token represents real CO₂ saved. Join our community of eco-conscious shoppers making a difference.
                        </p>
                        <Link href="/products" className="inline-flex items-center gap-2 px-8 py-4 bg-[#F4D35E] text-[#2D5F3F] rounded-full font-bold hover:bg-white transition-all shadow-lg">
                            Browse Products <ArrowRight className="w-5 h-5" />
                        </Link>
                    </div>
                </div>
            
            <section className="py-20 bg-[#F5F0E6]">
                <div className="max-w-4xl mx-auto px-4">
                    <h2 className="text-3xl font-bold text-neutral-900 mb-6">Understanding Eco Tokens</h2>
                    <p className="text-neutral-700 leading-relaxed mb-4">
                        Eco Tokens are CircuCity&apos;s way of rewarding sustainable choices.
                    </p>
                    <h3 className="text-xl font-bold text-neutral-900 mb-3">How you earn them</h3>
                    <p className="text-neutral-700 leading-relaxed mb-4">
                        You earn tokens from purchases, from daily visits, from sharing, from reviewing items you have received, and when someone takes your item in a swap.
                    </p>
                    <h3 className="text-xl font-bold text-neutral-900 mb-3">How you use them</h3>
                    <p className="text-neutral-700 leading-relaxed mb-4">
                        Offer tokens for items in the Swap Market. They are held while the owner decides and are returned if the offer is declined or cancelled.
                    </p>
                    <p className="text-neutral-700 leading-relaxed mb-4">
                        You can also redeem accumulated Eco Tokens in your wallet for single-use discount promo codes valid at checkout, or claim +200 starter tokens when joining the MDU Student Circular Pilot.
                    </p>
                </div>
            </section>
</section>
        </div>
    );
}
