'use server';

import { stripe } from '@/lib/stripe';
import { redirect, unstable_rethrow } from 'next/navigation';
import { auth, currentUser } from '@clerk/nextjs/server';

import prisma from '@/lib/prisma';
import { getProductImages } from '@/lib/utils';
import { calculateShieldFee } from '@/lib/pricing';
import { randomUUID } from 'crypto';
import {
    reserveInventory,
    releaseReservations,
    STRIPE_SESSION_TTL_MS,
    InventoryError,
} from '@/lib/inventory';

// Nothing validated a product before a card was charged. Both checkout paths resolved
// the product and then tested only that it existed, so an item could be bought while
// DRAFT, SOLD or OUT_OF_STOCK, and any quantity could be bought regardless of stock --
// inventory is only decremented in the Stripe webhook, which runs after payment, so it
// went negative. This mirrors the rule the cart UI already applies in
// /api/cart/stock: sellable means status ACTIVE and enough inventory.
const MAX_QUANTITY_PER_PRODUCT = 100;

// A refusal the buyer can act on. Its message is safe to show in the cart.
class CheckoutError extends Error {}

type PurchasableProduct = {
    id: string;
    name: string;
    status: string;
    moderationStatus?: string;
    inventory: number;
    shop?: { status: string; ownerId: string } | null;
};

function assertPurchasable<T extends PurchasableProduct>(
    product: T | null | undefined,
    quantity: number,
    productId: string,
    buyerId?: string
): T {
    if (!product) {
        throw new CheckoutError(`Product ${productId} not found`);
    }

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY_PER_PRODUCT) {
        throw new CheckoutError(
            `Invalid quantity for "${product.name}". Choose between 1 and ${MAX_QUANTITY_PER_PRODUCT}.`
        );
    }

    if (product.status !== 'ACTIVE' || (product.moderationStatus && product.moderationStatus !== 'APPROVED')) {
        throw new CheckoutError(`"${product.name}" is no longer available.`);
    }

    if (product.shop && product.shop.status !== 'ACTIVE') {
        throw new CheckoutError(`"${product.name}" is currently unavailable from this seller.`);
    }

    if (buyerId && product.shop?.ownerId === buyerId) {
        throw new CheckoutError(`You cannot purchase your own listing ("${product.name}").`);
    }

    const available = product.inventory ?? 0;
    if (available < quantity) {
        throw new CheckoutError(
            available > 0
                ? `Only ${available} left of "${product.name}". Please reduce the quantity.`
                : `"${product.name}" is out of stock.`
        );
    }

    return product;
}

/**
 * Collapse a cart to one entry per product. Without this a per-line check is
 * bypassable: ten lines of quantity 1 each pass individually while totalling ten.
 */
