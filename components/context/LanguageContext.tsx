"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';

type Language = string;

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

// Other languages come from public/i18n, which swaps these words on the page.
const labels: Record<string, string> = {
    free_shipping: 'Buy, sell and swap pre-loved items',
    swap_market: 'Swap Market',
    eco_tokens: 'Eco Tokens',
    track_impact: 'Track Impact',
    become_seller: 'Become a Seller',
    leaderboard: 'Leaderboard',
    mdu_pilot: 'MDU Pilot',
    home: 'Home',
    sign_in: 'Sign In',
    orders: 'Orders',
    cart: 'Cart',
};

export function LanguageProvider({ children }: { children: ReactNode }) {
    const [language, setLanguageState] = useState<Language>('en');

    useEffect(() => {
        const sync = () => setLanguageState(window.siteI18n?.get() ?? 'en');
        sync();
        window.addEventListener('cc-lang', sync);
        return () => window.removeEventListener('cc-lang', sync);
    }, []);

    const setLanguage = (lang: Language) => window.siteI18n?.set(lang);

    const t = (key: string) => labels[key] || key;

    return (
        <LanguageContext.Provider value={{ language, setLanguage, t }}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error('useLanguage must be used within a LanguageProvider');
    }
    return context;
}
