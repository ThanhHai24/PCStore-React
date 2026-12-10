import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, Navigation, Pagination } from 'swiper/modules';
import {
    ChevronLeft,
    ChevronRight,
    Cpu,
    Gamepad2,
    Monitor,
    Briefcase,
    Sparkles,
    Tv,
    CircuitBoard,
    MemoryStick,
    HardDrive,
    Laptop,
    Loader2,
    AlertCircle,
    RefreshCw
} from 'lucide-react';
import DealProduct from '../../../components/storePage/dealProduct/dealProduct';
import BoxProductCategory, { type TabItem } from '../../../components/storePage/boxProductCategory/boxProductCategory';
import type { ProductCardProps } from '../../../components/storePage/boxProductCategory/productCard';
import type { DealProductCardProps } from '../../../components/storePage/dealProduct/dealProductCard';
import {
    getProducts,
    formatProductToCardProps,
    formatProductToDealCardProps,
} from '../../../services/productService';
import {
    recommendationService,
    mapRecommendationToCardProps,
} from '../../../services/recommendationService';
import { categoryService } from '../../../services/categoryService';
import type { ProductResponse } from '../../../types/adminProduct';
import type { CategoryTreeResponse } from '../../../types/adminCategory';
import 'swiper/css';
import 'swiper/css/navigation';
import 'swiper/css/pagination';

import banner1 from '../../../assets/images/slidebanner/1.jpg';
import banner2 from '../../../assets/images/slidebanner/2.jpg';
import banner3 from '../../../assets/images/slidebanner/3.gif';
import banner4 from '../../../assets/images/slidebanner/4.jpg';
import banner5 from '../../../assets/images/slidebanner/5.jpg';
import banner6 from '../../../assets/images/slidebanner/6.webp';
import banner7 from '../../../assets/images/slidebanner/7.jpg';
import banner8 from '../../../assets/images/slidebanner/8.jpg';
import banner9 from '../../../assets/images/slidebanner/9.jpg';
import banner10 from '../../../assets/images/slidebanner/10.jpg';
import banner11 from '../../../assets/images/slidebanner/11.jpg';

const slideBanners = [
    banner1, banner2, banner3, banner4, banner5,
    banner6, banner7, banner8, banner9, banner10, banner11
];

interface HomeCategorySection {
    id: number | string;
    title: string;
    viewAllLink: string;
    tabs: TabItem[];
    products: ProductCardProps[];
}

const isCategoryActive = (status: CategoryTreeResponse['status']): boolean =>
    status !== 0 && String(status).toUpperCase() !== 'INACTIVE';

const filterActiveCategoryTree = (nodes: CategoryTreeResponse[]): CategoryTreeResponse[] =>
    nodes
        .filter((node) => isCategoryActive(node.status))
        .map((node) => ({
            ...node,
            children: node.children ? filterActiveCategoryTree(node.children) : [],
        }));

const collectCategoryIds = (node: CategoryTreeResponse): Set<number> => {
    const ids = new Set<number>([node.id]);
    if (node.children && node.children.length > 0) {
        for (const child of node.children) {
            for (const cid of collectCategoryIds(child)) {
                ids.add(cid);
            }
        }
    }
    return ids;
};

const normalizeStr = (str: string = ''): string =>
    str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/-/g, ' ')
        .trim();

const isComponentRootCategory = (node: CategoryTreeResponse): boolean => {
    const text = normalizeStr(`${node.name} ${node.slug}`);
    return text.includes('linh kien');
};

const matchAllowedComponentSlot = (node: CategoryTreeResponse): 'cpu' | 'ram' | 'vga' | null => {
    const text = normalizeStr(`${node.name} ${node.slug}`);
    if (
        !text.includes('tan nhiet') &&
        !text.includes('cooler') &&
        !text.includes('fan') &&
        !text.includes('quat') &&
        !text.includes('keo') &&
        (/(^|[^a-z0-9])cpu([^a-z0-9]|$)/.test(text) || text.includes('vi xu ly') || text.includes('bo xu ly'))
    ) {
        return 'cpu';
    }
    if (/(^|[^a-z0-9])ram([^a-z0-9]|$)/.test(text) || text.includes('bo nho trong')) {
        return 'ram';
    }
    if (
        /(^|[^a-z0-9])vga([^a-z0-9]|$)/.test(text) ||
        /(^|[^a-z0-9])gpu([^a-z0-9]|$)/.test(text) ||
        text.includes('card do hoa') ||
        text.includes('card man hinh')
    ) {
        return 'vga';
    }
    return null;
};

