'use server';

import { auth, currentUser } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";
import { classifyTypeFromText } from "@/lib/complementary-pairings";
import { searchEmissionFactors, estimateEmissions } from "@/lib/climatiq";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

const RAG_URL = process.env.RAG_API_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:3003';
const RAG_KEY = process.env.RAG_API_KEY || '';
const CRON_SECRET = process.env.CRON_SECRET || '';

async function notifyRagSync() {
  try {
    const tasks: Promise<unknown>[] = [];
    if (RAG_KEY) {
      tasks.push(
        fetch(`${RAG_URL}/sync/products`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': RAG_KEY },
          body: JSON.stringify({ trigger: 'product_change', timestamp: new Date().toISOString() }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {})
      );
    }
    if (CRON_SECRET) {
      tasks.push(
        fetch('http://127.0.0.1:3005/api/cron/update-rag', {
          headers: { Authorization: `Bearer ${CRON_SECRET}` },
          signal: AbortSignal.timeout(10000),
        }).catch(() => {})
      );
    }
    await Promise.all(tasks);
  } catch {}
}

export type ProductState = {
    message?: string;
    errors?: {
        name?: string[];
        description?: string[];
        price?: string[];
        inventory?: string[];
        category?: string[];
        imageUrl?: string[];
    };
    success?: boolean;
};

const ALLOWED_IMG_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);

