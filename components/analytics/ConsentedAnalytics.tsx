'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import { Analytics } from './Analytics';

// Nothing here loads until the visitor accepts the cookie banner (GDPR / Swedish LEK).
export function ConsentedAnalytics() {
    const [accepted, setAccepted] = useState(false);

    useEffect(() => {
        const read = () => setAccepted(localStorage.getItem('cookie-consent') === 'accepted');
        read();
        window.addEventListener('cookie-consent-changed', read);
        return () => window.removeEventListener('cookie-consent-changed', read);
    }, []);

    if (!accepted) return null;

    return (
        <>
            <Script id="google-analytics-gtag" strategy="afterInteractive" src="https://www.googletagmanager.com/gtag/js?id=G-XTCLRJT5MH" />
            <Script id="google-analytics-init" strategy="afterInteractive">
                {`
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', 'G-XTCLRJT5MH', { send_page_view: true });
                  dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
                `}
            </Script>
            <Script id="google-tag-manager" strategy="afterInteractive" src="https://www.googletagmanager.com/gtm.js?id=GTM-N8GGRXDR" />
            <Analytics />
        </>
    );
}
