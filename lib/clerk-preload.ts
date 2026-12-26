// Clerk loads its sign-up form in four steps, one after the other. Asking for the files up front saves
// the visitor those waits. If a file name changes with a new Clerk version it is simply left out.
const BASE = 'https://clerk.circucity.com/npm/@clerk/clerk-js@';
/** Same address the Clerk SDK puts in the page, so the browser downloads it once. */
export const CLERK_MAIN_SCRIPT = `${BASE}5/dist/clerk.browser.js`;
const CHUNKS = ['framework', 'vendors', 'ui-common', 'signup'];
const HOUR = 60 * 60 * 1000;

let cached: { urls: string[]; until: number } = { urls: [], until: 0 };
let refreshing = false;

async function refresh() {
    refreshing = true;
    try {
        const signal = AbortSignal.timeout(5000);
        const res = await fetch(CLERK_MAIN_SCRIPT, { method: 'HEAD', redirect: 'manual', cache: 'no-store', signal });
        const version = /clerk-js@(\d+\.\d+\.\d+)\//.exec(res.headers.get('location') || '')?.[1];
        const urls: string[] = [];
        if (version) {
            const found = await Promise.all(CHUNKS.map(async (name) => {
                const url = `${BASE}${version}/dist/${name}_clerk.browser_7f6f7c_${version}.js`;
                const r = await fetch(url, { method: 'HEAD', cache: 'no-store', signal });
                return r.ok ? url : null;
            }));
            for (const u of found) if (u) urls.push(u);
        }
        cached = { urls, until: Date.now() + HOUR };
    } catch {
        cached = { urls: [], until: Date.now() + 5 * 60 * 1000 };
    } finally {
        refreshing = false;
    }
}

/** Never waits: returns what is known now and refreshes in the background. */
export function clerkSignUpFiles(): string[] {
    if (Date.now() > cached.until && !refreshing) void refresh();
    return cached.urls;
}
