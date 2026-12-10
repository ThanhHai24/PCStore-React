import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Zap, ChevronLeft, ChevronRight } from "lucide-react";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay, Navigation } from "swiper/modules";
// import { getProducts, formatProductToDealCardProps } from "../../services/productService";

import "swiper/css";
import "swiper/css/navigation";

import DealProductCard, { type DealProductCardProps } from "./dealProductCard";

interface DealProductProps {
    deals?: DealProductCardProps[];
    title?: string;
    viewAllLink?: string;
}

function DealProduct({
    deals: initialDeals,
    title = "SẢN PHẨM XU HƯỚNG",
    viewAllLink = "/products",
}: DealProductProps) {
    const [dealsList, setDealsList] = useState<DealProductCardProps[]>(initialDeals || []);
    const [loading] = useState<boolean>(false);

    useEffect(() => {
        if (initialDeals) {
            setDealsList(initialDeals);
        }
    }, [initialDeals]);

    return (
        <div className="bg-gradient-to-b from-[#fe7112] to-[#ffdb68] rounded-xl p-5 shadow-md">
            <div className="box-title-deal flex items-center justify-between mb-4">
                <div className="title-deal flex items-center gap-5 flex-wrap">
                    <div className="flex items-center gap-2">
                        <Zap className="font-extrabold h-9 w-9 text-[#feea32] animate-bounce" />
                        <h2 className="font-black text-2xl sm:text-3xl text-[#feea32] tracking-tight">
                            {title}
                        </h2>
                    </div>
                </div>
                <Link to={viewAllLink} className="text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 hover:underline">
                    <span>Xem tất cả</span>
                    <ArrowRight className="w-4 h-4" />
                </Link>
            </div>

            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="bg-white/70 animate-pulse rounded-xl p-4 h-72 flex flex-col justify-between">
                            <div className="w-full h-36 bg-gray-200 rounded-lg mb-3" />
                            <div className="h-4 bg-gray-200 rounded w-3/4 mb-2" />
                            <div className="h-6 bg-gray-200 rounded w-1/2" />
                        </div>
                    ))}
                </div>
            ) : dealsList.length === 0 ? (
                <div className="bg-white/90 rounded-xl p-8 text-center text-gray-500 font-medium text-xs">
                    Chưa có sản phẩm xu hướng nào.
                </div>
            ) : (
                <div className="relative group/slider">
                    <Swiper
                        modules={[Autoplay, Navigation]}
                        spaceBetween={16}
                        slidesPerView={1}
                        breakpoints={{
                            480: { slidesPerView: 2, spaceBetween: 16 },
                            768: { slidesPerView: 3, spaceBetween: 16 },
                            1024: { slidesPerView: 4, spaceBetween: 16 },
                            1280: { slidesPerView: 5, spaceBetween: 16 },
                        }}
                        autoplay={{
                            delay: 4000,
                            disableOnInteraction: false,
                        }}
                        navigation={{
                            prevEl: ".deal-swiper-button-prev",
                            nextEl: ".deal-swiper-button-next",
                        }}
                        className="py-1"
                    >
                        {dealsList.map((item, index) => (
                            <SwiperSlide key={item.id || index} className="!h-auto">
                                <DealProductCard {...item} />
                            </SwiperSlide>
                        ))}
                    </Swiper>

                    {/* Custom Navigation Arrows */}
                    <button
                        className="deal-swiper-button-prev absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg border border-gray-100 opacity-80 group-hover/slider:opacity-100 transition-all cursor-pointer disabled:opacity-0 disabled:cursor-auto"
                        aria-label="Previous Slide"
                    >
                        <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button
                        className="deal-swiper-button-next absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg border border-gray-100 opacity-80 group-hover/slider:opacity-100 transition-all cursor-pointer disabled:opacity-0 disabled:cursor-auto"
                        aria-label="Next Slide"
                    >
                        <ChevronRight className="w-6 h-6" />
                    </button>
                </div>
            )}
        </div>
    );
}

export default DealProduct;
