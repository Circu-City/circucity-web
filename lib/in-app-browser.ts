// Browsers built into social apps. Google blocks its sign-in inside these.
export function isInAppBrowser(userAgent: string | null | undefined): boolean {
    return /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|Pinterest\//i.test(userAgent || '');
}
