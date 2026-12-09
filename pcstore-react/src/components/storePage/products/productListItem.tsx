import React from 'react';
import { Link } from 'react-router-dom';
import { Check, ShoppingCart, Tag, Layers, ArrowRight } from 'lucide-react';
import type { ProductResponse } from '../../../types/adminProduct';
import type { Product } from '../../../types/product';
import {
  formatProductToCardProps,
  getProductPath,
  parseSpecsTable,
} from '../../../services/productService';
import { useCart } from '../../../context/CartContext';
import defaultPcImg from '../../../assets/images/products/pc.jpg';

interface ProductListItemProps {
  product: ProductResponse;
  categoryName?: string;
  brandName?: string;
}

export const ProductListItem: React.FC<ProductListItemProps> = ({
  product,
  categoryName,
  brandName,
}) => {
  const { addToCart } = useCart();
  const card = formatProductToCardProps(product);
  const specs = parseSpecsTable(product.specification, product.name).slice(0, 4);
  const targetLink = card.link || getProductPath(product);

  const handleQuickAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!card.inStock) return;

    const numericPrice = product.price != null ? Number(product.price) : 0;
    const productObj: Product = {
      id: String(product.id),
      slug: product.slug || undefined,
      title: product.name,
      images: [card.image || defaultPcImg],
      price: card.price,
      numericPrice,
      marketPrice: card.marketPrice,
      discountPercent: card.discountPercent,
      badge: card.badge,
      inStock: card.inStock ?? true,
      stockQuantity: 15,
      warrantyInfo: '36 Tháng',
      rating: 5,
      reviewCount: 10,
      viewCount: 100,
      commentCount: 5,
      purchaseCount: 20,
      promotions: typeof card.promotion === 'string' ? [card.promotion] : [],
      specsTable: specs,
    };

    addToCart(productObj, 1);
  };

  return (
    <article className="group/list relative flex flex-col sm:flex-row gap-4 bg-white rounded-lg p-4 border border-slate-200 hover:border-blue-300 hover:shadow-sm transition-all duration-150">
      {/* Image */}
      <Link
        to={targetLink}
        className="w-full sm:w-44 aspect-[4/3] sm:aspect-square shrink-0 bg-white rounded-md border border-slate-100 flex items-center justify-center p-3 overflow-hidden"
      >
        <img
          src={card.image || defaultPcImg}
          alt={product.name}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = defaultPcImg;
          }}
          className="max-h-full max-w-full object-contain"
        />
      </Link>

      {/* Center Info */}
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
        <div className="space-y-1.5">
          {/* Meta Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {product.code && (
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium tabular-nums">
                Mã: {product.code}
              </span>
            )}
            {brandName && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                <Tag className="w-3 h-3 text-slate-400" />
                {brandName}
              </span>
            )}
            {categoryName && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                <Layers className="w-3 h-3 text-slate-400" />
                {categoryName}
              </span>
            )}
          </div>

          <Link to={targetLink} className="block">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 group-hover/list:text-blue-600 transition-colors line-clamp-2 leading-snug">
              {product.name}
            </h3>
          </Link>

          {/* Specs Preview */}
          {specs.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1 pt-1 text-xs text-slate-600 tabular-nums">
              {specs.map((sp, idx) => (
                <div key={idx} className="flex items-start gap-1.5 truncate">
                  <span className="w-1 h-1 rounded-full bg-slate-400 mt-2 shrink-0" />
                  <span className="truncate">
                    <span className="font-medium text-slate-700">{sp.key}:</span> {sp.name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pt-1 text-xs">
          <div
            className={`inline-flex items-center gap-1 font-medium ${
              card.inStock ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.25]" />
            <span>{card.inStock ? 'Còn hàng' : 'Hết hàng'}</span>
          </div>
          {typeof card.promotion === 'string' && (
            <span className="text-slate-500 truncate hidden md:inline">{card.promotion}</span>
          )}
        </div>
      </div>

      {/* Right Price & Actions */}
      <div className="sm:w-48 shrink-0 flex sm:flex-col justify-between sm:items-end border-t sm:border-t-0 sm:border-l border-slate-100 pt-3 sm:pt-0 sm:pl-4 gap-3">
        <div className="sm:text-right tabular-nums">
          {((card.marketPrice && card.marketPrice !== card.price) || card.discountPercent) && (
            <div className="flex sm:justify-end items-center gap-1.5 min-h-[20px]">
              {card.marketPrice && card.marketPrice !== card.price && (
                <span className="text-xs text-slate-400 line-through">{card.marketPrice}</span>
              )}
              {card.discountPercent && (
                <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold px-1.5 py-0.5 rounded-md leading-none">
                  {card.discountPercent}
                </span>
              )}
            </div>
          )}
          <div className="text-blue-600 text-lg font-bold tracking-tight mt-0.5">
            {card.price}
          </div>
        </div>

        <div className="flex sm:flex-col gap-2 w-auto sm:w-full">
          <button
            type="button"
            onClick={handleQuickAddToCart}
            disabled={!card.inStock}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
              card.inStock
                ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{card.inStock ? 'Thêm vào giỏ' : 'Hết hàng'}</span>
          </button>
          <Link
            to={targetLink}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md text-xs font-medium border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-600 transition-colors"
          >
            <span>Chi tiết</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
};

export default ProductListItem;
