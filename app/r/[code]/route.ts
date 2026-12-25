import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

// Campaign link, e.g. circucity.com/r/flyer-vasteras. Counts the visit and sends the visitor
// to the seller sign-up page. The code is also kept in a cookie so a later sign-up can be traced.
export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
    const { code: raw } = await ctx.params;
    const code = String(raw || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'direct';
    try {
        await prisma.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS RefHit (id BIGINT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(40) NOT NULL, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (code), INDEX (createdAt))'
        );
        await prisma.$executeRawUnsafe('INSERT INTO RefHit (code) VALUES (?)', code);
    } catch (e) {
        console.error('[ref] could not record visit', e);
    }
    const res = NextResponse.redirect(new URL('/become-seller?ref=' + code, process.env.NEXT_PUBLIC_URL || 'https://circucity.com'), 307);
    res.cookies.set('cc_ref', code, { maxAge: 60 * 60 * 24 * 30, path: '/', sameSite: 'lax', secure: true });
    return res;
}