function imageMagicOk(buf: Buffer, ext: string): boolean {
    if (buf.length < 12) return false;
    if (ext === 'jpg' || ext === 'jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (ext === 'png') return buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (ext === 'gif') return buf.slice(0, 4).toString('ascii') === 'GIF8';
    if (ext === 'webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
    return false;
}

const PRODUCT_STATUSES = ['ACTIVE', 'DRAFT', 'OUT_OF_STOCK', 'SOLD'] as const;

/** Server-side bounds so a seller cannot post a 0 price, negative stock or megabyte text. */
function validateProductFields(f: { name: string; description: string; price: number; inventory: number; weight: number; category: string }): string | null {
    if (f.name.trim().length < 2 || f.name.length > 120) return "Product name must be 2 to 120 characters.";
    if (f.description.length > 5000) return "Description is too long (max 5000 characters).";
    if (!Number.isFinite(f.price) || f.price < 1 || f.price > 1000000) return "Price must be between 1 and 1,000,000.";
    if (!Number.isInteger(f.inventory) || f.inventory < 0 || f.inventory > 10000) return "Stock must be a whole number between 0 and 10,000.";
    if (!isNaN(f.weight) && (f.weight < 0 || f.weight > 1000)) return "Weight must be between 0 and 1000 kg.";
    if (f.category.length > 60) return "Category name is too long.";
    return null;
}

async function saveImageFromBase64(dataUrl: string): Promise<string> {
    if (!dataUrl) return '';
    if (!dataUrl.startsWith('data:image/')) {
        // Only our own upload URLs are trusted; arbitrary external URLs are dropped.
        return dataUrl.startsWith('/api/uploads?file=') && dataUrl.length < 200 ? dataUrl : '';
    }
    try {
        const matches = dataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
        if (!matches) return '';
        const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1].toLowerCase();
        if (!ALLOWED_IMG_EXT.has(ext)) return '';
        const base64 = matches[2];
        const buffer = Buffer.from(base64, 'base64');
        if (buffer.length > 8 * 1024 * 1024) return '';
        if (!imageMagicOk(buffer, ext)) return '';

        const filename = `product_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

        const saveDirs = [
            join(process.cwd(), 'public', 'uploads'),
            join(process.cwd(), '.next', 'standalone', 'public', 'uploads'),
        ];
        if (existsSync('/var/www/circucity_web')) {
            saveDirs.unshift(join('/var/www/circucity_web', 'uploads'));
        }

        for (const dir of saveDirs) {
            try {
                await mkdir(dir, { recursive: true });
                await writeFile(join(dir, filename), buffer);
            } catch {}
        }

        return `/api/uploads?file=${filename}`;
    } catch { return ''; }
}

export async function createProduct(prevState: ProductState, formData: FormData): Promise<ProductState> {
    const { userId } = await auth();

    if (!userId) {
        return { message: "Unauthorized" };
    }

    // specific validation logic or Zod could go here
    const name = formData.get("name") as string;
    const description = formData.get("description") as string;
    // Handle price: remove '$', ensure it's a valid number string for Decimal
    const priceRaw = formData.get("price") as string;
    const basePrice = parseFloat(priceRaw.replace(/[^0-9.]/g, ''));
    const inventory = parseInt(formData.get("inventory") as string);
    const categoryName = formData.get("category") as string;
    const imageUrl = await saveImageFromBase64(formData.get("imageUrl") as string);
    const co2Saved = 0.0; // never trust the client: CO2 is always computed on the server
    const weight = parseFloat(formData.get("weight") as string);

    console.log("Create Product Action Recieved:", {
        name,
        category: categoryName,
        weight,
    });

    // Basic server-side validation
    if (!name || !description || isNaN(basePrice) || isNaN(inventory) || !categoryName) {
        return { message: "Please fill in all required fields." };
    }
    {
        const bad = validateProductFields({ name, description, price: basePrice, inventory, weight, category: categoryName });
        if (bad) return { message: bad };
        const cat = await prisma.category.findUnique({ where: { name: categoryName }, select: { id: true } });
        if (!cat) return { message: "Please choose an existing category." };
    }

    // Store exact price entered by seller
    const finalPrice = basePrice;

    // 1. Get or create Shop + ensure User exists
    let shop = await prisma.shop.findUnique({
        where: { ownerId: userId },
    });

    if (!shop) {
        try {
            const clerkUser = await currentUser().catch(() => null);
            const email = clerkUser?.emailAddresses?.[0]?.emailAddress || `user-${userId}@circucity.com`;
            const name = `${clerkUser?.firstName || ''} ${clerkUser?.lastName || ''}`.trim() || 'Seller';

            await prisma.user.upsert({
                where: { id: userId },
                create: { id: userId, email, name, role: 'SELLER' },
                update: { email, name },
            });

            shop = await prisma.shop.create({
                data: { ownerId: userId, name: `${name}'s Shop`, status: 'ACTIVE' },
            });
        } catch (e: any) {
            return { message: "Could not create shop: " + (e.message || 'Unknown error') };
        }
    }

    let finalCo2Saved = co2Saved;

    // Automatic Fallback: Calculate CO2 if not provided
    if (finalCo2Saved === 0) {
        try {
            // 1. Find best emission factor
            let factors = await searchEmissionFactors(`${categoryName} ${name}`);
            if (factors.length === 0) factors = await searchEmissionFactors(categoryName);

            // 2. Estimate
            if (factors.length > 0) {
                // Prefer weight-based
                let factor = factors.find(f => f.unit_type === 'Weight') || factors[0];

                const weightVal = parseFloat(formData.get("weight") as string);

                if (weightVal && !isNaN(weightVal)) {
                    // Check if factor is weight based, otherwise we can't really estimate using weight unless we have price context which we do
                    // But for simplicity in this fallback, we might struggle if it's Money based.
                    // Let's rely on factor unit type.
                    let unit = 'kg';
                    let amount = weightVal;

                    if (factor.unit_type === 'Money') {
                        // If we only found a money factor, use price
                        // We use basePrice here as that reflects the goods value better than the marked up price? 
                        if (!isNaN(basePrice)) {
                            amount = basePrice;
                            unit = 'SEK'; // Changed to SEK
                        }
                    }

                    const estimate = await estimateEmissions(factor.id, amount, unit, factor.unit_type);
                    if (estimate) {
                        // 90% savings assumption for used goods
                        finalCo2Saved = estimate.co2e * 0.9;
                    }
                }
            }
        } catch (error) {
            console.error("Auto-calculation failed:", error);
            // Continue without crashing, just saving 0
        }
    }

    try {
        // 2. Find or Create Category
        // Using connectOrCreate relative to the product creation or separately
        // Since we need the ID, let's do upsert or findFirst
        // Actually, let's let Prisma handle it within the create if possible, or just upsert the category first.
        // Prisma's `connectOrCreate` is great here.

        await prisma.product.create({
            data: {
                name,
                description,
                price: finalPrice, // Store the final price including fee
                inventory,
                status: ((formData.get("status") as string) === "DRAFT" ? "DRAFT" : "ACTIVE") as "ACTIVE" | "DRAFT",
                co2Saved: finalCo2Saved,
                weight: weight && !isNaN(weight) ? weight : null,
                images: imageUrl ? [imageUrl] : [],
                shop: {
                    connect: { id: shop.id }
                },
                category: {
                    connect: { name: categoryName }
                },
                attributes: { type: classifyTypeFromText(name, description, categoryName) }
            },
        });

        revalidatePath("/dashboard/seller/products");
        notifyRagSync().catch(() => {});
    } catch (error) {
        return { message: "Failed to create product. Please try again.", success: false };
    }

    return { message: "Product created successfully!", success: true };
}

