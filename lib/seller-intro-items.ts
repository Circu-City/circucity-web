import prisma from '@/lib/prisma';
import { formatPrice } from '@/lib/pricing';

// Listings with good photos, each with a small copy in /public/seller-page.
// Name and price come live from the database, and an item disappears here once it is no longer for sale.
const FEATURED: Record<string, string> = {
    cmmd6tx4q000gw50uc1bpuyyw: 'dress',
    cmmlz9731000jq2dji751zub4: 'shoes',
    cmt2w1zsa000710n0abrupaup: 'hoodie',
    cmmctmwvo0005bgg6db2vfpl0: 'sandals',
};

export async function getSellerIntroItems() {
    try {
        const ids = Object.keys(FEATURED);
        const rows = await prisma.product.findMany({
            where: { id: { in: ids }, status: 'ACTIVE', moderationStatus: 'APPROVED', shop: { status: 'ACTIVE' } },
            select: { id: true, name: true, price: true },
        });
        return rows
            .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
            .map((p) => ({ id: p.id, name: p.name.trim(), price: formatPrice(Number(p.price)), image: `/seller-page/${FEATURED[p.id]}.webp` }));
    } catch {
        return [];
    }
}
