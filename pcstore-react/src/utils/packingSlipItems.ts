import { adminOrderService } from '../services/adminOrderService';
import { adminGoodsReceiptService } from '../services/adminGoodsReceiptService';
import { getProductById } from '../services/productService';
import type { OrderResponse } from '../types/adminOrder';
import type { OrderFulfillmentRecord } from '../types/orderFulfillment';

export interface PackingSlipRow {
    key: string;
    rowType: 'standard' | 'pc_bundle' | 'pc_component';
    indexNumber: number | null;
    productName: string;
    productCode?: string;
    quantity: number;
    serialNumber: string | null;
    componentCount?: number;
    receiptDate: string | null;
    /** Giá trị hiển thị; null với các linh kiện cấu thành bộ PC vì bán theo bộ */
    price: number | null;
}

interface ResolvedSerialMeta {
    serialNumber: string;
    productId?: number;
    receiptDate?: string | null;
}

function formatReceiptDate(raw?: string | null): string | null {
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('vi-VN');
}

/**
 * Xây dựng danh sách dòng hiển thị cho Phiếu đóng gói & Biên bản bàn giao:
 * - Sản phẩm thường: hiển thị tên sản phẩm, serial và giá.
 * - Bộ PC: dòng đầu tiên là tên bộ PC và giá trọn bộ; các dòng dưới là từng linh kiện cấu thành (không hiển thị giá).
 */
