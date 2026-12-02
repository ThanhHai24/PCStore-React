import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Thumbs, FreeMode, Keyboard, A11y } from 'swiper/modules';
import type { Swiper as SwiperType } from 'swiper';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';

import 'swiper/css';
import 'swiper/css/thumbs';
import 'swiper/css/free-mode';

export interface ProductImageGalleryProps {
    /** Chuỗi URL ảnh phân tách bằng dấu chấm phẩy (;) */
    imageUrl?: string | null;
    /** Danh sách URL ảnh đã tách sẵn (tuỳ chọn) */
    images?: string[];
    /** Tên sản phẩm dùng cho alt và accessibility */
    title: string;
    /** Tuỳ chọn className cho container ngoài */
    className?: string;
}

function parseProductImages(
    imageUrl?: string | null,
    images?: string[]
): string[] {
    if (typeof imageUrl === 'string') {
        return imageUrl
            .split(';')
            .map((url) => url.trim())
            .filter(Boolean);
    }

    if (Array.isArray(images)) {
        return images
            .flatMap((entry) => (typeof entry === 'string' ? entry.split(';') : []))
            .map((url) => url.trim())
            .filter(Boolean);
    }

    return [];
}

const ImageFallback: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
    <div
        className={`w-full h-full flex items-center justify-center bg-slate-50 border border-slate-200 rounded-md ${
            compact ? '' : 'min-h-full'
        }`}
        aria-hidden="true"
    >
        <ImageOff
            className={compact ? 'w-5 h-5 text-slate-300' : 'w-12 h-12 text-slate-300'}
            strokeWidth={1.5}
        />
    </div>
);

interface ProductImageGalleryInnerProps {
    parsedImages: string[];
    title: string;
    className: string;
}

