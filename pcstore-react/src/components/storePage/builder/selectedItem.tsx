import { Link } from "react-router-dom";
import { SquarePen, Trash2 } from "lucide-react";
import pcImg from "../../../assets/images/products/pc.jpg";
import { getProductPath } from "../../../services/productService";
import type { BuilderProduct } from "../../../types/builder";

interface SelectedItemProps {
    product?: BuilderProduct;
    quantity?: number;
    maxQuantity?: number;
    onQuantityChange?: (qty: number) => void;
    onChangeProduct?: () => void;
    onRemove?: () => void;
}

function SelectedItem({
    product,
    quantity = 1,
    maxQuantity = 99,
    onQuantityChange,
    onChangeProduct,
    onRemove,
}: SelectedItemProps) {
    const unitPrice = product?.price ?? 0;
    const title = product?.title || "Sản phẩm chưa cập nhật tên";
    const warranty = product?.warranty || "36 tháng";
    const stockStatus = product?.stockStatus || "Còn hàng";
    const stockQuantity = product?.stockQuantity;
    const productCode = product?.productCode || "—";
    const image = product?.image || pcImg;
    const saleFrame = product?.saleFrame;
    const productDetailUrl = product ? getProductPath({ id: product.id, slug: product.slug }) : "#";
    const isOutOfStock = stockQuantity === 0 || stockStatus === "Hết hàng";

    return (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 w-full">
            {/* Left: Product Thumbnail & Details */}
            <div className="flex items-start gap-3 flex-1 min-w-0">
                <Link
                    to={productDetailUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative h-16 w-16 shrink-0 border border-slate-200 flex items-center justify-center p-1 bg-white rounded-md overflow-hidden group"
                >
                    <img
                        src={image}
                        alt={title}
                        onError={(e) => {
                            const target = e.currentTarget;
                            if (target.src !== pcImg) target.src = pcImg;
                        }}
                        className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    {saleFrame && (
                        <span className="absolute inset-0 w-full h-full leading-none pointer-events-none">
                            <img
                                src={saleFrame}
                                alt=""
                                className="w-full h-full object-contain"
                            />
                        </span>
                    )}
                </Link>

                <div className="min-w-0 flex-1 space-y-1">
                    <Link
                        to={productDetailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[13.5px] font-semibold text-slate-900 hover:text-blue-700 transition-colors leading-snug line-clamp-2 block"
                    >
                        {title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                        <span>
                            Mã SP:{" "}
                            <span className="font-medium text-slate-700 tabular-nums">
                                {productCode}
                            </span>
                        </span>
                        <span className="text-slate-300">•</span>
                        <span>
                            Bảo hành: <span className="text-slate-700">{warranty}</span>
                        </span>
                        <span className="text-slate-300">•</span>
                        <span
                            className={`font-medium tabular-nums ${
                                isOutOfStock ? "text-red-600" : "text-emerald-700"
                            }`}
                        >
                            {stockStatus}
                            {stockQuantity !== undefined ? ` (${stockQuantity})` : ""}
                        </span>
                    </div>
                </div>
            </div>

            {/* Right: Price, Quantity & Actions */}
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-[13px] font-medium text-slate-600 whitespace-nowrap">
                        {unitPrice.toLocaleString("vi-VN")} đ
                    </span>
                    <span className="text-slate-400 text-xs">×</span>
                    <div className="flex flex-col items-center">
                        <input
                            type="number"
                            min={1}
                            max={maxQuantity}
                            value={quantity}
                            aria-label={`Số lượng ${title}`}
                            onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 1;
                                const clamped = Math.max(1, Math.min(maxQuantity, val));
                                if (onQuantityChange) onQuantityChange(clamped);
                            }}
                            className="w-14 h-8 border border-slate-300 bg-white text-center text-[13px] font-semibold text-slate-900 rounded-md tabular-nums focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900/15"
                        />
                        {maxQuantity < 99 && (
                            <span
                                className="text-[10px] text-slate-500 font-medium leading-tight mt-0.5 tabular-nums print:hidden"
                                title={`Tối đa cho phép: ${maxQuantity}`}
                            >
                                Tối đa {maxQuantity}
                            </span>
                        )}
                    </div>
                    <span className="text-slate-400 text-xs">=</span>
                    <span className="text-[14px] font-semibold text-slate-900 whitespace-nowrap min-w-[96px] text-right">
                        {(unitPrice * quantity).toLocaleString("vi-VN")} đ
                    </span>
                </div>

                <div className="flex items-center gap-1.5 print:hidden">
                    <button
                        type="button"
                        title="Đổi linh kiện"
                        aria-label={`Đổi ${title}`}
                        onClick={onChangeProduct}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
                    >
                        <SquarePen size={15} />
                    </button>
                    <button
                        type="button"
                        title="Xóa linh kiện"
                        aria-label={`Xóa ${title}`}
                        onClick={onRemove}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
                    >
                        <Trash2 size={15} />
                    </button>
                </div>
            </div>
        </div>
    );
}

export default SelectedItem;