export async function updateProduct(
    id: string,
    prevState: ProductState,
    formData: FormData
): Promise<ProductState> {
    const { userId } = await auth();

    if (!userId) {
        return { message: "Unauthorized" };
    }

    const name = formData.get("name") as string;
    const description = formData.get("description") as string;
    const priceRaw = formData.get("price") as string;
    const basePrice = parseFloat(priceRaw.replace(/[^0-9.]/g, ''));
    const inventory = parseInt(formData.get("inventory") as string);
    const categoryName = formData.get("category") as string;
    const imageUrl = await saveImageFromBase64(formData.get("imageUrl") as string);
    const co2Saved = 0.0; // never trust the client: CO2 is always computed on the server
    const weight = parseFloat(formData.get("weight") as string);
    const statusRaw = formData.get("status") as string;
    const status = ((PRODUCT_STATUSES as readonly string[]).includes(statusRaw) ? statusRaw : "ACTIVE") as "ACTIVE" | "DRAFT" | "OUT_OF_STOCK" | "SOLD";

    if (!name || !description || isNaN(basePrice) || isNaN(inventory) || !categoryName) {
        return { message: "Please fill in all required fields." };
    }
    {
        const bad = validateProductFields({ name, description, price: basePrice, inventory, weight, category: categoryName });
        if (bad) return { message: bad };
        const cat = await prisma.category.findUnique({ where: { name: categoryName }, select: { id: true } });
        if (!cat) return { message: "Please choose an existing category." };
    }

    // Store exact price entered by seller
    const finalPrice = basePrice;

    // Verify ownership
    const product = await prisma.product.findUnique({
        where: { id },
        include: { shop: true }
    });

    if (!product || product.shop.ownerId !== userId) {
        return { message: "Product not found or unauthorized." };
    }

    let finalCo2Saved = co2Saved;

    // Recalculate CO2 if weight/category changed and no manual override provided (logic similar to create)
    // For now, rely on what's passed or keep existing if 0?
    // If co2Saved is 0 (meaning frontend didn't calc), and we have weight, maybe try to calc?
    // Or just trust the form data. If 0, it updates to 0.

    // If user didn't trigger calc in frontend, let's try to preserve existing if seemingly unchanged?
    // But detecting "unchanged" is hard. Let's try to calc if 0, like in create.
    if (finalCo2Saved === 0) {
        try {
            let factors = await searchEmissionFactors(`${categoryName} ${name}`);
            if (factors.length === 0) factors = await searchEmissionFactors(categoryName);

            if (factors.length > 0) {
                let factor = factors.find(f => f.unit_type === 'Weight') || factors[0];
                const weightVal = parseFloat(formData.get("weight") as string);

                // Logic sync with createProduct
                if (weightVal && !isNaN(weightVal)) {
                    let unit = 'kg';
                    let amount = weightVal;

                    if (factor.unit_type === 'Money') {
                        if (!isNaN(basePrice)) {
                            amount = basePrice;
                            unit = 'SEK'; // Changed to SEK
                        }
                    }

                    const estimate = await estimateEmissions(factor.id, amount, unit, factor.unit_type);
                    if (estimate) {
                        finalCo2Saved = estimate.co2e * 0.9;
                    }
                }
            }
        } catch (error) {
            console.error("Auto-calculation failed during update:", error);
        }
    }

    if (finalCo2Saved === 0) finalCo2Saved = Number((product as any).co2Saved) || 0;

    try {
        await prisma.product.update({
            where: { id },
            data: {
                name,
                description,
                price: finalPrice, // Store final price
                inventory,
                status,
                co2Saved: finalCo2Saved,
                weight: weight && !isNaN(weight) ? weight : null,
                images: imageUrl ? [imageUrl] : [], // Overwrites images list with single image for now
                category: {
                    connect: { name: categoryName }
                }
            },
        });

        revalidatePath("/dashboard/seller/products");
        revalidatePath(`/dashboard/seller/products/${id}/edit`);
        notifyRagSync().catch(() => {});
    } catch (error) {
        console.error("Update product error:", error);
        return { message: "Failed to update product.", success: false };
    }

    return { message: "Product updated successfully!", success: true };
}

export async function deleteProduct(id: string): Promise<ProductState> {
    const { userId } = await auth();

    if (!userId) {
        return { message: "Unauthorized", success: false };
    }

    const product = await prisma.product.findUnique({
        where: { id },
        include: { shop: true }
    });

    if (!product || product.shop.ownerId !== userId) {
        return { message: "Product not found or unauthorized.", success: false };
    }

    try {
        const [orderItems, swaps] = await Promise.all([
            prisma.orderItem.count({ where: { productId: id } }),
            prisma.swapProposal.count({ where: { productId: id } }),
        ]);

        // Items with history are hidden, not deleted, so orders and swaps keep working.
        if (orderItems > 0 || swaps > 0) {
            await prisma.$transaction(async (tx) => {
                const pending = await tx.swapProposal.findMany({ where: { productId: id, status: "pending" } });
                for (const offer of pending) {
                    const moved = await tx.swapProposal.updateMany({ where: { id: offer.id, status: "pending" }, data: { status: "declined" } });
                    if (moved.count === 1) {
                        await tx.user.update({ where: { id: offer.fromUserId }, data: { ecoPoints: { increment: offer.amount } } });
                    }
                }
                await tx.product.update({ where: { id }, data: { status: "ARCHIVED" } });
            });
        } else {
            await prisma.$transaction([
                prisma.wishlistItem.deleteMany({ where: { productId: id } }),
                prisma.review.deleteMany({ where: { productId: id } }),
                prisma.product.delete({ where: { id } }),
            ]);
        }

        revalidatePath("/dashboard/seller/products");
        return { message: "Product deleted successfully!", success: true };
    } catch (error) {
        return { message: "Failed to delete product.", success: false };
    }
}