const ProductImageGalleryInner: React.FC<ProductImageGalleryInnerProps> = ({
    parsedImages,
    title,
    className,
}) => {
    const [activeIndex, setActiveIndex] = useState(0);
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
    const [mainSwiper, setMainSwiper] = useState<SwiperType | null>(null);
    const [thumbsSwiper, setThumbsSwiper] = useState<SwiperType | null>(null);

    // Lightbox state
    const [isLightboxOpen, setIsLightboxOpen] = useState(false);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    const [lightboxSwiper, setLightboxSwiper] = useState<SwiperType | null>(null);
    const [lightboxThumbsSwiper, setLightboxThumbsSwiper] = useState<SwiperType | null>(null);

    // Phân biệt thao tác click và kéo/vuốt để không mở nhầm Lightbox khi drag
    const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

    // Đảm bảo thumbnail đang chọn luôn nằm gọn trong vùng nhìn thấy
    useEffect(() => {
        if (thumbsSwiper && !thumbsSwiper.destroyed && parsedImages.length > 1) {
            thumbsSwiper.slideTo(activeIndex);
        }
    }, [activeIndex, thumbsSwiper, parsedImages.length]);

    useEffect(() => {
        if (
            isLightboxOpen &&
            lightboxThumbsSwiper &&
            !lightboxThumbsSwiper.destroyed &&
            parsedImages.length > 1
        ) {
            lightboxThumbsSwiper.slideTo(lightboxIndex);
        }
    }, [isLightboxOpen, lightboxIndex, lightboxThumbsSwiper, parsedImages.length]);

    const handleImageError = useCallback((url: string) => {
        setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
    }, []);

    const closeLightbox = useCallback(() => {
        setIsLightboxOpen(false);
        setLightboxSwiper(null);
        setLightboxThumbsSwiper(null);
        if (mainSwiper && !mainSwiper.destroyed && lightboxIndex !== activeIndex) {
            mainSwiper.slideTo(lightboxIndex, 0);
            setActiveIndex(lightboxIndex);
        }
    }, [mainSwiper, lightboxIndex, activeIndex]);

    // Khóa cuộn nền & hỗ trợ phím điều hướng trong Lightbox
    useEffect(() => {
        if (!isLightboxOpen) return;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeLightbox();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                if (lightboxSwiper && !lightboxSwiper.destroyed) {
                    lightboxSwiper.slidePrev();
                }
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                if (lightboxSwiper && !lightboxSwiper.destroyed) {
                    lightboxSwiper.slideNext();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isLightboxOpen, lightboxSwiper, closeLightbox]);

    const handleSlidePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        pointerStartRef.current = { x: e.clientX, y: e.clientY };
    };

    const handleSlideClick = (e: React.MouseEvent<HTMLDivElement>, idx: number, url: string) => {
        if (failedUrls[url]) return;

        const start = pointerStartRef.current;
        pointerStartRef.current = null;
        if (start) {
            const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);
            if (distance > 6) {
                return;
            }
        }

        setLightboxIndex(idx);
        setIsLightboxOpen(true);
    };

    const total = parsedImages.length;
    const hasMultiple = total > 1;
    const isFirst = activeIndex <= 0;
    const isLast = activeIndex >= total - 1;

    // Trạng thái rỗng: hiển thị khung placeholder tối giản
    if (total === 0) {
        return (
            <div className={`w-full ${className}`}>
                <div className="aspect-[4/3] w-full bg-slate-50 border border-slate-200 rounded-md flex items-center justify-center">
                    <ImageOff className="w-12 h-12 text-slate-300" strokeWidth={1.5} />
                </div>
            </div>
        );
    }

    return (
        <div className={`w-full select-none ${className}`}>
            {/* Khung ảnh chính (Main Swiper Stage) */}
            <div className="relative w-full aspect-[4/3] bg-white border border-slate-200 rounded-md overflow-hidden group">
                <Swiper
                    modules={[Thumbs, Keyboard, A11y]}
                    autoplay={false}
                    loop={false}
                    grabCursor={hasMultiple}
                    simulateTouch={true}
                    touchEventsTarget="container"
                    allowTouchMove={hasMultiple}
                    keyboard={{ enabled: !isLightboxOpen, onlyInViewport: true }}
                    thumbs={{
                        swiper:
                            thumbsSwiper && !thumbsSwiper.destroyed ? thumbsSwiper : null,
                    }}
                    onSwiper={setMainSwiper}
                    onSlideChange={(swiper) => setActiveIndex(swiper.activeIndex)}
                    className="w-full h-full"
                >
                    {parsedImages.map((url, idx) => {
                        const isFailed = Boolean(failedUrls[url]);
                        return (
                            <SwiperSlide
                                key={`${url}-${idx}`}
                                className="!flex items-center justify-center w-full h-full p-4 sm:p-6 bg-white"
                            >
                                <div
                                    role={isFailed ? undefined : 'button'}
                                    tabIndex={isFailed ? -1 : 0}
                                    aria-label={
                                        isFailed
                                            ? undefined
                                            : `Xem ảnh phóng to ${idx + 1}/${total} của ${title}`
                                    }
                                    onPointerDown={handleSlidePointerDown}
                                    onClick={(e) => handleSlideClick(e, idx, url)}
                                    onKeyDown={(e) => {
                                        if (!isFailed && (e.key === 'Enter' || e.key === ' ')) {
                                            e.preventDefault();
                                            setLightboxIndex(idx);
                                            setIsLightboxOpen(true);
                                        }
                                    }}
                                    className={`w-full h-full flex items-center justify-center focus:outline-none ${
                                        isFailed ? 'cursor-default' : 'cursor-zoom-in'
                                    }`}
                                >
                                    {isFailed ? (
                                        <ImageFallback />
                                    ) : (
                                        <img
                                            src={url}
                                            alt={`${title} - Ảnh ${idx + 1}`}
                                            draggable={false}
                                            loading={idx === 0 ? 'eager' : 'lazy'}
                                            onError={() => handleImageError(url)}
                                            className="w-full h-full object-contain"
                                        />
                                    )}
                                </div>
                            </SwiperSlide>
                        );
                    })}
                </Swiper>

                {/* Nút điều hướng hai cạnh (chỉ hiển thị khi có từ 2 ảnh trở lên) */}
                {hasMultiple && (
                    <>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                mainSwiper?.slidePrev();
                            }}
                            disabled={isFirst}
                            aria-label="Ảnh trước"
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-md bg-white/90 hover:bg-white border border-slate-200 text-slate-700 hover:text-slate-900 flex items-center justify-center transition-opacity opacity-50 group-hover:opacity-100 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <ChevronLeft className="w-5 h-5" />
                        </button>

                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                mainSwiper?.slideNext();
                            }}
                            disabled={isLast}
                            aria-label="Ảnh tiếp theo"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-md bg-white/90 hover:bg-white border border-slate-200 text-slate-700 hover:text-slate-900 flex items-center justify-center transition-opacity opacity-50 group-hover:opacity-100 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <ChevronRight className="w-5 h-5" />
                        </button>

                        {/* Chỉ số trang tối giản ở góc dưới bên phải */}
                        <div
                            className="absolute bottom-3 right-3 z-10 text-xs font-medium text-slate-600 bg-white/90 px-2 py-0.5 rounded-md border border-slate-200 tabular-nums pointer-events-none"
                            aria-live="polite"
                        >
                            {activeIndex + 1} / {total}
                        </div>
                    </>
                )}
            </div>

            {/* Dải Thumbnail đồng bộ bên dưới (Thumbs Swiper) */}
            {hasMultiple && (
                <div className="mt-3 w-full">
                    <Swiper
                        modules={[FreeMode, Thumbs]}
                        onSwiper={setThumbsSwiper}
                        autoplay={false}
                        loop={false}
                        spaceBetween={8}
                        slidesPerView="auto"
                        freeMode={true}
                        watchSlidesProgress={true}
                        slideToClickedSlide={true}
                        grabCursor={true}
                        simulateTouch={true}
                        touchEventsTarget="container"
                        className="w-full"
                    >
                        {parsedImages.map((url, idx) => {
                            const isActive = idx === activeIndex;
                            const isFailed = Boolean(failedUrls[url]);

                            return (
                                <SwiperSlide
                                    key={`thumb-${url}-${idx}`}
                                    className="!w-16 !h-16 sm:!w-20 sm:!h-20 shrink-0"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveIndex(idx);
                                            if (mainSwiper && !mainSwiper.destroyed) {
                                                mainSwiper.slideTo(idx);
                                            }
                                        }}
                                        aria-label={`Chọn ảnh ${idx + 1}`}
                                        aria-current={isActive ? 'true' : undefined}
                                        className={`w-full h-full rounded-md bg-white p-1.5 flex items-center justify-center cursor-pointer transition-colors overflow-hidden focus:outline-none ${
                                            isActive
                                                ? 'border-2 border-slate-900 opacity-100'
                                                : 'border border-slate-200 opacity-70 hover:opacity-100 hover:border-slate-400'
                                        }`}
                                    >
                                        {isFailed ? (
                                            <ImageFallback compact />
                                        ) : (
                                            <img
                                                src={url}
                                                alt={`${title} - Ảnh nhỏ ${idx + 1}`}
                                                draggable={false}
                                                loading="lazy"
                                                onError={() => handleImageError(url)}
                                                className="w-full h-full object-contain"
                                            />
                                        )}
                                    </button>
                                </SwiperSlide>
                            );
                        })}
                    </Swiper>
                </div>
            )}

            {/* Lightbox Modal */}
            {isLightboxOpen &&
                createPortal(
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Xem ảnh sản phẩm ${title}`}
                        className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col justify-between p-4 sm:p-6 select-none"
                        onClick={closeLightbox}
                    >
                        {/* Thanh trên cùng: chỉ số ảnh + nút đóng */}
                        <div
                            className="flex items-center justify-between w-full max-w-6xl mx-auto shrink-0"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <span className="text-xs font-medium text-slate-200 bg-slate-900/80 border border-slate-700 px-2.5 py-1 rounded-md tabular-nums">
                                {lightboxIndex + 1} / {total}
                            </span>

                            <button
                                type="button"
                                onClick={closeLightbox}
                                aria-label="Đóng xem ảnh"
                                className="w-9 h-9 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Khu vực ảnh lớn Lightbox */}
                        <div
                            className="relative flex-1 min-h-0 w-full max-w-6xl mx-auto my-4 flex items-center justify-center"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <Swiper
                                modules={[Thumbs, A11y]}
                                initialSlide={lightboxIndex}
                                autoplay={false}
                                loop={false}
                                grabCursor={hasMultiple}
                                simulateTouch={true}
                                touchEventsTarget="container"
                                allowTouchMove={hasMultiple}
                                thumbs={{
                                    swiper:
                                        lightboxThumbsSwiper && !lightboxThumbsSwiper.destroyed
                                            ? lightboxThumbsSwiper
                                            : null,
                                }}
                                onSwiper={setLightboxSwiper}
                                onSlideChange={(swiper) => setLightboxIndex(swiper.activeIndex)}
                                className="w-full h-full"
                            >
                                {parsedImages.map((url, idx) => {
                                    const isFailed = Boolean(failedUrls[url]);
                                    return (
                                        <SwiperSlide
                                            key={`lightbox-${url}-${idx}`}
                                            className="!flex items-center justify-center w-full h-full px-10 sm:px-14"
                                        >
                                            {isFailed ? (
                                                <div className="w-64 h-48">
                                                    <ImageFallback />
                                                </div>
                                            ) : (
                                                <img
                                                    src={url}
                                                    alt={`${title} - Ảnh phóng to ${idx + 1}`}
                                                    draggable={false}
                                                    onError={() => handleImageError(url)}
                                                    className="max-h-[80vh] max-w-full object-contain rounded-md"
                                                />
                                            )}
                                        </SwiperSlide>
                                    );
                                })}
                            </Swiper>

                            {hasMultiple && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => lightboxSwiper?.slidePrev()}
                                        disabled={lightboxIndex <= 0}
                                        aria-label="Ảnh trước"
                                        className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white flex items-center justify-center transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        <ChevronLeft className="w-5 h-5" />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => lightboxSwiper?.slideNext()}
                                        disabled={lightboxIndex >= total - 1}
                                        aria-label="Ảnh tiếp theo"
                                        className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white flex items-center justify-center transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        <ChevronRight className="w-5 h-5" />
                                    </button>
                                </>
                            )}
                        </div>

                        {/* Dải Thumbnail trong Lightbox */}
                        {hasMultiple && (
                            <div
                                className="w-full max-w-4xl mx-auto shrink-0"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <Swiper
                                    modules={[FreeMode, Thumbs]}
                                    onSwiper={setLightboxThumbsSwiper}
                                    initialSlide={lightboxIndex}
                                    autoplay={false}
                                    loop={false}
                                    spaceBetween={8}
                                    slidesPerView="auto"
                                    freeMode={true}
                                    watchSlidesProgress={true}
                                    slideToClickedSlide={true}
                                    grabCursor={true}
                                    simulateTouch={true}
                                    touchEventsTarget="container"
                                    className="w-full"
                                >
                                    {parsedImages.map((url, idx) => {
                                        const isActive = idx === lightboxIndex;
                                        const isFailed = Boolean(failedUrls[url]);

                                        return (
                                            <SwiperSlide
                                                key={`lightbox-thumb-${url}-${idx}`}
                                                className="!w-16 !h-16 shrink-0"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setLightboxIndex(idx);
                                                        if (lightboxSwiper && !lightboxSwiper.destroyed) {
                                                            lightboxSwiper.slideTo(idx);
                                                        }
                                                    }}
                                                    aria-label={`Chọn ảnh ${idx + 1}`}
                                                    aria-current={isActive ? 'true' : undefined}
                                                    className={`w-full h-full rounded-md bg-white p-1 flex items-center justify-center cursor-pointer transition-opacity overflow-hidden focus:outline-none ${
                                                        isActive
                                                            ? 'border-2 border-white opacity-100'
                                                            : 'border border-slate-700 opacity-55 hover:opacity-100'
                                                    }`}
                                                >
                                                    {isFailed ? (
                                                        <ImageFallback compact />
                                                    ) : (
                                                        <img
                                                            src={url}
                                                            alt={`${title} - Ảnh nhỏ ${idx + 1}`}
                                                            draggable={false}
                                                            loading="lazy"
                                                            onError={() => handleImageError(url)}
                                                            className="w-full h-full object-contain"
                                                        />
                                                    )}
                                                </button>
                                            </SwiperSlide>
                                        );
                                    })}
                                </Swiper>
                            </div>
                        )}
                    </div>,
                    document.body
                )}
        </div>
    );
};

export const ProductImageGallery: React.FC<ProductImageGalleryProps> = ({
    imageUrl,
    images,
    title,
    className = '',
}) => {
    const parsedImages = useMemo(
        () => parseProductImages(imageUrl, images),
        [imageUrl, images]
    );
    const imagesKey = parsedImages.join('|');

    return (
        <ProductImageGalleryInner
            key={imagesKey}
            parsedImages={parsedImages}
            title={title}
            className={className}
        />
    );
};

export default ProductImageGallery;
