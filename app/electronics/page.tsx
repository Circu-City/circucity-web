import { CategoryPage } from '@/components/products/CategoryPage';
import { Cpu } from 'lucide-react';

interface SearchParams {
    minPrice?: string;
    maxPrice?: string;
    condition?: string | string[];
    minCo2?: string;
    maxCo2?: string;
    inStock?: string;
}

export default async function ElectronicsPage(props: {
    searchParams: Promise<SearchParams>;
}) {
    const searchParams = await props.searchParams;

    return (
        <CategoryPage
            categorySlug="electronics"
            categoryName="Electronics"
            description="Give electronics a second life. Explore refurbished, recycled, and pre-owned devices and gadgets that cut e-waste and save you money."
            icon={<Cpu className="w-10 h-10" />}
            searchParams={searchParams}
        />
    );
}
