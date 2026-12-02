import React from 'react';
import { CheckCircle2, ShieldCheck, RefreshCw } from 'lucide-react';
import { ProductImageGallery } from '../../product/ProductImageGallery';

interface ProductGalleryProps {
    imageUrl?: string | null;
    images?: string[];
    title: string;
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({
    imageUrl,
    images,
    title,
}) => {
    return (
        <div className="flex flex-col gap-4 w-full">
            {/* Swiper Product Image Gallery */}
            <ProductImageGallery
                imageUrl={imageUrl}
                images={images}
                title={title}
            />

            {/* Chính sách mua hàng Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3 w-full">
                <h4 className="font-semibold text-xs text-slate-900 uppercase tracking-wide">
                    Chính sách mua hàng
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                    <div className="flex items-center space-x-2">
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Cam kết giá tốt.</span>
                    </div>
                    <div className="flex items-center space-x-2">
                        <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Sản phẩm mới 100%.</span>
                    </div>
                    <div className="flex items-center space-x-2">
                        <RefreshCw className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Lỗi 1 đổi 1 ngay lập tức.</span>
                    </div>
                    <div className="flex items-center space-x-2">
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Hỗ trợ trả góp - Thủ tục nhanh gọn.</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProductGallery;
