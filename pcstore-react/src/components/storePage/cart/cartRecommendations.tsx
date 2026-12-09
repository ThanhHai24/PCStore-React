import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, Loader2, Sparkles } from 'lucide-react';
import ProductCard from '../boxProductCategory/productCard';
import { useCart } from '../../../context/CartContext';
import { useAuth } from '../../../context/AuthContext';
import {
  mapRecommendationToCardProps,
  recommendationService,
} from '../../../services/recommendationService';
import type { ProductRecommendationDto } from '../../../types/recommendation';

export const CartRecommendations: React.FC = () => {
  const { items } = useCart();
  const { user } = useAuth();

  const [recommendations, setRecommendations] = useState<ProductRecommendationDto[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const cartProductIds = useMemo(() => {
    const unique: number[] = [];
    const seen = new Set<number>();
    for (const item of items) {
      const pid = Number(item.product.id);
      if (Number.isInteger(pid) && pid > 0 && !seen.has(pid)) {
        seen.add(pid);
        unique.push(pid);
      }
    }
    return unique;
  }, [items]);

  const cartSignature = cartProductIds.join(',');

  useEffect(() => {
    if (cartProductIds.length === 0) {
      setRecommendations([]);
      return;
    }

    let isMounted = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        let list: ProductRecommendationDto[] = [];

        if (user) {
          list = await recommendationService.getCartRecommendations(8).catch(() => []);
          const onlyColdStart =
            list.length === 0 ||
            list.every((r) => Boolean(r.fallback) || r.strategy === 'COLD_START_TRENDING');
          if (onlyColdStart) {
            list = await recommendationService.getItemsRecommendations(cartProductIds, 8);
          }
        } else {
          list = await recommendationService.getItemsRecommendations(cartProductIds, 8);
        }

        if (!isMounted) return;

        const inCartSet = new Set(cartProductIds);
        const filtered = list.filter((rec) => !inCartSet.has(rec.productId)).slice(0, 4);
        setRecommendations(filtered);
      } catch {
        if (isMounted) setRecommendations([]);
      } finally {
        if (isMounted) setLoading(false);
      }
    }, 300);

    return () => {
      isMounted = false;
      window.clearTimeout(timer);
    };
  }, [cartSignature, user?.id]);

  if (cartProductIds.length === 0) return null;
  if (!loading && recommendations.length === 0) return null;

  const hasHardwareVerified = recommendations.some((r) => {
    const reason = r.recommendationReason?.toLowerCase() || '';
    return (
      reason.includes('tương thích') ||
      reason.includes('socket') ||
      reason.includes('nguồn') ||
      reason.includes('ddr')
    );
  });

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200 shadow-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            {hasHardwareVerified ? (
              <Cpu className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </div>
          <div>
            <h2 className="text-xs font-extrabold text-gray-800 uppercase tracking-wide">
              Linh kiện &amp; Phụ kiện tương thích hoàn thiện giỏ hàng
            </h2>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Đã kiểm tra đồng thời tương thích phần cứng với toàn bộ sản phẩm đang chọn
            </p>
          </div>
        </div>

        {loading && (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-600 font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Đang phân tích giỏ hàng...
          </span>
        )}
      </div>

      {loading && recommendations.length === 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 animate-pulse">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-64 rounded-xl border border-gray-100 bg-gray-50"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {recommendations.map((item) => (
            <ProductCard key={item.productId} {...mapRecommendationToCardProps(item)} />
          ))}
        </div>
      )}
    </div>
  );
};

export default CartRecommendations;
