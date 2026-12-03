import { Link } from "react-router-dom";
import { AlertTriangle, ChevronRight } from "lucide-react";
import pcImg from "../../../assets/images/products/pc.jpg";
import { getProductPath } from "../../../services/productService";
import type { BuilderProduct } from "../../../types/builder";

interface ModalCardProps {
    product?: BuilderProduct;
    image?: string;
    saleFrame?: string;
    title?: string;
    warranty?: string;
    stockStatus?: string;
    productCode?: string;
    price?: string;
    marketPrice?: string;
    discountPercent?: string;
    incompatibilityReason?: string | null;
    onSelect?: () => void;
}

function ModalCard({
    product,
    image,
    saleFrame,
    title,
    warranty,
    stockStatus,
    productCode,
    price,
    marketPrice,
    discountPercent,
    incompatibilityReason,
    onSelect,
}: ModalCardProps) {
    const displayImage = product?.image || image || pcImg;
    const displaySaleFrame = product?.saleFrame || saleFrame;
    const displayTitle = product?.title || title || "Sản phẩm chưa cập nhật tên";
    const displayWarranty = product?.warranty || warranty || "36 tháng";
    const displayStockStatus = product?.stockStatus || stockStatus || "Còn hàng";
    const displayProductCode = product?.productCode || productCode || "—";
    const displayPrice = product
        ? `${product.price.toLocaleString("vi-VN")} đ`
        : price || "0 đ";
    const displayMarketPrice = product?.marketPrice
        ? `${product.marketPrice.toLocaleString("vi-VN")} đ`
        : marketPrice;
    const displayDiscountPercent = product?.discountPercent || discountPercent;
    const productDetailUrl = product ? getProductPath({ id: product.id, slug: product.slug }) : "#";

    const stockQty = product?.stockQuantity;
    const isOutOfStock = stockQty === 0 || displayStockStatus === "Hết hàng";

    return (
        <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-3.5 px-4 transition-colors ${
                isOutOfStock
                    ? "bg-slate-50/80 opacity-75"
                    : incompatibilityReason
                      ? "bg-red-50/35"
                      : "bg-white hover:bg-slate-50/50"
            }`}
        >
            <div className="flex items-start gap-3.5 flex-1 min-w-0">
                {/* Product Image & Sale Frame */}
                <Link
                    to={productDetailUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative block w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-md border border-slate-200 bg-white p-1.5 overflow-hidden group"
                >
                    <img
                        src={displayImage}
                        alt={displayTitle}
                        onError={(e) => {
                            const target = e.currentTarget;
                            if (target.src !== pcImg) target.src = pcImg;
                        }}
                        className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    {displaySaleFrame && (
                        <img
                            src={displaySaleFrame}
                            alt=""
                            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                        />
                    )}
                </Link>

                {/* Product Info */}
                <div className="flex-1 min-w-0 space-y-1.5">
                    <Link
                        to={productDetailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-900 font-semibold text-sm leading-snug hover:text-blue-700 transition-colors line-clamp-2 block"
                    >
                        {displayTitle}
                    </Link>

                    {incompatibilityReason && (
                        <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 font-medium">
                            <AlertTriangle size={13} className="shrink-0 text-red-600" />
                            <span>{incompatibilityReason}</span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>
                            Mã SP:{" "}
                            <span className="font-medium text-slate-700 tabular-nums">
                                {displayProductCode}
                            </span>
                        </span>
                        <span className="text-slate-300">•</span>
                        <span>
                            Bảo hành: <span className="text-slate-700">{displayWarranty}</span>
                        </span>
                        <span className="text-slate-300">•</span>
                        <span>
                            {isOutOfStock ? (
                                <span className="text-red-600 font-medium">Hết hàng</span>
                            ) : (
                                <span className="text-emerald-700 font-medium tabular-nums">
                                    Còn hàng{stockQty !== undefined ? ` (tồn: ${stockQty})` : ""}
                                </span>
                            )}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-2 pt-0.5 tabular-nums">
                        <span className="text-base font-bold text-slate-900">
                            {displayPrice}
                        </span>
                        {displayMarketPrice && (
                            <span className="text-slate-400 line-through text-xs">
                                {displayMarketPrice}
                            </span>
                        )}
                        {displayDiscountPercent && (
                            <span className="text-red-700 bg-red-50 border border-red-200 text-[11px] font-semibold px-1.5 py-0.5 rounded-md">
                                {displayDiscountPercent}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* Action Button */}
            <button
                type="button"
                disabled={isOutOfStock}
                onClick={onSelect}
                className={`shrink-0 inline-flex items-center justify-center gap-1 text-[13px] font-medium px-3.5 py-2 rounded-md transition-all ${
                    isOutOfStock
                        ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                        : incompatibilityReason
                          ? "bg-amber-600 hover:bg-amber-700 active:translate-y-px text-white cursor-pointer"
                          : "bg-slate-900 hover:bg-slate-800 active:translate-y-px text-white cursor-pointer"
                }`}
            >
                <span>
                    {isOutOfStock
                        ? "Hết hàng"
                        : incompatibilityReason
                          ? "Vẫn chọn"
                          : "Chọn linh kiện"}
                </span>
                {!isOutOfStock && <ChevronRight className="w-4 h-4" />}
            </button>
        </div>
    );
}

export default ModalCard;
