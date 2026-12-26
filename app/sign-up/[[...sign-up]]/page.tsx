import { SignUp } from '@clerk/nextjs';
import { headers } from 'next/headers';
import { preload } from 'react-dom';
import { CLERK_MAIN_SCRIPT, clerkSignUpFiles } from '@/lib/clerk-preload';
import { isInAppBrowser } from '@/lib/in-app-browser';
import { SignUpTracker } from '@/components/auth/SignUpTracker';

type Params = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

function FormPlaceholder() {
    return (
        <div aria-hidden="true" className="w-full rounded-2xl bg-white shadow-xl p-8 space-y-5 animate-pulse">
            <div className="h-4 w-24 rounded bg-gray-200" />
            <div className="h-10 rounded-xl bg-gray-100" />
            <div className="h-4 w-24 rounded bg-gray-200" />
            <div className="h-10 rounded-xl bg-gray-100" />
            <div className="h-10 rounded-xl bg-[#2D5F3F]/40" />
        </div>
    );
}

export default async function SignUpPage({ searchParams }: { searchParams: Params }) {
    preload(CLERK_MAIN_SCRIPT, { as: 'script', crossOrigin: 'anonymous', fetchPriority: 'high' });
    for (const url of clerkSignUpFiles()) preload(url, { as: 'script' });
    const params = await searchParams;
    const ref = first(params.ref);
    const isSeller = /\/(become-seller|dashboard\/seller)/.test(first(params.redirect_url));
    // Google refuses to sign people in inside the Facebook and Instagram apps, so do not offer it there.
    const inApp = isInAppBrowser((await headers()).get('user-agent'));

    return (
        <div className="min-h-[80vh] flex items-start justify-center bg-[#F5F0E6] pt-6 pb-16 md:pt-16 px-4">
            <SignUpTracker referral={ref} />
            <div className="w-full max-w-md">
                <div className="text-center mb-5">
                    <h1 className="text-3xl font-bold text-[#2D5F3F]">{isSeller ? 'Open your free shop' : 'Join CircuCity'}</h1>
                    <p className="text-gray-600 mt-2">
                        {isSeller
                            ? 'Sell the clothes and things you no longer use. Create your account, name your shop and add your first item.'
                            : 'Create your account to buy, sell and swap second-hand'}
                    </p>
                </div>
                {/* redirect_url in the address wins over this fallback, so sellers continue to the shop form. */}
                <SignUp
                    fallbackRedirectUrl={ref ? `/?ref=${encodeURIComponent(ref)}&signup=complete` : '/'}
                    fallback={<FormPlaceholder />}
                    appearance={{
                        variables: { colorPrimary: '#2D5F3F' },
                        elements: {
                            rootBox: 'w-full',
                            cardBox: 'w-full',
                            formButtonPrimary: 'bg-[#2D5F3F] hover:bg-[#1a3a28] text-sm normal-case',
                            card: 'rounded-2xl shadow-xl border-0',
                            header: { display: 'none' },
                            socialButtonsBlockButton: 'rounded-xl border-gray-200',
                            formFieldInput: 'rounded-xl border-gray-200',
                            footerActionLink: 'text-[#2D5F3F] hover:text-[#1a3a28]',
                            ...(isSeller && { formFieldRow__name: { display: 'none' } }),
                            ...(inApp && { socialButtons: { display: 'none' }, dividerRow: { display: 'none' } }),
                        },
                    }}
                />
            </div>
        </div>
    );
}