const extractSelectedComponentCategories = (
    componentRoot: CategoryTreeResponse
): CategoryTreeResponse[] => {
    const picked: Partial<Record<'cpu' | 'ram' | 'vga', CategoryTreeResponse>> = {};
    const queue: CategoryTreeResponse[] = [...(componentRoot.children || [])];

    while (queue.length > 0) {
        const current = queue.shift()!;
        const slot = matchAllowedComponentSlot(current);
        if (slot && !picked[slot]) {
            picked[slot] = current;
            continue;
        }
        if (current.children && current.children.length > 0) {
            queue.push(...current.children);
        }
    }

    return (['cpu', 'ram', 'vga'] as const)
        .map((k) => picked[k])
        .filter((n): n is CategoryTreeResponse => Boolean(n));
};

const getProductCategoryIdSet = (prod: ProductResponse): Set<number> => {
    const ids = new Set<number>();
    if (prod.primaryCategoryId !== null && prod.primaryCategoryId !== undefined) {
        const num = Number(prod.primaryCategoryId);
        if (!Number.isNaN(num) && num > 0) ids.add(num);
    }
    if (Array.isArray(prod.categoryIds)) {
        for (const rawId of prod.categoryIds) {
            const num = Number(rawId);
            if (!Number.isNaN(num) && num > 0) ids.add(num);
        }
    }
    return ids;
};

