import React, { useState, useEffect } from 'react';
import type { Product } from '../../../types/product';
import { getProductPath } from '../../../services/productService';
import ProductCard from '../boxProductCategory/productCard';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface RelatedProductsProps {
    title?: string;
    products: Product[];
    itemsPerPage?: number;
}

export const RelatedProducts: React.FC<RelatedProductsProps> = ({
    title = 'Sản phẩm liên quan',
    products,
    itemsPerPage = 4,
}) => {
    const [startIndex, setStartIndex] = useState<number>(0);

    useEffect(() => {
        setStartIndex(0);
    }, [products]);

    if (!products || products.length === 0) return null;

    const handlePrev = () => {
        setStartIndex((prev) => Math.max(0, prev - itemsPerPage));
    };

    const handleNext = () => {
        setStartIndex((prev) =>
            prev + itemsPerPage < products.length ? prev + itemsPerPage : prev
        );
    };

    const visibleProducts = products.slice(startIndex, startIndex + itemsPerPage);
    const canGoPrev = startIndex > 0;
    const canGoNext = startIndex + itemsPerPage < products.length;

    return (
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <h3 className="font-bold text-base text-gray-900">{title}</h3>
                {products.length > itemsPerPage && (
                    <div className="flex items-center space-x-1">
                        <button
                            type="button"
                            onClick={handlePrev}
                            disabled={!canGoPrev}
                            className={`w-7 h-7 rounded-full border flex items-center justify-center transition-all ${canGoPrev
                                    ? 'border-gray-200 hover:border-red-500 hover:text-red-600 text-gray-700 cursor-pointer'
                                    : 'border-gray-100 text-gray-300 cursor-not-allowed'
                                }`}
                            title="Trang trước"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={handleNext}
                            disabled={!canGoNext}
                            className={`w-7 h-7 rounded-full border flex items-center justify-center transition-all ${canGoNext
                                    ? 'border-gray-200 hover:border-red-500 hover:text-red-600 text-gray-700 cursor-pointer'
                                    : 'border-gray-100 text-gray-300 cursor-not-allowed'
                                }`}
                            title="Trang tiếp"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4 transition-all">
                {visibleProducts.map((product) => (
                    <ProductCard
                        key={product.id}
                        id={product.id}
                        slug={product.slug}
                        title={product.title}
                        image={product.images[0]}
                        price={product.price}
                        marketPrice={product.marketPrice}
                        discountPercent={product.discountPercent}
                        badge={product.badge}
                        inStock={product.inStock}
                        link={getProductPath(product)}
                    />
                ))}
            </div>
        </div>
    );
};

export default RelatedProducts;