function aggregateCartItems(
    items: { productId: string; quantity: number }[]
): { productId: string; quantity: number }[] {
    const totals = new Map<string, number>();
    for (const item of items) {
        const q = Number(item?.quantity);
        if (!Number.isFinite(q)) {
            throw new CheckoutError('Invalid quantity in cart.');
        }
        totals.set(item.productId, (totals.get(item.productId) ?? 0) + q);
    }
    return Array.from(totals, ([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Ensure user exists in database before checkout
 * This prevents the "blank order" bug for regular buyers
 */
async function ensureUserExists(userId: string) {
    // Check if user exists
    const existingUser = await prisma.user.findUnique({
        where: { id: userId }
    });

    if (existingUser) {
        return existingUser;
    }

    // User doesn't exist - create from Clerk data
    console.log('User not in database, creating from Clerk data...');
    const clerkUser = await currentUser();

    if (!clerkUser) {
        throw new Error('Could not fetch user from Clerk');
    }

    const user = await prisma.user.create({
        data: {
            id: userId,
            email: clerkUser.emailAddresses[0].emailAddress,
            name: `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || undefined,
            image: clerkUser.imageUrl || null,
            role: 'BUYER', // Default role
        },
    });

    console.log('✅ User created in database:', user.id);

    // Create Stripe Customer for the new user
    try {
        const customer = await stripe.customers.create({
            email: clerkUser.emailAddresses[0].emailAddress,
            name: `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || undefined,
            metadata: { clerkUserId: userId },
        });
        await prisma.user.update({
            where: { id: user.id },
            data: { stripeCustomerId: customer.id },
        });
        console.log('✅ Stripe Customer created:', customer.id);
    } catch (stripeError) {
        console.error('❌ Failed to create Stripe Customer:', stripeError);
    }

    return user;
}

import { calculateShippingCost } from '@/lib/shipping-pricing';

// ... (existing imports)

// ... (existing ensureUserExists function)

export async function createCheckoutSession(productId: string) {
    const { userId } = await auth();
    if (!userId) {
        redirect('/sign-in');
    }

    // CRITICAL: Ensure user exists in database before checkout
    await ensureUserExists(userId);

    // Resolve the base URL for Stripe redirect URLs.
    // NEXT_PUBLIC_URL must be set in production (e.g. https://circucity.com)
    let origin = process.env.NEXT_PUBLIC_URL;
    if (!origin && process.env.VERCEL_URL) {
        origin = `https://${process.env.VERCEL_URL}`;
    }
    if (!origin) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error(
                'NEXT_PUBLIC_URL environment variable is not set. ' +
                'Stripe redirects cannot use localhost in production. ' +
                'Set NEXT_PUBLIC_URL=https://yourdomain.com in your server environment.'
            );
        }
        origin = 'http://localhost:3000';
    }

    const foundProduct = await prisma.product.findUnique({
        where: { id: productId },
        include: { shop: { select: { status: true, ownerId: true } } },
    });

    const product = assertPurchasable(foundProduct, 1, productId, userId);

    // Calculate shipping
    const weight = product.weight || 0;
    const shippingCost = calculateShippingCost(weight);
    const shippingAmountInCents = Math.round(shippingCost.totalShippingPrice * 100);

    // Calculate Shield Fee
    const productPrice = Number(product.price);
    const shieldFee = calculateShieldFee(productPrice);

    const productImages = getProductImages(product.images).map(img =>
        img.startsWith('/') ? `${origin}${img}` : img
    );

    // Get Stripe Customer for tax calculation
    let stripeCustomerId: string | undefined;
    try {
        const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { stripeCustomerId: true } });
        stripeCustomerId = dbUser?.stripeCustomerId || undefined;
    } catch (e) {
        console.warn('Could not fetch Stripe Customer ID:', e);
    }

    const sessionData: any = {
        payment_method_types: ['card'],
        allow_promotion_codes: true,
        line_items: [
            {
                price_data: {
                    currency: 'sek',
                    product_data: {
                        name: product.name,
                        images: productImages,
                        tax_code: 'txcd_00000000',
                        metadata: {
                            productId: product.id,
                            shopId: product.shopId,
                        }
                    },
                    unit_amount: Math.round(Number(product.price) * 100),
                    tax_behavior: 'inclusive',
                },
                quantity: 1,
            },
            {
                price_data: {
                    currency: 'sek',
                    product_data: {
                        name: 'Shield Fee',
                        description: 'Buyer protection, platform security, and sustainability tracking (incl. 25% VAT).'
                    },
                    unit_amount: Math.round(shieldFee * 100),
                    tax_behavior: 'inclusive',
                },
                quantity: 1,
            }
        ],
        mode: 'payment',
        shipping_options: [
            {
                shipping_rate_data: {
                    type: 'fixed_amount',
                    fixed_amount: {
                        amount: shippingAmountInCents,
                        currency: 'sek',
                    },
                    tax_behavior: 'exclusive',
                    tax_code: 'txcd_92010001',
                    display_name: 'PostNord Shipping + Handling (+25% VAT)',
                    delivery_estimate: {
                        minimum: {
                            unit: 'business_day',
                            value: 2,
                        },
                        maximum: {
                            unit: 'business_day',
                            value: 5,
                        },
                    },
                },
            },
        ],
        shipping_address_collection: {
            allowed_countries: ['SE', 'DK', 'NO', 'FI', 'DE'],
        },
        success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cancel`,
        metadata: {
            userId,
            orderType: 'single_product',
            productId: product.id,
        },
    };

    // Attach Stripe Customer and enable automatic tax
    if (stripeCustomerId) {
        sessionData.customer = stripeCustomerId;
        sessionData.customer_update = { address: 'auto', name: 'auto', shipping: 'auto' };
    }
    sessionData.automatic_tax = { enabled: true };

    // Hold the stock before the buyer can reach a payment page, and expire the session
    // in step with the hold so an abandoned checkout returns the item quickly.
    const reservationId = randomUUID();
    await reserveInventory([{ productId: product.id, quantity: 1 }], reservationId);
    sessionData.expires_at = Math.floor((Date.now() + STRIPE_SESSION_TTL_MS) / 1000);
    sessionData.metadata = { ...(sessionData.metadata || {}), reservationId };

    let session;
    try {
        session = await stripe.checkout.sessions.create(sessionData);
    } catch (err) {
        // Never strand a hold on a session that was never created.
        await releaseReservations(reservationId);
        throw err;
    }

    if (session.url) {
        redirect(session.url);
    }
}

export async function createCartCheckoutSession(items: { productId: string; quantity: number }[], carrier: string = 'postnord') {
    const { userId } = await auth();
    if (!userId) {
        redirect('/sign-in');
    }

    // CRITICAL: Ensure user exists in database before checkout
    await ensureUserExists(userId);

    // Resolve the base URL for Stripe redirect URLs.
    // NEXT_PUBLIC_URL must be set in production (e.g. https://circucity.com)
    let origin = process.env.NEXT_PUBLIC_URL;
    if (!origin && process.env.VERCEL_URL) {
        origin = `https://${process.env.VERCEL_URL}`;
    }
    if (!origin) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error(
                'NEXT_PUBLIC_URL environment variable is not set. ' +
                'Stripe redirects cannot use localhost in production. ' +
                'Set NEXT_PUBLIC_URL=https://yourdomain.com in your server environment.'
            );
        }
        origin = 'http://localhost:3000';
    }

    // Fetch all products from DB to verify prices
    const cartItems = aggregateCartItems(items);
    const productIds = cartItems.map(item => item.productId);
    const products = await prisma.product.findMany({
        where: { id: { in: productIds } },
        include: { shop: { select: { status: true, ownerId: true } } },
    });

    // Create a map for easy lookup
    const productMap = new Map(products.map((p: any) => [p.id, p]));

    // Validate every line before any Stripe object is created, so a rejected cart
    // never reaches a payment page.
    for (const item of cartItems) {
        assertPurchasable(productMap.get(item.productId) as PurchasableProduct | undefined, item.quantity, item.productId, userId);
    }

    // Local pickup: the buyer collects from one seller, so there is no parcel to ship.
    const isPickup = carrier === 'pickup';
    let pickupCity = '';
    if (isPickup) {
        const shopIds = Array.from(new Set(cartItems.map(i => (productMap.get(i.productId) as any)?.shopId).filter(Boolean)));
        if (shopIds.length !== 1) {
            throw new CheckoutError('Local pickup works when all items are from one seller. Please check out one seller at a time, or choose delivery.');
        }
        const pickupShop = await prisma.shop.findUnique({ where: { id: shopIds[0] as string }, select: { city: true } });
        if (!pickupShop?.city || !pickupShop.city.trim()) {
            throw new CheckoutError('This seller has not set a pickup city, so local pickup is not available for this order. Please choose delivery.');
        }
        pickupCity = pickupShop.city.trim();
    }

    const weightByShop = new Map<string, number>();

    const line_items: any[] = cartItems.map(item => {
        const product: any = productMap.get(item.productId);

        // Track parcel weight per distinct seller shop
        const shopKey = product.shopId || 'default';
        weightByShop.set(shopKey, (weightByShop.get(shopKey) ?? 0) + ((product.weight || 0.5) * item.quantity));

        const productImages = getProductImages(product.images).map((img: string) =>
            img.startsWith('/') ? `${origin}${img}` : img
        );

        return {
            price_data: {
                currency: 'sek',
                product_data: {
                    name: product.name,
                    images: productImages,
                    tax_code: 'txcd_00000000',
                    metadata: {
                        productId: product.id,
                        shopId: product.shopId
                    }
                },
                unit_amount: Math.round(Number(product.price) * 100),
                tax_behavior: 'inclusive',
            },
            quantity: item.quantity,
        };
    });

    // Sum shipping across each distinct seller shop parcel
    let totalShippingSek = 0;
    for (const [, shopWeight] of weightByShop) {
        totalShippingSek += calculateShippingCost(shopWeight, (carrier === 'shipmondo' ? 'shipmondo' : 'postnord') as "postnord" | "shipmondo").totalShippingPrice;
    }
    const shippingAmountInCents = Math.round(totalShippingSek * 100);
    const parcelSuffix = weightByShop.size > 1 ? ` (${weightByShop.size} seller parcels, +25% VAT)` : ' (+25% VAT)';
    const shippingName = (carrier === "shipmondo" ? "Shipmondo Shipping + Handling" : "PostNord Shipping + Handling") + parcelSuffix;

    // Calculate overall Shield Fee based on subtotal (inclusive of 25% VAT)
    const subtotal = cartItems.reduce((acc, item) => {
        const product: any = productMap.get(item.productId);
        return acc + (Number(product?.price || 0) * item.quantity);
    }, 0);
    const shieldFee = calculateShieldFee(subtotal);

    // Append Shield Fee line item
    line_items.push({
        price_data: {
            currency: 'sek',
            product_data: {
                name: 'Shield Fee',
                description: 'Buyer protection, platform security, and sustainability tracking (incl. 25% VAT).'
            },
            unit_amount: Math.round(shieldFee * 100),
            tax_behavior: 'inclusive',
        },
        quantity: 1,
    });

    // Get Stripe Customer for tax calculation
    let stripeCustomerId: string | undefined;
    try {
        const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { stripeCustomerId: true } });
        stripeCustomerId = dbUser?.stripeCustomerId || undefined;
    } catch (e) {
        console.warn('Could not fetch Stripe Customer ID:', e);
    }

    const sessionData: any = {
        payment_method_types: ['card'],
        allow_promotion_codes: true,
        line_items,
        mode: 'payment',
        shipping_options: [
            {
                shipping_rate_data: {
                    type: 'fixed_amount',
                    fixed_amount: {
                        amount: shippingAmountInCents,
                        currency: 'sek',
                    },
                    tax_behavior: 'exclusive',
                    tax_code: 'txcd_92010001',
                    display_name: shippingName,
                    delivery_estimate: {
                        minimum: {
                            unit: 'business_day',
                            value: 2,
                        },
                        maximum: {
                            unit: 'business_day',
                            value: 5,
                        },
                    },
                },
            },
        ],
        shipping_address_collection: {
            allowed_countries: ['SE', 'DK', 'NO', 'FI', 'DE'],
        },
        success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cart`,
        metadata: {
            userId,
            orderType: 'cart',
        },
    };

    // Attach Stripe Customer and enable automatic tax
    if (stripeCustomerId) {
        sessionData.customer = stripeCustomerId;
        sessionData.customer_update = { address: 'auto', name: 'auto', shipping: 'auto' };
    }
    sessionData.automatic_tax = { enabled: true };

    if (isPickup) {
        delete sessionData.shipping_options;
        delete sessionData.shipping_address_collection;
        sessionData.billing_address_collection = 'required';
        if (stripeCustomerId) sessionData.customer_update = { address: 'auto', name: 'auto' };
        sessionData.metadata = { ...(sessionData.metadata || {}), deliveryMethod: 'pickup', pickupCity };
    }

    const reservationId = randomUUID();
    await reserveInventory(cartItems, reservationId);
    sessionData.expires_at = Math.floor((Date.now() + STRIPE_SESSION_TTL_MS) / 1000);
    sessionData.metadata = { ...(sessionData.metadata || {}), reservationId };

    let session;
    try {
        session = await stripe.checkout.sessions.create(sessionData);
    } catch (err) {
        await releaseReservations(reservationId);
        throw err;
    }

    if (session.url) {
        redirect(session.url);
    }
}

/**
 * Cart entry point. Next.js hides the text of errors thrown by server actions in
 * production, so a refusal has to be returned for the buyer to see it.
 */
export async function startCartCheckout(
    items: { productId: string; quantity: number }[],
    carrier: string = 'postnord'
): Promise<{ error: string } | undefined> {
    try {
        await createCartCheckoutSession(items, carrier);
    } catch (err) {
        unstable_rethrow(err); // redirect() works by throwing
        console.error('[Checkout] cart checkout failed:', err);
        if (err instanceof CheckoutError || err instanceof InventoryError) {
            return { error: err.message };
        }
        return { error: 'We could not open the payment page. You have not been charged. Please try again in a moment.' };
    }
}

export async function createSwapShippingSession(orderId: string) {
    const { userId } = await auth();
    if (!userId) redirect('/sign-in');
    await ensureUserExists(userId);

    let origin = process.env.NEXT_PUBLIC_URL;
    if (!origin && process.env.VERCEL_URL) {
        origin = `https://${process.env.VERCEL_URL}`;
    }
    if (!origin) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error(
                'NEXT_PUBLIC_URL environment variable is not set. '
            );
        }
        origin = 'http://localhost:3000';
    }

    const order = await prisma.order.findUnique({
        where: { id: orderId, userId },
        include: { items: { include: { product: true } } },
    });
    if (!order) throw new Error('Order not found');

    const totalWeight = order.items.reduce(
        (acc, item) => acc + (Number(item.product.weight) || 0) * item.quantity,
        0
    );
    const shippingCost = calculateShippingCost(
        totalWeight,
        'postnord'
    );
    const shippingAmountInCents = Math.round(
        shippingCost.totalShippingPrice * 100
    );

    const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
            {
                price_data: {
                    currency: 'sek',
                    product_data: {
                        name: 'Swap Shipping',
                        description:
                            'Shipping cost for your swap order #' +
                            orderId.slice(-6).toUpperCase(),
                    },
                    unit_amount: shippingAmountInCents,
                },
                quantity: 1,
            },
        ],
        mode: 'payment',
        shipping_address_collection: {
            allowed_countries: ['SE', 'DK', 'NO', 'FI', 'DE'],
        },
        success_url: `${origin}/dashboard/orders/${orderId}?shipping_paid=true`,
        cancel_url: `${origin}/dashboard/orders/${orderId}`,
        metadata: {
            userId,
            orderType: 'swap_shipping',
            orderId: order.id,
        },
    });

    if (session.url) redirect(session.url);
}
