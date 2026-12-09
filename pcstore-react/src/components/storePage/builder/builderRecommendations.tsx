import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu, Loader2, ShoppingCart, Sparkles } from 'lucide-react';
import { useCart } from '../../../context/CartContext';
import {
  mapRecommendationToProduct,
  recommendationService,
} from '../../../services/recommendationService';
import { getProductPath } from '../../../services/productService';
import type { ProductRecommendationDto } from '../../../types/recommendation';
import defaultPcImg from '../../../assets/images/products/pc.jpg';

interface BuilderRecommendationsProps {
  selectedProductIds: number[];
}

export const BuilderRecommendations: React.FC<BuilderRecommendationsProps> = ({
  selectedProductIds,
}) => {
  const { addToCart } = useCart();
  const [items, setItems] = useState<ProductRecommendationDto[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const normalizedIds = useMemo(() => {
    const unique: number[] = [];
    const seen = new Set<number>();
    for (const id of selectedProductIds) {
      if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        unique.push(id);
      }
    }
    return unique;
  }, [selectedProductIds]);

  const signature = normalizedIds.join(',');

  useEffect(() => {
    if (normalizedIds.length === 0) {
      setItems([]);
      return;
    }

    let isMounted = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const list = await recommendationService.getItemsRecommendations(normalizedIds, 6);
        if (!isMounted) return;
        const selectedSet = new Set(normalizedIds);
        const filtered = list
          .filter((item) => !selectedSet.has(item.productId))
          .slice(0, 4);
        setItems(filtered);
      } catch {
        if (isMounted) setItems([]);
      } finally {
        if (isMounted) setLoading(false);
      }
    }, 350);

    return () => {
      isMounted = false;
      window.clearTimeout(timer);
    };
  }, [signature]);

  if (normalizedIds.length === 0) return null;
  if (!loading && items.length === 0) return null;

  return (
    <section
      aria-label="Gợi ý linh kiện tương thích"
      className="rounded-md border border-slate-200 bg-white p-4 space-y-3 print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Gợi ý linh kiện tương thích cho cấu hình hiện tại
            </h2>
            <p className="text-xs text-slate-500">
              Lọc tự động theo chuẩn Socket, RAM, công suất nguồn PSU &amp; kích thước Case của các món đã chọn
            </p>
          </div>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            <span>Đang tìm linh kiện phù hợp...</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((item) => {
          const mapped = mapRecommendationToProduct(item);
          const link = getProductPath(mapped);
          return (
            <div
              key={item.productId}
              className="flex flex-col justify-between rounded-md border border-slate-200 p-3 hover:border-blue-300 transition-colors bg-white"
            >
              <div className="space-y-2">
                <Link
                  to={link}
                  className="flex items-center gap-2.5 group"
                >
                  <div className="w-14 h-14 rounded-md border border-slate-100 bg-slate-50 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                    <img
                      src={mapped.images[0] || defaultPcImg}
                      alt={mapped.title}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = defaultPcImg;
                      }}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-800 line-clamp-2 group-hover:text-blue-600 transition-colors">
                      {mapped.title}
                    </p>
                    <p className="text-sm font-bold text-red-600 tabular-nums mt-0.5">
                      {mapped.price}
                    </p>
                  </div>
                </Link>

                {mapped.recommendationReason && (
                  <div className="flex items-start gap-1 rounded bg-blue-50/70 border border-blue-100 px-2 py-1 text-[11px] text-blue-700 leading-snug">
                    <Sparkles className="w-3 h-3 shrink-0 mt-0.5 text-blue-600" />
                    <span className="line-clamp-2">{mapped.recommendationReason}</span>
                  </div>
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-600 font-medium tabular-nums">
                  {typeof item.availableStock === 'number'
                    ? `Còn ${item.availableStock} SP`
                    : 'Sẵn hàng'}
                </span>
                <button
                  type="button"
                  onClick={() => addToCart(mapped, 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium transition-colors cursor-pointer"
                >
                  <ShoppingCart className="w-3 h-3" />
                  <span>Thêm vào giỏ</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default BuilderRecommendations;
