'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

export type IntroItem = { id: string; name: string; price: string; image: string };

const STEPS = [
    { title: 'Take a photo and set your price', text: 'A few pictures and a short description is all it takes.' },
    { title: 'Ship it or meet up', text: 'The buyer pays on CircuCity. You send the parcel with a shipping label, or meet locally.' },
    { title: 'Get paid', text: 'The money is held safely until the buyer confirms delivery. Then we pay it to your Swedish bank account.' },
];

const QUESTIONS = [
    { q: 'What does it cost?', a: 'Nothing. It is free to open a shop, list your things and sell them.' },
    { q: 'Do I need a company?', a: 'No. You can sell as a private person or as a business.' },
    { q: 'What can I sell?', a: 'Clothes, shoes, books, furniture, electronics and other things for the home.' },
];

/** What a new seller sees first. The sign-up form is already loading behind it, so it opens at once. */
export function SellerIntro({ items, startOpen, children }: { items: IntroItem[]; startOpen: boolean; children: ReactNode }) {
    const [open, setOpen] = useState(startOpen);
    const [showBar, setShowBar] = useState(false);
    const heroButton = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const button = heroButton.current;
        if (open || !button) return;
        const observer = new IntersectionObserver(([entry]) => setShowBar(!entry.isIntersecting && entry.boundingClientRect.top < 0));
        observer.observe(button);
        return () => observer.disconnect();
    }, [open]);

    // The phone's Back button returns to this page instead of leaving the site.
    useEffect(() => {
        if (startOpen) return;
        const onBack = () => setOpen(false);
        window.addEventListener('popstate', onBack);
        return () => window.removeEventListener('popstate', onBack);
    }, [startOpen]);

    const openForm = () => {
        window.history.pushState(null, '', window.location.href);
        setOpen(true);
        window.scrollTo(0, 0);
    };

    const cta = 'w-full rounded-full bg-[#F4D35E] px-6 py-4 text-lg font-bold text-[#1f4a30] shadow-lg transition active:scale-[0.98] hover:bg-[#f7dc7a] focus-visible:outline focus-visible:outline-4 focus-visible:outline-white';

    return (
        <>
            <div data-signup-form="" hidden={!open} className="min-h-[80vh] bg-[#F5F0E6] px-4 pt-6 pb-16 md:pt-16">
                <div className="mx-auto w-full max-w-md">
                    <div className="mb-5 text-center">
                        <h1 className="text-3xl font-bold text-[#2D5F3F]">Open your free shop</h1>
                        <p className="mt-2 text-gray-600">First your account. Then you name your shop and add your first item.</p>
                    </div>
                    {children}
                </div>
            </div>

            {!open && (
                <div className="bg-[#F5F0E6] text-[#1f3d2b]">
                    <section className="relative isolate flex min-h-[460px] items-end overflow-hidden bg-[#1b2a20] md:min-h-[560px]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/seller-page/hero.webp" alt="" fetchPriority="high" className="absolute inset-0 -z-10 h-full w-full object-cover object-[35%_50%]" />
                        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0d1a12] via-[#0d1a12]/70 to-transparent" />
                        <div className="mx-auto w-full max-w-2xl px-5 pb-7 pt-32 text-white md:pb-14 md:text-center">
                            <h1 className="text-balance text-[1.9rem] font-bold leading-[1.15] md:text-5xl">Got a jacket you haven&apos;t worn in two years?</h1>
                            <p className="mt-1 font-serif text-[1.7rem] italic leading-tight text-[#F4D35E] md:text-5xl">Give it a second life.</p>
                            <p className="mt-3 text-[1.05rem] leading-snug text-white/95 md:text-xl">Sell it on CircuCity and keep 100% of your price.</p>
                            <button ref={heroButton} type="button" data-open-shop="hero" onClick={openForm} className={`${cta} mt-5 md:mx-auto md:block md:max-w-sm`}>Open my shop for free</button>
                        </div>
                    </section>

                    <div className="mx-auto max-w-2xl space-y-14 px-5 py-12">
                        <section>
                            <h2 className="text-balance text-2xl font-bold text-[#2D5F3F]">You set the price. You get all of it.</h2>
                            <dl className="mt-5 text-lg">
                                <div className="flex justify-between py-3"><dt>You sell a jacket for</dt><dd className="font-semibold tabular-nums">450 kr</dd></div>
                                <div className="flex justify-between border-t border-[#2D5F3F]/20 py-3"><dt>Our fee to you</dt><dd className="font-semibold tabular-nums">0 kr</dd></div>
                                <div className="flex items-baseline justify-between border-t-2 border-[#2D5F3F] py-3 font-bold text-[#2D5F3F]"><dt>You get</dt><dd className="text-3xl tabular-nums">450 kr</dd></div>
                            </dl>
                            <p className="mt-2 text-sm leading-relaxed text-gray-600">The buyer pays the shipping and a buyer protection fee of 6% + 8 kr.</p>
                        </section>

                        <section data-seen="how-it-works">
                            <h2 className="text-2xl font-bold text-[#2D5F3F]">How it works</h2>
                            <ol className="mt-5 space-y-6">
                                {STEPS.map((step, i) => (
                                    <li key={step.title} className="flex gap-4">
                                        <span aria-hidden="true" className="w-8 shrink-0 font-serif text-4xl italic leading-none text-[#c98a1b]">{i + 1}</span>
                                        <div>
                                            <h3 className="text-lg font-bold">{step.title}</h3>
                                            <p className="mt-1 leading-relaxed text-gray-700">{step.text}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </section>

                        {items.length >= 3 && (
                            <section data-seen="items">
                                <h2 className="text-2xl font-bold text-[#2D5F3F]">For sale on CircuCity right now</h2>
                                <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
                                    {items.map((item) => (
                                        <li key={item.id}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={item.image} alt="" loading="lazy" width={360} height={450} className="aspect-[4/5] w-full rounded-xl object-cover" />
                                            <p className="mt-2 line-clamp-1 first-letter:uppercase">{item.name}</p>
                                            <p className="font-bold">{item.price}</p>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        <section>
                            <h2 className="text-2xl font-bold text-[#2D5F3F]">Good to know</h2>
                            <dl className="mt-5 space-y-5">
                                {QUESTIONS.map((item) => (
                                    <div key={item.q}>
                                        <dt className="font-bold">{item.q}</dt>
                                        <dd className="mt-1 leading-relaxed text-gray-700">{item.a}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>

                        <section className="pb-10 text-center">
                            <p className="text-balance font-serif text-2xl italic text-[#2D5F3F]">One less thing in the drawer. One more thing kept in use.</p>
                            <button type="button" data-open-shop="bottom" onClick={openForm} className={`${cta} mt-6 max-w-sm`}>Open my shop for free</button>
                        </section>
                    </div>

                    {showBar && (
                        <div className="fixed inset-x-0 bottom-0 z-40 bg-[#F5F0E6]/95 px-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.12)] md:hidden" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}>
                            <button type="button" data-open-shop="bar" onClick={openForm} className={`${cta} py-3.5 shadow-none`}>Open my shop for free</button>
                        </div>
                    )}
                </div>
            )}
        </>
    );
}
