import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import type { Product } from '../../../types/product';
import { getProductById, formatProductToDetail } from '../../../services/productService';
import { categoryService } from '../../../services/categoryService';
import { useCart } from '../../../context/CartContext';
import { Scale, ArrowLeftRight } from 'lucide-react';
import CompareProductCard from '../../../components/storePage/compare/compareProductCard';
import CompareVsBadge from '../../../components/storePage/compare/compareVsBadge';
import CompareTable from '../../../components/storePage/compare/compareTable';

export const ProductCompare: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const { addToCart } = useCart();

    const id1Param = searchParams.get('id1');
    const id2Param = searchParams.get('id2');

    const [product1, setProduct1] = useState<Product | null>(null);
    const [product2, setProduct2] = useState<Product | null>(null);
    const [loading1, setLoading1] = useState<boolean>(false);
    const [loading2, setLoading2] = useState<boolean>(false);
    const [categoryMap, setCategoryMap] = useState<Map<number, string>>(() => new Map());

    // Load category names to display and match product categories
    useEffect(() => {
        let cancelled = false;
        categoryService
            .getCategories()
            .then((res) => {
                if (cancelled || !res?.content) return;
                const map = new Map<number, string>();
                res.content.forEach((cat) => map.set(cat.id, cat.name));
                setCategoryMap(map);
            })
            .catch(() => {
                // Ignore category fetch errors
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // Enrich loaded products with category name once categories are fetched
    useEffect(() => {
        if (categoryMap.size === 0) return;
        setProduct1((prev) =>
            prev?.primaryCategoryId && categoryMap.has(prev.primaryCategoryId)
                ? { ...prev, categoryName: categoryMap.get(prev.primaryCategoryId) }
                : prev
        );
        setProduct2((prev) =>
            prev?.primaryCategoryId && categoryMap.has(prev.primaryCategoryId)
                ? { ...prev, categoryName: categoryMap.get(prev.primaryCategoryId) }
                : prev
        );
    }, [categoryMap]);

    // Load product 1 from backend API
    useEffect(() => {
        if (!id1Param) {
            setProduct1(null);
            return;
        }
        let cancelled = false;
        setLoading1(true);
        getProductById(id1Param)
            .then((res) => {
                if (!cancelled) {
                    const catName = res.primaryCategoryId ? categoryMap.get(res.primaryCategoryId) : undefined;
                    setProduct1(formatProductToDetail(res, catName));
                }
            })
            .catch(() => {
                if (!cancelled) setProduct1(null);
            })
            .finally(() => {
                if (!cancelled) setLoading1(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id1Param]);

    // Load product 2 from backend API
    useEffect(() => {
        if (!id2Param) {
            setProduct2(null);
            return;
        }
        let cancelled = false;
        setLoading2(true);
        getProductById(id2Param)
            .then((res) => {
                if (!cancelled) {
                    const catName = res.primaryCategoryId ? categoryMap.get(res.primaryCategoryId) : undefined;
                    setProduct2(formatProductToDetail(res, catName));
                }
            })
            .catch(() => {
                if (!cancelled) setProduct2(null);
            })
            .finally(() => {
                if (!cancelled) setLoading2(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id2Param]);

    const updateUrlParams = (p1: Product | null, p2: Product | null) => {
        const params: { id1?: string; id2?: string } = {};
        if (p1) params.id1 = p1.id;
        if (p2) params.id2 = p2.id;
        setSearchParams(params);
    };

    const handleSelectProduct1 = (prod: Product) => {
        setProduct1(prod);
        updateUrlParams(prod, product2);
    };

    const handleSelectProduct2 = (prod: Product) => {
        setProduct2(prod);
        updateUrlParams(product1, prod);
    };

    const handleClearProduct1 = () => {
        setProduct1(null);
        updateUrlParams(null, product2);
    };

    const handleClearProduct2 = () => {
        setProduct2(null);
        updateUrlParams(product1, null);
    };

    const handleSwapProducts = () => {
        const temp = product1;
        setProduct1(product2);
        setProduct2(temp);
        updateUrlParams(product2, temp);
    };

    return (
        <div className="max-w-[1250px] mx-auto px-4 py-6 space-y-6">
            {/* Breadcrumb */}
            <nav className="text-xs text-gray-500 flex items-center space-x-1.5">
                <Link to="/" className="hover:text-blue-600 font-medium">Trang chủ</Link>
                <span>&gt;</span>
                <span className="text-gray-800 font-bold uppercase">SO SÁNH SẢN PHẨM</span>
            </nav>

            {/* Page Title Header */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-lg sm:text-xl font-black text-gray-900 flex items-center space-x-2">
                        <Scale className="w-6 h-6 text-blue-600" />
                        <span>So Sánh Cấu Hình & Thông Số Kỹ Thuật</span>
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                        Nhập tên để chọn 2 sản phẩm từ hệ thống (ưu tiên gợi ý sản phẩm cùng loại) và đối chiếu thông số kỹ thuật chi tiết.
                    </p>
                </div>

                <Link
                    to="/products"
                    className="text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 px-4 py-2 rounded-xl font-bold transition-colors w-fit flex items-center space-x-1.5"
                >
                    <ArrowLeftRight className="w-4 h-4" />
                    <span>Chọn sản phẩm khác</span>
                </Link>
            </div>

            {/* Comparison Grid Header Cards */}
            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200 shadow-sm overflow-visible">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-stretch border-b border-gray-200 pb-6">
                    {/* Product 1 Slot */}
                    <div className="md:col-span-5 flex flex-col">
                        <CompareProductCard
                            slotNumber={1}
                            product={product1}
                            compareWithProduct={product2}
                            categoryMap={categoryMap}
                            loading={loading1}
                            onSelectProduct={handleSelectProduct1}
                            onClearProduct={handleClearProduct1}
                            onAddToCart={(p) => addToCart(p, 1)}
                        />
                    </div>

                    {/* Center VS Swap Badge */}
                    <div className="md:col-span-2 flex flex-col justify-center">
                        <CompareVsBadge
                            onSwap={handleSwapProducts}
                            disabled={!product1 && !product2}
                        />
                    </div>

                    {/* Product 2 Slot */}
                    <div className="md:col-span-5 flex flex-col">
                        <CompareProductCard
                            slotNumber={2}
                            product={product2}
                            compareWithProduct={product1}
                            categoryMap={categoryMap}
                            loading={loading2}
                            onSelectProduct={handleSelectProduct2}
                            onClearProduct={handleClearProduct2}
                            onAddToCart={(p) => addToCart(p, 1)}
                        />
                    </div>
                </div>

                {/* Detailed Side-by-Side Specs Table */}
                <CompareTable product1={product1} product2={product2} />
            </div>
        </div>
    );
};

export default ProductCompare;