export const Home: React.FC = () => {
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const [dealProducts, setDealProducts] = useState<DealProductCardProps[]>([]);
    const [trendingProducts, setTrendingProducts] = useState<ProductCardProps[]>([]);
    const [categorySections, setCategorySections] = useState<HomeCategorySection[]>([]);
    const [allProductsCount, setAllProductsCount] = useState<number>(0);

    const fetchHomeData = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            // Lấy cây danh mục, danh sách sản phẩm và sản phẩm xu hướng (trending) song song từ API
            const [treeRes, productsRes, trendingRes] = await Promise.allSettled([
                categoryService.getCategoryTree(),
                getProducts({ size: 200, sort: ['id,desc'] }),
                recommendationService.getTrendingProducts(undefined, 12),
            ]);

            if (trendingRes.status === 'fulfilled' && Array.isArray(trendingRes.value)) {
                setTrendingProducts(trendingRes.value.map(mapRecommendationToCardProps));
            } else {
                setTrendingProducts([]);
            }

            if (productsRes.status === 'rejected') {
                throw new Error(productsRes.reason?.message || 'Không thể tải danh sách sản phẩm');
            }

            const rawProducts: ProductResponse[] = (productsRes.value?.content || []).filter(
                (p) => String(p.status || '').toUpperCase() !== 'INACTIVE'
            );
            setAllProductsCount(rawProducts.length);

            // 1. Sản phẩm khuyến mãi / nổi bật (Deal)
            const dealList = rawProducts.slice(0, 10).map(formatProductToDealCardProps);
            setDealProducts(dealList);

            // 2. Xây dựng các BoxProductCategory dựa trên cây danh mục thật từ DB
            let activeTree: CategoryTreeResponse[] = [];
            if (treeRes.status === 'fulfilled' && Array.isArray(treeRes.value)) {
                activeTree = filterActiveCategoryTree(treeRes.value);
            } else {
                // Fallback sang getCategories nếu endpoint tree lỗi
                const flatRes = await categoryService.getCategories().catch(() => null);
                if (flatRes?.content) {
                    const activeFlat = flatRes.content.filter((c) => isCategoryActive(c.status));
                    activeTree = activeFlat
                        .filter((c) => !c.parentId)
                        .map((root) => ({
                            ...root,
                            children: activeFlat
                                .filter((c) => c.parentId === root.id)
                                .map((ch) => ({ ...ch, children: [] })),
                        }));
                }
            }

            // Tách riêng nhóm "Linh kiện máy tính" thành 3 box độc lập: CPU, RAM, VGA
            const displayCategoryNodes: CategoryTreeResponse[] = [];
            for (const root of activeTree) {
                if (isComponentRootCategory(root)) {
                    displayCategoryNodes.push(...extractSelectedComponentCategories(root));
                } else {
                    displayCategoryNodes.push(root);
                }
            }

            const sections: HomeCategorySection[] = [];

            const sectionCandidates = displayCategoryNodes.map((node) => {
                const branchIds = collectCategoryIds(node);
                const matched = rawProducts.filter((prod) => {
                    const prodCatIds = getProductCategoryIdSet(prod);
                    for (const cid of prodCatIds) {
                        if (branchIds.has(cid)) return true;
                    }
                    return false;
                });

                const tabs: TabItem[] = (node.children || []).slice(0, 6).map((child) => ({
                    name: child.name,
                    link: child.slug ? `/category/${child.slug}` : `/products?categoryId=${child.id}`,
                }));

                return {
                    root: node,
                    tabs,
                    matched,
                };
            });

            // Với các danh mục chưa có sản phẩm trong batch đầu, thử truy vấn trực tiếp theo categoryId
            const resolvedSections = await Promise.all(
                sectionCandidates.map(async ({ root, tabs, matched }) => {
                    let finalProducts = matched;
                    if (finalProducts.length === 0) {
                        try {
                            const directRes = await getProducts({ categoryId: root.id, size: 12, sort: ['id,desc'] });
                            finalProducts = (directRes?.content || []).filter(
                                (p) => String(p.status || '').toUpperCase() !== 'INACTIVE'
                            );
                        } catch {
                            finalProducts = [];
                        }
                    }

                    return {
                        id: root.id,
                        title: root.name,
                        viewAllLink: root.slug ? `/category/${root.slug}` : `/products?categoryId=${root.id}`,
                        tabs,
                        products: finalProducts.slice(0, 15).map(formatProductToCardProps),
                    };
                })
            );

            for (const sec of resolvedSections) {
                if (sec.products.length > 0) {
                    sections.push(sec);
                }
            }

            // Fallback: nếu có sản phẩm nhưng chưa gán vào danh mục nào trong cây
            if (sections.length === 0 && rawProducts.length > 0) {
                sections.push({
                    id: 'all-products',
                    title: 'SẢN PHẨM NỔI BẬT',
                    viewAllLink: '/products',
                    tabs: [],
                    products: rawProducts.slice(0, 15).map(formatProductToCardProps),
                });
            }

            setCategorySections(sections);
        } catch (err) {
            console.error('Lỗi khi tải dữ liệu sản phẩm trang chủ:', err);
            setError(err instanceof Error ? err.message : 'Đã có lỗi xảy ra khi kết nối máy chủ');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchHomeData();
    }, [fetchHomeData]);

    return (
        <div className="max-w-[1250px] mx-auto px-4 py-6 space-y-8">
            {/* Banner / Hero Section */}
            <section className="space-y-4">
                <div>
                    <a href="#">
                        <img
                            className="rounded-xl w-full object-cover shadow-sm"
                            src="/src/assets/images/mainbanner.webp"
                            alt="Main Banner"
                        />
                    </a>
                </div>

                {/* Swiper Slider Section */}
                <div className="relative group -mt-[50px]">
                    <Swiper
                        modules={[Autoplay, Navigation, Pagination]}
                        spaceBetween={16}
                        slidesPerView={1}
                        breakpoints={{
                            640: { slidesPerView: 2, spaceBetween: 16 },
                        }}
                        loop={true}
                        autoplay={{
                            delay: 5000,
                            disableOnInteraction: false,
                        }}
                        navigation={{
                            prevEl: '.swiper-button-prev-custom',
                            nextEl: '.swiper-button-next-custom',
                        }}
                        className="rounded-xl overflow-hidden py-1"
                    >
                        {slideBanners.map((imgSrc, index) => (
                            <SwiperSlide key={index}>
                                <a href="#" className="block overflow-hidden rounded-xl">
                                    <img
                                        className="w-full h-[150px] object-cover rounded-xl hover:scale-[1.02] transition-transform duration-300"
                                        src={imgSrc}
                                        alt={`Slide Banner ${index + 1}`}
                                    />
                                </a>
                            </SwiperSlide>
                        ))}
                    </Swiper>

                    {/* Navigation Arrows */}
                    <button
                        className="swiper-button-prev-custom absolute left-2 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg border border-gray-100 backdrop-blur-sm opacity-80 group-hover:opacity-100 transition-all cursor-pointer"
                        aria-label="Previous Slide"
                    >
                        <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button
                        className="swiper-button-next-custom absolute right-2 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg border border-gray-100 backdrop-blur-sm opacity-80 group-hover:opacity-100 transition-all cursor-pointer"
                        aria-label="Next Slide"
                    >
                        <ChevronRight className="w-6 h-6" />
                    </button>
                </div>
            </section>

            {/* Daily Deals Section (Hiển thị khi có sản phẩm deals) */}
            {dealProducts.length > 0 && <DealProduct deals={dealProducts} />}

            {/* Outstanding Categories Bar */}
            <div className="box-category-outstanding space-y-4">
                <div className="title-box flex items-center justify-between">
                    <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2 uppercase tracking-tight">
                        Danh mục nổi bật
                    </h2>
                </div>
                <div className="list-category-outstanding grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-3 p-4 bg-white rounded-2xl shadow-sm border border-gray-100">
                    {[
                        { title: 'PC Gaming', icon: <Gamepad2 className="w-6 h-6" />, href: '/category/pc-gaming' },
                        { title: 'Laptop', icon: <Laptop className="w-6 h-6 text-indigo-600" />, href: '/category/laptop' },
                        { title: 'PC Đồ Họa', icon: <Monitor className="w-6 h-6" />, href: '/category/pc-do-hoa' },
                        { title: 'PC Văn Phòng', icon: <Briefcase className="w-6 h-6" />, href: '/category/pc-van-phong' },
                        { title: 'PC AI', icon: <Sparkles className="w-6 h-6 text-amber-500" />, href: '/category/pc-ai' },
                        { title: 'CPU Vi Xử Lý', icon: <Cpu className="w-6 h-6" />, href: '/category/cpu-bo-vi-xu-ly' },
                        { title: 'VGA Card', icon: <Tv className="w-6 h-6" />, href: '/category/vga-card-do-hoa' },
                        { title: 'Mainboard', icon: <CircuitBoard className="w-6 h-6" />, href: '/category/mainboard-bo-mach-chu' },
                        { title: 'RAM Bộ Nhớ', icon: <MemoryStick className="w-6 h-6" />, href: '/category/ram-bo-nho-trong' },
                        { title: 'Ổ Cứng SSD', icon: <HardDrive className="w-6 h-6" />, href: '/category/o-cung-hdd-ssd' },
                    ].map((cat, idx) => (
                        <Link
                            key={idx}
                            to={cat.href}
                            className="group flex flex-col items-center justify-center p-3 rounded-xl hover:bg-blue-50/70 hover:border-blue-200 border border-transparent transition-all duration-300 cursor-pointer"
                        >
                            <div className="w-12 h-12 mb-2 rounded-full bg-gray-50 group-hover:bg-blue-600 group-hover:text-white text-blue-600 flex items-center justify-center transition-all duration-300 shadow-sm group-hover:scale-110 group-hover:shadow-md">
                                {cat.icon}
                            </div>
                            <span className="title text-xs font-semibold text-gray-700 group-hover:text-blue-600 text-center transition-colors line-clamp-1">
                                {cat.title}
                            </span>
                        </Link>
                    ))}
                </div>
            </div>

            {/* Trạng thái Loading / Error / Empty / Nội dung sản phẩm */}
            {loading ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-4 bg-white rounded-2xl border border-gray-100 shadow-xs">
                    <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
                    <span className="text-gray-600 text-sm font-medium">Đang tải danh sách sản phẩm từ hệ thống...</span>
                </div>
            ) : error ? (
                <div className="flex flex-col items-center justify-center py-16 px-6 bg-red-50/50 rounded-2xl border border-red-200 text-center space-y-4">
                    <AlertCircle className="w-12 h-12 text-red-500" />
                    <div>
                        <h3 className="text-lg font-bold text-gray-900">Không thể tải dữ liệu sản phẩm</h3>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">{error}</p>
                    </div>
                    <button
                        onClick={fetchHomeData}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Thử lại
                    </button>
                </div>
            ) : allProductsCount === 0 ? (
                <div className="py-20 text-center bg-white rounded-2xl border border-gray-100 p-8 shadow-xs">
                    <h3 className="text-lg font-bold text-gray-800">Chưa có sản phẩm nào trong hệ thống</h3>
                    <p className="text-sm text-gray-500 mt-1">Các sản phẩm sau khi được tạo trong trang Quản Trị sẽ tự động xuất hiện tại đây.</p>
                </div>
            ) : (
                <>
                    {/* Sản phẩm xu hướng từ API GET /api/recommendations/trending */}
                    {trendingProducts.length > 0 && (
                        <BoxProductCategory
                            title="SẢN PHẨM XU HƯỚNG"
                            tabs={[]}
                            tabContent={trendingProducts}
                            viewAllLink="/products"
                        />
                    )}
                    {categorySections.map((section) => (
                        <BoxProductCategory
                            key={section.id}
                            title={section.title}
                            tabs={section.tabs}
                            tabContent={section.products}
                            viewAllLink={section.viewAllLink}
                        />
                    ))}
                </>
            )}
        </div>
    );
};

export default Home;
