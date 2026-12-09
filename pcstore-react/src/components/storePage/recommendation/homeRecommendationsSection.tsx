import React, { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, Navigation } from 'swiper/modules';
import { ChevronLeft, ChevronRight, Flame, Loader2, Sparkles } from 'lucide-react';
import 'swiper/css';
import 'swiper/css/navigation';

import ProductCard from '../boxProductCategory/productCard';
import { useAuth } from '../../../context/AuthContext';
import {
  mapRecommendationToCardProps,
  recommendationService,
} from '../../../services/recommendationService';
import type { ProductRecommendationDto } from '../../../types/recommendation';
import type { CategoryTreeResponse } from '../../../types/adminCategory';
import { getRecentlyViewedProducts } from '../../../utils/recentlyViewed';

interface HomeRecommendationsSectionProps {
  categoryTree?: CategoryTreeResponse[];
}

interface TrendingChip {
  id: number | undefined;
  label: string;
}

const MAX_TRENDING_CHIPS = 6;

function buildTrendingChips(tree: CategoryTreeResponse[]): TrendingChip[] {
  const chips: TrendingChip[] = [{ id: undefined, label: 'Tất cả' }];
  const seenIds = new Set<number>();

  for (const node of tree) {
    if (chips.length >= MAX_TRENDING_CHIPS + 1) break;
    if (node.id && !seenIds.has(node.id)) {
      seenIds.add(node.id);
      chips.push({ id: node.id, label: node.name });
    }
  }

  return chips;
}

