import React from "react";
import { Link } from "react-router-dom";
import { Check, ShoppingCart } from "lucide-react";
import defaultPcImg from "../../../assets/images/products/pc.jpg";
import { useCart } from "../../../context/CartContext";
import type { Product } from "../../../types/product";

export interface PromotionInfo {
    prefix?: string;
    highlight?: string;
    suffix?: string;
    prefixColor?: "red" | "black" | "gray";
    highlightColor?: "red" | "blue" | "black";
}

export interface ProductCardProps {
    id?: string | number;
    slug?: string;
    title: string;
    image?: string;
    price: string;
    marketPrice?: string;
    discountPercent?: string;
    badge?: "HOT" | "NEW" | string;
    banner?: {
        type: "hot" | "sale" | string;
        title: string;
        badgeText?: string;
    };
    promotion?: string | PromotionInfo;
    specs?: string[];
    inStock?: boolean;
    stockQuantity?: number;
    link?: string;
}

const extractCoreSpecs = (title: string): string[] => {
    const specs: string[] = [];
    const patterns: RegExp[] = [
        /\b((?:Core\s+Ultra\s+\d|Core\s+i[3579]|Ryzen\s+[3579]|i[3579])[-\s]?\d{3,5}[A-Z0-9]*)\b/i,
        /\b((?:RTX|GTX)\s*\d{3,4}(?:\s*(?:Ti|Super))*|RX\s*\d{4}(?:\s*XT[X]?)?)\b/i,
        /\b(\d+\s*GB(?:\s*DDR[45])?)\b/i,
        /\b((?:\d+\s*TB|\d{3,4}\s*GB)\s*(?:NVMe|SSD|HDD)?)\b/i,
        /\b(\d{2}(?:\.\d)?\s*(?:inch|"))\b/i,
        /\b(\d{2,3}\s*Hz)\b/i,
        /\b(\d{3,4}\s*W)\b/i,
        /\b((?:Z|B|H|X|A)\d{3}[A-Z]?)\b/,
    ];

    for (const pattern of patterns) {
        if (specs.length >= 3) break;
        const match = title.match(pattern);
        if (match && match[1]) {
            const cleaned = match[1].replace(/\s+/g, ' ').trim();
            if (cleaned && !specs.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
                specs.push(cleaned);
            }
        }
    }

    return specs.slice(0, 3);
};


export const ProductCard: React.FC<ProductCardProps> = ({
    id,
    slug,
    title,
    image = defaultPcImg,
    price,
    marketPrice,
    discountPercent,
    badge,
    promotion,
    specs,
    inStock = true,
    stockQuantity,
    link,
}) => {
    const { addToCart } = useCart();
    const targetLink = link && link !== "#" ? link : `/product/${slug || id || "pc-miku-ryzen7"}`;
    const effectiveInStock = inStock && (stockQuantity === undefined || stockQuantity > 0);
    const coreSpecs = (specs && specs.length > 0 ? specs : extractCoreSpecs(title)).slice(0, 3);

    const handleQuickAddToCart = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!effectiveInStock) return;

        const numericPrice = Number(String(price).replace(/[^\d]/g, '')) || 0;
        const productObj: Product = {
            id: String(id || title),
            slug,
            title,
            images: [image || defaultPcImg],
            price,
            numericPrice,
            marketPrice,
            discountPercent,
            badge,
            inStock: effectiveInStock,
            stockQuantity: typeof stockQuantity === 'number' ? stockQuantity : undefined,
            warrantyInfo: '36 Tháng',
            rating: 5,
            reviewCount: 10,
            viewCount: 100,
            commentCount: 5,
            purchaseCount: 20,
            promotions: typeof promotion === 'string' ? [promotion] : [],
            specsTable: [],
        };

        addToCart(productObj, 1);
    };

    return (
        <article className="group/card relative flex flex-col justify-between bg-white rounded-lg p-3 border border-slate-200 hover:border-blue-300 hover:shadow-sm transition-all duration-150 w-full h-full">
            {/* Compact discount badge only when a real discount exists */}
            {discountPercent && (
                <div className="absolute top-2.5 left-2.5 z-10">
                    <span className="inline-block bg-blue-600 text-white text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums leading-none">
                        {discountPercent}
                    </span>
                </div>
            )}

            {/* Product Image Box — uniform 4:3 clean white frame */}
            <div className="relative w-full aspect-[4/3] mb-3 bg-white rounded-md overflow-hidden flex items-center justify-center border border-slate-100">
                <Link to={targetLink} className="w-full h-full flex items-center justify-center p-3">
                    <img
                        src={image || defaultPcImg}
                        alt={title}
                        loading="lazy"
                        onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = defaultPcImg;
                        }}
                        className="max-h-full max-w-full object-contain"
                    />
                </Link>
            </div>

            {/* Product Info */}
            <div className="flex flex-col flex-1 justify-between">
                <div>
                    <Link to={targetLink} className="block group/title">
                        <h3 className="text-sm font-medium text-slate-900 leading-5 line-clamp-2 min-h-[2.5rem] group-hover/title:text-blue-600 transition-colors">
                            {title}
                        </h3>
                    </Link>


                    {/* Price & Discount */}
                    <div className="mt-2.5 tabular-nums">
                        {marketPrice && marketPrice !== price && (
                            <div className="flex items-center gap-1.5 leading-tight mb-0.5">
                                <span className="text-xs text-slate-400 line-through">
                                    {marketPrice}
                                </span>
                                {discountPercent && (
                                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1 py-0.5 rounded-md leading-none">
                                        {discountPercent}
                                    </span>
                                )}
                            </div>
                        )}
                        <div className="text-red-600 font-bold text-base tracking-tight">
                            {price}
                        </div>
                    </div>
                </div>

                {/* Stock Status & Quick Add Button */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <div className={`flex items-center gap-1 font-medium ${effectiveInStock ? 'text-emerald-600' : 'text-slate-400'}`}>
                        <Check className="w-3.5 h-3.5 stroke-[2.25] shrink-0" />
                        <span>{effectiveInStock ? "Còn hàng" : "Hết hàng"}</span>
                    </div>

                    <button
                        type="button"
                        onClick={handleQuickAddToCart}
                        disabled={!effectiveInStock}
                        title={effectiveInStock ? "Thêm vào giỏ hàng" : "Hết hàng"}
                        className={`inline-flex items-center justify-center px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${effectiveInStock
                            ? 'border border-blue-600 text-blue-600 hover:bg-blue-600 hover:text-white cursor-pointer'
                            : 'border border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                            }`}
                        aria-label="Thêm vào giỏ hàng"
                    >
                        <ShoppingCart className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>
        </article>
    );
};

export default ProductCard;