export async function buildPackingSlipRows(
    record: OrderFulfillmentRecord,
    cachedOrder?: OrderResponse | null
): Promise<PackingSlipRow[]> {
    let order: OrderResponse | null =
        cachedOrder && cachedOrder.id === record.orderId ? cachedOrder : null;

    if (!order) {
        try {
            order = await adminOrderService.getOrderById(record.orderId);
        } catch {
            order = null;
        }
    }

    if (!order || !Array.isArray(order.items) || order.items.length === 0) {
        return (record.assignedSerials || []).map((s, idx) => ({
            key: `fallback-${s.serialNumber}-${idx}`,
            rowType: 'standard',
            indexNumber: idx + 1,
            productName: s.productName,
            productCode: s.productCode,
            quantity: 1,
            serialNumber: s.serialNumber,
            receiptDate: s.receiptDate || null,
            price: s.productPrice ?? null,
        }));
    }

    const assignedBySerial = new Map(
        (record.assignedSerials || []).map((s) => [s.serialNumber.trim().toUpperCase(), s])
    );

    const rows: PackingSlipRow[] = [];
    let nextIndex = 1;

    for (const item of order.items) {
        const serialSet = new Set<string>();
        const orderedSerials: string[] = [];

        const pushSerial = (raw?: string | null) => {
            const sn = (raw || '').trim();
            if (!sn) return;
            const upper = sn.toUpperCase();
            if (!serialSet.has(upper)) {
                serialSet.add(upper);
                orderedSerials.push(sn);
            }
        };

        (item.serialNumbers || []).forEach(pushSerial);
        (record.assignedSerials || [])
            .filter((s) => s.orderItemId === item.id)
            .forEach((s) => pushSerial(s.serialNumber));

        const prodDetail = await getProductById(item.productId).catch(() => null);
        const isPcBundle =
            prodDetail?.productType === 'PC' &&
            Array.isArray(prodDetail.items) &&
            prodDetail.items.length > 0;

        if (isPcBundle && prodDetail?.items) {
            // Dòng 1: Tên bộ PC + giá trọn bộ
            const bundlePrice =
                typeof item.subtotal === 'number' && item.subtotal > 0
                    ? item.subtotal
                    : (item.unitPrice || 0) * Math.max(1, item.quantity || 1);

            rows.push({
                key: `pc-${item.id}`,
                rowType: 'pc_bundle',
                indexNumber: nextIndex++,
                productName: item.productName,
                productCode: item.productCode,
                quantity: Math.max(1, item.quantity || 1),
                serialNumber: null,
                componentCount: prodDetail.items.length,
                receiptDate: null,
                price: bundlePrice,
            });

            // Tra cứu productId thật của từng serial trong bộ PC để ghép đúng vào linh kiện cấu thành
            const resolvedSerials: ResolvedSerialMeta[] = await Promise.all(
                orderedSerials.map(async (sn) => {
                    const localEntry = assignedBySerial.get(sn.toUpperCase());
                    if (localEntry && localEntry.productId && localEntry.productId !== item.productId) {
                        return {
                            serialNumber: sn,
                            productId: localEntry.productId,
                            receiptDate: localEntry.receiptDate || null,
                        };
                    }
                    try {
                        const detail = await adminGoodsReceiptService.getSerialByNumber(sn);
                        return {
                            serialNumber: sn,
                            productId: detail?.productId,
                            receiptDate:
                                formatReceiptDate(detail?.createdDate) ||
                                localEntry?.receiptDate ||
                                null,
                        };
                    } catch {
                        return {
                            serialNumber: sn,
                            productId: localEntry?.productId,
                            receiptDate: localEntry?.receiptDate || null,
                        };
                    }
                })
            );

            const usedSerials = new Set<string>();

            // Các dòng tiếp theo: từng linh kiện cấu thành (không hiển thị giá)
            for (const comp of prodDetail.items) {
                const compQty =
                    Math.max(1, Number(comp.quantity) || 1) * Math.max(1, item.quantity || 1);
                const compName = comp.productName || `Linh kiện #${comp.productId}`;
                const compCode = comp.productCode || undefined;

                const matchedForComp = resolvedSerials.filter(
                    (s) => s.productId === comp.productId && !usedSerials.has(s.serialNumber)
                );

                if (matchedForComp.length > 0) {
                    matchedForComp.forEach((s, idx) => {
                        usedSerials.add(s.serialNumber);
                        rows.push({
                            key: `pc-${item.id}-comp-${comp.productId}-sn-${s.serialNumber}-${idx}`,
                            rowType: 'pc_component',
                            indexNumber: null,
                            productName: compName,
                            productCode: compCode,
                            quantity: 1,
                            serialNumber: s.serialNumber,
                            receiptDate: s.receiptDate || null,
                            price: null,
                        });
                    });
                }

                const remainingQty = compQty - matchedForComp.length;
                if (remainingQty > 0) {
                    rows.push({
                        key: `pc-${item.id}-comp-${comp.productId}-unassigned`,
                        rowType: 'pc_component',
                        indexNumber: null,
                        productName: compName,
                        productCode: compCode,
                        quantity: remainingQty,
                        serialNumber: null,
                        receiptDate: null,
                        price: null,
                    });
                }
            }

            // Fallback nếu có serial gắn vào đơn PC nhưng chưa khớp productId linh kiện
            const unmatchedSerials = resolvedSerials.filter((s) => !usedSerials.has(s.serialNumber));
            unmatchedSerials.forEach((s, idx) => {
                rows.push({
                    key: `pc-${item.id}-extra-${s.serialNumber}-${idx}`,
                    rowType: 'pc_component',
                    indexNumber: null,
                    productName: `Linh kiện thuộc ${item.productName}`,
                    quantity: 1,
                    serialNumber: s.serialNumber,
                    receiptDate: s.receiptDate || null,
                    price: null,
                });
            });
        } else {
            // Sản phẩm thông thường
            if (orderedSerials.length > 0) {
                const perSerialPrice =
                    orderedSerials.length === 1
                        ? typeof item.subtotal === 'number' && item.subtotal > 0
                            ? item.subtotal
                            : item.unitPrice || 0
                        : item.unitPrice || 0;

                orderedSerials.forEach((sn, idx) => {
                    const localEntry = assignedBySerial.get(sn.toUpperCase());
                    rows.push({
                        key: `std-${item.id}-sn-${sn}-${idx}`,
                        rowType: 'standard',
                        indexNumber: nextIndex++,
                        productName: item.productName,
                        productCode: item.productCode,
                        quantity: 1,
                        serialNumber: sn,
                        receiptDate: localEntry?.receiptDate || null,
                        price: perSerialPrice,
                    });
                });
            } else {
                const linePrice =
                    typeof item.subtotal === 'number' && item.subtotal > 0
                        ? item.subtotal
                        : (item.unitPrice || 0) * Math.max(1, item.quantity || 1);

                rows.push({
                    key: `std-${item.id}`,
                    rowType: 'standard',
                    indexNumber: nextIndex++,
                    productName: item.productName,
                    productCode: item.productCode,
                    quantity: Math.max(1, item.quantity || 1),
                    serialNumber: null,
                    receiptDate: null,
                    price: linePrice,
                });
            }
        }
    }

    return rows;
}