export const HomeRecommendationsSection: React.FC<HomeRecommendationsSectionProps> = ({
  categoryTree = [],
}) => {
  const { user } = useAuth();
  const baseId = useId().replace(/:/g, '');

  const [forYouItems, setForYouItems] = useState<ProductRecommendationDto[]>([]);
  const [forYouIsFallback, setForYouIsFallback] = useState<boolean>(true);
  const [loadingForYou, setLoadingForYou] = useState<boolean>(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(undefined);
  const [trendingItems, setTrendingItems] = useState<ProductRecommendationDto[]>([]);
  const [loadingTrending, setLoadingTrending] = useState<boolean>(true);

  const trendingChips = useMemo(() => buildTrendingChips(categoryTree), [categoryTree]);

  // 1. Tải gợi ý cá nhân hóa (/api/recommendations/for-you kèm recentIds)
  useEffect(() => {
    let isMounted = true;

    async function loadForYou() {
      setLoadingForYou(true);
      try {
        const recentIds = getRecentlyViewedProducts()
          .map((p) => Number(p.id))
          .filter((id) => Number.isInteger(id) && id > 0)
          .slice(0, 8);

        const res = await recommendationService.getPersonalizedRecommendations(10, recentIds);
        if (!isMounted) return;

        const isColdStartOnly =
          Boolean(res.isFallback) ||
          res.strategy === 'COLD_START_TRENDING' ||
          res.products.every((p) => Boolean(p.fallback) || p.strategy === 'COLD_START_TRENDING');

        setForYouItems(res.products || []);
        setForYouIsFallback(isColdStartOnly);
      } catch {
        if (isMounted) {
          setForYouItems([]);
          setForYouIsFallback(true);
        }
      } finally {
        if (isMounted) setLoadingForYou(false);
      }
    }

    loadForYou();
    return () => {
      isMounted = false;
    };
  }, [user?.id]);

  // 2. Tải sản phẩm xu hướng / đánh giá cao (/api/recommendations/trending)
  useEffect(() => {
    let isMounted = true;

    async function loadTrending() {
      setLoadingTrending(true);
      try {
        const list = await recommendationService.getTrendingProducts(selectedCategoryId, 10);
        if (isMounted) {
          setTrendingItems(list);
        }
      } catch {
        if (isMounted) {
          setTrendingItems([]);
        }
      } finally {
        if (isMounted) setLoadingTrending(false);
      }
    }

    loadTrending();
    return () => {
      isMounted = false;
    };
  }, [selectedCategoryId]);

  const showForYou = !loadingForYou && forYouItems.length > 0 && !forYouIsFallback;
  const forYouPrevClass = `rcm-foryou-prev-${baseId}`;
  const forYouNextClass = `rcm-foryou-next-${baseId}`;
  const trendingPrevClass = `rcm-trending-prev-${baseId}`;
  const trendingNextClass = `rcm-trending-next-${baseId}`;

  return (
    <div className="space-y-8">
      {/* Khối 1: Gợi ý cá nhân hóa (chỉ hiển thị khi có tín hiệu cá nhân hóa thật, tránh lặp khối Trending) */}
      {showForYou && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 tracking-tight uppercase flex items-center gap-2">
                <Sparkles className="w-6 h-6 text-blue-600 shrink-0" />
                <span>Gợi ý dành riêng cho bạn</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {user
                  ? 'Dựa trên lịch sử tương tác, giỏ hàng & sản phẩm bạn quan tâm'
                  : 'Dựa trên các sản phẩm bạn vừa xem gần đây'}
              </p>
            </div>
            <Link
              to="/products"
              className="text-blue-600 text-sm font-semibold hover:underline flex items-center gap-1"
            >
              Xem thêm <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="relative group/rcm-foryou">
            <Swiper
              modules={[Autoplay, Navigation]}
              spaceBetween={14}
              slidesPerView={1}
              loop={forYouItems.length > 5}
              breakpoints={{
                480: { slidesPerView: 2, spaceBetween: 14 },
                768: { slidesPerView: 3, spaceBetween: 14 },
                1024: { slidesPerView: 4, spaceBetween: 14 },
                1280: { slidesPerView: 5, spaceBetween: 14 },
              }}
              autoplay={{ delay: 5500, disableOnInteraction: false }}
              navigation={{
                prevEl: `.${forYouPrevClass}`,
                nextEl: `.${forYouNextClass}`,
              }}
              className="py-1 px-0.5"
            >
              {forYouItems.map((item) => (
                <SwiperSlide key={`fy-${item.productId}`} className="!h-auto">
                  <ProductCard {...mapRecommendationToCardProps(item)} />
                </SwiperSlide>
              ))}
            </Swiper>

            <button
              type="button"
              className={`${forYouPrevClass} absolute left-0 top-1/2 -translate-y-1/2 -translate-x-3 z-30 w-9 h-14 rounded-r-md bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer opacity-70 group-hover/rcm-foryou:opacity-100 disabled:opacity-0`}
              aria-label="Sản phẩm gợi ý trước"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              className={`${forYouNextClass} absolute right-0 top-1/2 -translate-y-1/2 translate-x-3 z-30 w-9 h-14 rounded-l-md bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer opacity-70 group-hover/rcm-foryou:opacity-100 disabled:opacity-0`}
              aria-label="Sản phẩm gợi ý tiếp"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        </section>
      )}

      {/* Khối 2: Sản phẩm xu hướng & đánh giá cao */}
      {(loadingTrending || trendingItems.length > 0 || selectedCategoryId !== undefined) && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 tracking-tight uppercase flex items-center gap-2">
                <Flame className="w-6 h-6 text-red-600 shrink-0" />
                <span>Sản phẩm xu hướng &amp; Đánh giá cao</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Xếp hạng theo Bayesian Rating, chỉ số cấu hình &amp; phân khúc SPMF sẵn hàng trong kho
              </p>
            </div>

            {/* Chip lọc nhanh theo danh mục gốc */}
            {trendingChips.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {trendingChips.map((chip) => {
                  const isActive = selectedCategoryId === chip.id;
                  return (
                    <button
                      key={chip.id ?? 'all'}
                      type="button"
                      onClick={() => setSelectedCategoryId(chip.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white text-gray-600 border border-gray-200 hover:border-blue-300 hover:text-blue-600'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {loadingTrending ? (
            <div className="flex items-center justify-center py-12 bg-white rounded-2xl border border-gray-100">
              <Loader2 className="w-6 h-6 text-blue-600 animate-spin mr-2" />
              <span className="text-xs text-gray-500 font-medium">
                Đang tải sản phẩm xu hướng...
              </span>
            </div>
          ) : trendingItems.length === 0 ? (
            <div className="py-8 text-center text-gray-500 text-sm bg-white rounded-xl border border-gray-100">
              Chưa có sản phẩm xu hướng còn tồn kho trong danh mục này.
            </div>
          ) : (
            <div className="relative group/rcm-trending">
              <Swiper
                modules={[Autoplay, Navigation]}
                spaceBetween={14}
                slidesPerView={1}
                loop={trendingItems.length > 5}
                breakpoints={{
                  480: { slidesPerView: 2, spaceBetween: 14 },
                  768: { slidesPerView: 3, spaceBetween: 14 },
                  1024: { slidesPerView: 4, spaceBetween: 14 },
                  1280: { slidesPerView: 5, spaceBetween: 14 },
                }}
                autoplay={{ delay: 6000, disableOnInteraction: false }}
                navigation={{
                  prevEl: `.${trendingPrevClass}`,
                  nextEl: `.${trendingNextClass}`,
                }}
                className="py-1 px-0.5"
              >
                {trendingItems.map((item) => (
                  <SwiperSlide key={`tr-${item.productId}`} className="!h-auto">
                    <ProductCard {...mapRecommendationToCardProps(item)} />
                  </SwiperSlide>
                ))}
              </Swiper>

              <button
                type="button"
                className={`${trendingPrevClass} absolute left-0 top-1/2 -translate-y-1/2 -translate-x-3 z-30 w-9 h-14 rounded-r-md bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer opacity-70 group-hover/rcm-trending:opacity-100 disabled:opacity-0`}
                aria-label="Sản phẩm xu hướng trước"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                className={`${trendingNextClass} absolute right-0 top-1/2 -translate-y-1/2 translate-x-3 z-30 w-9 h-14 rounded-l-md bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer opacity-70 group-hover/rcm-trending:opacity-100 disabled:opacity-0`}
                aria-label="Sản phẩm xu hướng tiếp"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default HomeRecommendationsSection;
