import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max).nullish();
const settingsSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    description: text(2000),
    logo: text(500),
    coverImage: text(500),
    sellerType: z.enum(['PRIVATE', 'BUSINESS']).optional(),
    organizationNumber: text(30),
    postnordCustomerNumber: text(40),
    bankName: text(80),
    accountHolder: text(120),
    clearingNumber: text(20),
    accountNumber: text(40),
    swiftIban: text(50),
    location: text(80),
});

// GET: Retrieve shop settings (including PostNord customer number)
export async function GET() {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const shop = await prisma.shop.findUnique({
            where: { ownerId: userId },
            select: {
                id: true,
                name: true,
                description: true,
                logo: true,
                coverImage: true,
                sellerType: true,
                organizationNumber: true,
                postnordCustomerNumber: true,
                bankName: true,
                accountHolder: true,
                clearingNumber: true,
                accountNumber: true,
                swiftIban: true,
                city: true,
            }
        });

        if (!shop) {
            return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
        }

        return NextResponse.json(shop);
    } catch (error) {
        console.error('Error fetching shop settings:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// PATCH: Update shop settings
export async function PATCH(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const parsed = settingsSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            const issue = parsed.error.issues[0];
            return NextResponse.json({ error: `Please check ${issue?.path.join('.') || 'the form'}: ${issue?.message || 'invalid value'}` }, { status: 400 });
        }
        const body = parsed.data;
        const { name, description, logo, coverImage, sellerType, organizationNumber, postnordCustomerNumber, bankName, accountHolder, clearingNumber, accountNumber, swiftIban } = body;

        const existingShop = await prisma.shop.findUnique({
            where: { ownerId: userId },
            select: { id: true, name: true, sellerType: true, organizationNumber: true, city: true, verificationStatus: true }
        });

        if (!existingShop) {
            return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
        }

        const data: any = {};
        if (name !== undefined) data.name = name;
        if (description !== undefined) data.description = description;
        if (logo !== undefined) data.logo = logo;
        if (coverImage !== undefined) data.coverImage = coverImage;
        if (sellerType !== undefined) data.sellerType = sellerType;
        if (organizationNumber !== undefined) data.organizationNumber = organizationNumber;
        if (postnordCustomerNumber !== undefined) data.postnordCustomerNumber = postnordCustomerNumber;
        if (bankName !== undefined) data.bankName = bankName;
        if (accountHolder !== undefined) data.accountHolder = accountHolder;
        if (clearingNumber !== undefined) data.clearingNumber = clearingNumber;
        if (accountNumber !== undefined) data.accountNumber = accountNumber;
        if (swiftIban !== undefined) data.swiftIban = swiftIban;
        if (typeof body.location === 'string') data.city = body.location.trim().slice(0, 80) || null;

        // A verified badge vouches for these details, so changing them sends the shop back for review.
        const identityChanged = (['name', 'sellerType', 'organizationNumber', 'city'] as const)
            .some(k => data[k] !== undefined && (data[k] || '') !== (existingShop[k] || ''));
        if (identityChanged && ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(existingShop.verificationStatus)) {
            Object.assign(data, {
                verified: false, verifiedAt: null, verificationStatus: 'DRAFT', verificationMethod: null,
                verificationReviewedAt: null, verificationReviewedBy: null, businessRegistrationVerified: false,
                addressVerified: false, managerIdentityVerified: false, returnPolicyApproved: false,
            });
        }

        const updatedShop = await prisma.shop.update({
            where: { ownerId: userId },
            data,
        });

        return NextResponse.json(updatedShop);
    } catch (error) {
        console.error('Error updating shop settings:', error);
        return NextResponse.json({ error: 'Failed to update shop' }, { status: 500 });
    }
}
