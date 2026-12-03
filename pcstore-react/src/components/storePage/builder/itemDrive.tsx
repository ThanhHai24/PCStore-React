import { AlertTriangle, Plus, Tag } from "lucide-react";
import SelectedItem from "./selectedItem";
import type { BuilderProduct } from "../../../types/builder";

interface ItemDriveProps {
    index: number;
    title: string;
    description: string;
    specialOffer?: string;
    selectedProduct?: BuilderProduct;
    quantity?: number;
    maxQuantity?: number;
    issues?: string[];
    onOpenModal?: () => void;
    onUpdateQuantity?: (qty: number) => void;
    onRemoveItem?: () => void;
}

function ItemDrive({
    index,
    title,
    description,
    specialOffer,
    selectedProduct,
    quantity = 1,
    maxQuantity = 99,
    issues = [],
    onOpenModal,
    onUpdateQuantity,
    onRemoveItem,
}: ItemDriveProps) {
    const hasIssues = issues.length > 0;
    const slotNumber = String(index).padStart(2, "0");

    return (
        <div
            className={`builder-print-row flex flex-col md:flex-row border-b border-slate-200 last:border-b-0 transition-colors ${
                hasIssues
                    ? "bg-red-50/40"
                    : index % 2 === 0
                      ? "bg-white"
                      : "bg-slate-50/40"
            }`}
        >
            {/* Slot Label Column */}
            <div className="w-full md:w-[232px] px-4 py-3 md:border-r border-b md:border-b-0 border-slate-200/80 shrink-0 flex flex-row md:flex-col items-center md:items-start justify-between md:justify-center gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 tabular-nums shrink-0">
                        {slotNumber}
                    </span>
                    <h3 className="text-[13.5px] font-semibold text-slate-900 leading-snug">
                        {title}
                    </h3>
                </div>

                {specialOffer && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md shrink-0 print:hidden">
                        <Tag size={11} className="shrink-0 text-amber-600" />
                        <span>{specialOffer}</span>
                    </span>
                )}
            </div>

            {/* Slot Content Column */}
            <div className="flex-1 px-4 py-3 flex flex-col justify-center gap-2 min-w-0">
                {selectedProduct ? (
                    <SelectedItem
                        product={selectedProduct}
                        quantity={quantity}
                        maxQuantity={maxQuantity}
                        onQuantityChange={onUpdateQuantity}
                        onChangeProduct={onOpenModal}
                        onRemove={onRemoveItem}
                    />
                ) : (
                    <div className="flex items-center justify-between gap-3">
                        <button
                            type="button"
                            onClick={onOpenModal}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 active:translate-y-px text-slate-800 text-[13px] font-medium px-3 py-1.5 cursor-pointer transition-all print:hidden"
                        >
                            <Plus size={15} className="text-slate-600 shrink-0" />
                            <span>{description}</span>
                        </button>
                        <span className="hidden print:inline text-xs text-slate-400 italic">
                            Chưa chọn linh kiện
                        </span>
                    </div>
                )}

                {hasIssues && (
                    <div className="flex items-start gap-1.5 text-xs text-red-700 bg-red-50 border border-red-200/80 rounded-md px-2.5 py-1.5">
                        <AlertTriangle size={14} className="text-red-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 leading-snug">
                            {issues.map((msg, idx) => (
                                <p key={idx}>{msg}</p>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default ItemDrive;
