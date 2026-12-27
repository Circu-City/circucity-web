'use client';

import { useEffect } from 'react';

// Shows where people leave the sign-up page. Sends only the name of the step, never what is typed.
export function SignUpTracker({ referral }: { referral?: string }) {
    useEffect(() => {
        if (referral) {
            try { sessionStorage.setItem('circucity_referral', referral); } catch {}
        }
    }, [referral]);

    useEffect(() => {
        const start = Date.now();
        const sent = new Set<string>();
        const send = (step: string) => {
            if (sent.has(step)) return;
            sent.add(step);
            const s = Math.round((Date.now() - start) / 1000);
            navigator.sendBeacon?.(`/api/analytics/track?step=${step}&s=${s}`, JSON.stringify({ page: `/sign-up#${step}` }));
        };
        const check = () => {
            const email = document.querySelector<HTMLElement>('.cl-signUp-root input[name="emailAddress"]');
            if (email?.offsetParent) send('form-shown');
            if (document.querySelector('.cl-otpCodeField, .cl-signUp-emailAddressCode')) send('code-asked');
        };
        const observer = new MutationObserver(check);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        check();
        // Seller page: which parts were scrolled to, and which button was pressed.
        const seen = new IntersectionObserver((entries) => {
            for (const e of entries) if (e.isIntersecting) send(`saw-${(e.target as HTMLElement).dataset.seen}`);
        });
        document.querySelectorAll('[data-seen]').forEach((el) => seen.observe(el));
        const onFocus = (e: FocusEvent) => {
            const name = (e.target as HTMLInputElement | null)?.name;
            if (name === 'emailAddress' || name === 'password') send(`${name}-touched`);
        };
        const onClick = (e: MouseEvent) => {
            const el = e.target as Element | null;
            const shop = el?.closest?.<HTMLElement>('[data-open-shop]');
            if (shop) send(`open-shop-${shop.dataset.openShop}`);
            if (el?.closest?.('.cl-formButtonPrimary')) send('continue-pressed');
            if (el?.closest?.('.cl-socialButtonsBlockButton')) send('google-pressed');
        };
        const onHide = () => { if (document.visibilityState === 'hidden') send('left'); };
        document.addEventListener('focusin', onFocus);
        document.addEventListener('click', onClick, true);
        document.addEventListener('visibilitychange', onHide);
        return () => {
            observer.disconnect();
            seen.disconnect();
            document.removeEventListener('focusin', onFocus);
            document.removeEventListener('click', onClick, true);
            document.removeEventListener('visibilitychange', onHide);
        };
    }, []);

    return null;
}
