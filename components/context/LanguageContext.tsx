"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';

type Language = 'EN' | 'SE';

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const translations: Record<Language, Record<string, string>> = {
    EN: {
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
    },
    SE: {
        free_shipping: 'Köp, sälj och byt begagnade saker',
        swap_market: 'Bytesmarknad',
        eco_tokens: 'EcoTokens',
        track_impact: 'Spåra påverkan',
        become_seller: 'Bli säljare',
        leaderboard: 'Topplista',
        mdu_pilot: 'MDU-pilot',
        home: 'Hem',
        sign_in: 'Logga in',
        orders: 'Ordrar',
        cart: 'Varukorg',
    },
};

export function LanguageProvider({ children }: { children: ReactNode }) {
    const [language, setLanguageState] = useState<Language>('EN');

    useEffect(() => {
        try {
            const saved = localStorage.getItem('cc_lang');
            if (saved === 'SE' || saved === 'EN') setLanguageState(saved);
        } catch {}
    }, []);

    const setLanguage = (lang: Language) => {
        setLanguageState(lang);
        try { localStorage.setItem('cc_lang', lang); } catch {}
    };

    const t = (key: string) => translations[language][key] || key;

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
