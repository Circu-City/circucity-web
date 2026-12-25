'use server';

import { ensureCurrentUser } from '@/lib/ensure-user';
import { auth, currentUser, clerkClient } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export type RegisterShopState = {
    success: boolean;
    message?: string;
    redirectUrl?: string;
};

export async function registerShop(formData: FormData): Promise<RegisterShopState> {
    // Authenticate user
    const user = await currentUser();

    if (!user) {
        throw new Error("Unauthorized");
    }

    const userId = user.id;

    // Parse Form Data
    const shopName = formData.get("shopName") as string;
    const description = formData.get("description") as string;
    const sellerType = formData.get("sellerType") as "PRIVATE" | "BUSINESS";
    const organizationNumber = formData.get("organizationNumber") as string | null;

    if (!shopName || !description) {
        return {
            success: false,
            message: "Missing required fields: Shop Name and Description."
        };
    }
    if (shopName.trim().length < 2 || shopName.length > 80 || description.length > 2000) {
        return { success: false, message: "Shop name must be 2 to 80 characters and the description under 2000." };
    }
    if (sellerType !== 'PRIVATE' && sellerType !== 'BUSINESS') {
        return { success: false, message: "Please choose a seller type." };
    }
    if (organizationNumber && !/^[0-9A-Za-z\- ]{4,20}$/.test(organizationNumber)) {
        return { success: false, message: "Organisation number looks invalid." };
    }

    try {
        // Finds or links the local account by its verified email; never renames someone else's.
        const localUser = await ensureCurrentUser(userId);
        if (!localUser) {
            return { success: false, message: "Please verify your email address first, then try again." };
        }

        // Check if user already has a shop
        const existingShop = await prisma.shop.findUnique({
            where: { ownerId: userId },
        });

        if (existingShop) {
            return {
                success: false,
                message: "You already have a shop! Redirecting to your dashboard...",
                redirectUrl: "/dashboard/seller"
            };
        }

        // Database Operations: Set role & Create Shop
        const newRole = localUser.role === 'ADMIN' ? 'ADMIN' : 'SELLER';
        await prisma.$transaction(async (tx: any) => {
            await tx.user.update({ where: { id: userId }, data: { role: newRole } });

            // 2. Create the Shop
            await tx.shop.create({
                data: {
                    name: shopName,
                    description: description,
                    ownerId: userId,
                    status: 'ACTIVE',
                    sellerType: sellerType || 'PRIVATE',
                    ...(sellerType === 'BUSINESS' && {
                        organizationNumber: organizationNumber
                    })
                }
            });
        });

        // 3. Sync Role to Clerk (for frontend/middleware checks)
        const client = await clerkClient();
        await client.users.updateUserMetadata(userId, {
            publicMetadata: {
                role: newRole
            }
        });

        revalidatePath("/");

        return { success: true, redirectUrl: "/dashboard/seller" };

    } catch (error) {
        console.error("Failed to register shop:", error);
        return {
            success: false,
            message: "Failed to register shop. Please try again."
        };
    }
}
