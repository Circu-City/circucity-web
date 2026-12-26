import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isProtectedRoute = createRouteMatcher([
    '/dashboard(.*)',
    '/become-seller(.*)',
]);

const securityHeaders = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-XSS-Protection": "1; mode=block",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://*.circucity.com https://*.circucity.ai https://cdn.jsdelivr.net https://js.stripe.com https://accounts.google.com https://*.clerk.com https://clerk.circucity.com https://challenges.cloudflare.com https://www.googletagmanager.com https://www.google-analytics.com https://ssl.google-analytics.com; worker-src 'self' blob:; connect-src 'self' https://*.circucity.com https://*.circucity.ai https://api.github.com wss://*.circucity.com https://api.cognitive.microsofttranslator.com https://edge.microsoft.com https://api.translate.zvo.cn https://challenges.cloudflare.com https://www.google-analytics.com https://stats.g.doubleclick.net https://region1.google-analytics.com; img-src 'self' data: blob: https://*.circucity.com https://*.circucity.ai https://img.clerk.com https://cdn.jsdelivr.net https://images.unsplash.com https://utfs.io; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' https://fonts.gstatic.com; frame-src 'self' https://js.stripe.com https://accounts.google.com https://*.clerk.com https://challenges.cloudflare.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
};

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string, path: string, limit = 30): boolean {
    const now = Date.now();
    if (rateLimitMap.size > 5000) {
        for (const [k, v] of rateLimitMap.entries()) {
            if (now > v.resetAt) rateLimitMap.delete(k);
        }
    }
    const key = `${ip}:${path}`;
    const entry = rateLimitMap.get(key);
    if (!entry || now > entry.resetAt) {
        rateLimitMap.set(key, { count: 1, resetAt: now + 60_000 });
        return false;
    }
    entry.count++;
    return entry.count > limit;
}

export default clerkMiddleware(async (auth, req) => {
    const { userId } = await auth();

    const pathname = req.nextUrl.pathname;
    const isWebhook = pathname.startsWith('/api/webhooks/');
    const isMutatingApi = pathname.startsWith('/api/') && !isWebhook && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isServerAction = req.method === 'POST' && req.headers.has('next-action');

    if (isMutatingApi || isServerAction) {
        // nginx sets X-Real-IP from the socket; the first X-Forwarded-For hop is client-controlled.
        const xff = req.headers.get('x-forwarded-for')?.split(',').map(x => x.trim()).filter(Boolean);
        const ip = req.headers.get('x-real-ip')
            || (xff && xff[xff.length - 1])
            || 'unknown';
        if (isRateLimited(ip, isServerAction ? `action:${pathname}` : pathname, isServerAction ? 25 : 30)) {
            return new NextResponse(JSON.stringify({ success: false, error: 'Too many requests' }), {
                status: 429,
                headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
            });
        }
    }

    const pilotParam = (req.nextUrl.searchParams.get('pilot') || req.nextUrl.searchParams.get('campus') || '').toLowerCase();
    const isMduLanding = pathname === '/mdu' || pathname.startsWith('/mdu/') || pilotParam === 'mdu';

    if (isProtectedRoute(req) && !userId) {
        const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').replace(/:.*$/, '');
        const proto = req.headers.get('x-forwarded-proto') || 'https';
        const path = new URL(req.url, 'http://placeholder').pathname + new URL(req.url, 'http://placeholder').search;
        const baseUrl = proto + '://' + host;
        const returnBackUrl = baseUrl + path;
        // New sellers have no account yet, so send them to sign-up rather than "Welcome back".
        const signInUrl = new URL(pathname.startsWith('/become-seller') ? '/sign-up' : '/sign-in', req.url);
        signInUrl.searchParams.set('redirect_url', returnBackUrl);
        const redir = NextResponse.redirect(signInUrl);
        if (isMduLanding) {
            redir.cookies.set('cc_pilot', 'mdu', { path: '/', maxAge: 90 * 24 * 60 * 60, sameSite: 'lax' });
        }
        return redir;
    }

    const requestHeaders = new Headers(req.headers);
    requestHeaders.set('x-pathname', pathname);

    const response = NextResponse.next({ request: { headers: requestHeaders } });
    Object.entries(securityHeaders).forEach(([key, value]) => {
        response.headers.set(key, value);
    });
    if (isMduLanding) {
        response.cookies.set('cc_pilot', 'mdu', { path: '/', maxAge: 90 * 24 * 60 * 60, sameSite: 'lax' });
    }
    if (req.nextUrl.searchParams.get('reset_css') === '1') {
        response.headers.set('Clear-Site-Data', '"cache"');
    }
    return response;
});

export const config = {
    matcher: [
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        '/(api|trpc)(.*)',
    ],
};
