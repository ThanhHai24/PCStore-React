import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Truck,
  RefreshCw,
  Printer,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Tag,
  MapPin,
  Calendar,
  ExternalLink,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import { AdminTable, AdminActionDropdown, type Column } from '../../../components/admin/common/table';
import {
    AdminModal,
    AdminModalFooter,
    AdminLabel,
    AdminInput,
    AdminSelect,
    AdminTextarea,
    AdminButton,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { useFormValidation, isBlank } from '../../../hooks/useFormValidation';
import { ConfirmModal, useConfirmModal } from '../../../components/admin/common/confirmModal';
import { useAuth } from '../../../context/AuthContext';
import { Can } from '../../../components/auth/Can';
import { usePermission } from '../../../hooks/usePermission';
import { PERMISSIONS } from '../../../config/rbac';
import { orderFulfillmentService } from '../../../services/orderFulfillmentService';
import { supplierReturnService } from '../../../services/supplierReturnService';
import {
    deliveryService,
    type DeliveryResponse,
    type DeliveryStatus,
} from '../../../services/deliveryService';
import type { OrderFulfillmentRecord, OrderFulfillmentStatus } from '../../../types/orderFulfillment';
import type { SupplierReturnOrder } from '../../../types/supplierReturn';
import {
    FULFILLMENT_STATUS_MAP,
    POPULAR_LOGISTICS_CARRIERS,
} from '../../../types/orderFulfillment';
import { formatVND } from '../../../utils/format';
import { formatDateTime } from '../../../utils/date';
import { buildPackingSlipRows, type PackingSlipRow } from '../../../utils/packingSlipItems';

// Format tiền VND
// Format ngày giờ
export default function HandoverList() {
    const { toast } = useToast();
    const { confirm, confirmModalProps } = useConfirmModal();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const { hasPermission } = usePermission();

    const canCreateHandover = hasPermission(PERMISSIONS.HANDOVERS_CREATE);
    const canChangeHandoverStatus = hasPermission(PERMISSIONS.HANDOVERS_STATUS);

    // Data State
    const [fulfillments, setFulfillments] = useState<OrderFulfillmentRecord[]>([]);
    const [pendingReturnOrders, setPendingReturnOrders] = useState<SupplierReturnOrder[]>([]);
    const [purchaseReturnDeliveries, setPurchaseReturnDeliveries] = useState<DeliveryResponse[]>([]);
    const [updatingDeliveryId, setUpdatingDeliveryId] = useState<number | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

    // Modal Bàn giao ĐVVC cho phiếu hoàn hàng NCC
    const [isReturnHandoverModalOpen, setIsReturnHandoverModalOpen] = useState(false);
    const [targetReturnOrder, setTargetReturnOrder] = useState<SupplierReturnOrder | null>(null);
    const [returnCarrier, setReturnCarrier] = useState('');
    const [returnTracking, setReturnTracking] = useState('');
    const [returnCarrierPhone, setReturnCarrierPhone] = useState('');
    const [returnHandoverNotes, setReturnHandoverNotes] = useState(
        'Bàn giao kiện hàng hoàn NCC và chứng từ xuất hoàn trả có chữ ký hai bên.'
    );
    const [isSubmittingReturnHandover, setIsSubmittingReturnHandover] = useState(false);

    // Active View Tab: 'waiting_handover' | 'handed_over' | 'purchase_return'
    const initialTabParam = searchParams.get('tab');
    const [activeTab, setActiveTab] = useState<'waiting_handover' | 'handed_over' | 'purchase_return'>(
        initialTabParam === 'purchase_return'
            ? 'purchase_return'
            : initialTabParam === 'handed_over'
                ? 'handed_over'
                : 'waiting_handover'
    );

    // Search & Filter states
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [carrierFilter, setCarrierFilter] = useState('ALL');
    const [typeFilter, setTypeFilter] = useState('ALL');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10);
    const [totalElements, setTotalElements] = useState<number>(0);
    const [totalPages, setTotalPages] = useState<number>(1);
    const [, setReturnTotalElements] = useState<number>(0);
    const [, setReturnTotalPages] = useState<number>(1);
    const [tabCounts, setTabCounts] = useState<{
        waitingHandover: number;
        handedOver: number;
        purchaseReturn: number;
    }>({
        waitingHandover: 0,
        handedOver: 0,
        purchaseReturn: 0,
    });

    // Modal Bàn giao ĐVVC (Giai đoạn 3 Bước 5)
    const [isHandoverModalOpen, setIsHandoverModalOpen] = useState(false);
    const [targetRecord, setTargetRecord] = useState<OrderFulfillmentRecord | null>(null);

    // Form Bàn giao ĐVVC ngoài hệ thống
    const [selectedCarrier, setSelectedCarrier] = useState('');
    const [trackingNumber, setTrackingNumber] = useState('');
    const [driverName, setDriverName] = useState('Nguyễn Văn Tuấn');
    const [driverPhone, setDriverPhone] = useState('0988.112.334');
    const [licensePlate, setLicensePlate] = useState('29C-881.92');
    const [handoverStaff, setHandoverStaff] = useState(user?.fullName || 'Lê Kho Vận (Thủ kho)');
    const [handoverNotes, setHandoverNotes] = useState('Bàn giao kiện hàng nguyên vẹn tem niêm phong kèm 01 phiếu đóng gói và chứng từ giao hàng có chữ ký hai bên.');
    const [shippingFee, setShippingFee] = useState<number>(45000);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Modal In Biên bản bàn giao
    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
    const [printRecord, setPrintRecord] = useState<OrderFulfillmentRecord | null>(null);
    const [printRows, setPrintRows] = useState<PackingSlipRow[]>([]);
    const [isLoadingPrintRows, setIsLoadingPrintRows] = useState(false);

    useEffect(() => {
        if (!isPrintModalOpen || !printRecord) {
            setPrintRows([]);
            return;
        }
        let cancelled = false;
        setIsLoadingPrintRows(true);
        buildPackingSlipRows(printRecord)
            .then((rows) => {
                if (!cancelled) setPrintRows(rows);
            })
            .finally(() => {
                if (!cancelled) setIsLoadingPrintRows(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isPrintModalOpen, printRecord]);

    // Modal Xem chi tiết lộ trình ĐVVC ngoại hệ thống
    const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
    const [trackingRecord, setTrackingRecord] = useState<OrderFulfillmentRecord | null>(null);

    // Modal Cập nhật tiến độ ĐVVC ngoài (Mô phỏng Webhook / Dispatcher)
    const [isSimulateEventModalOpen, setIsSimulateEventModalOpen] = useState(false);
    const [simEventTitle, setSimEventTitle] = useState('Kiện hàng đến bưu cục phát');
    const [simEventDesc, setSimEventDesc] = useState('Kiện hàng đã đến bưu cục phát Quận 1, chuẩn bị phân tuyến giao tới khách hàng.');
    const [simEventLocation, setSimEventLocation] = useState('Bưu cục phát Quận 1, TP. HCM');
    const [simEventStatus, setSimEventStatus] = useState<OrderFulfillmentStatus>('OUT_FOR_DELIVERY');

    /**
     * Tải tổng số lượng cho cả 3 tab (độc lập với tab đang mở, phân trang và bộ lọc)
     */
    const loadTabCounts = useCallback(async () => {
        try {
            const [counts, pendingReturnsRes] = await Promise.all([
                orderFulfillmentService.getHandoverTabCounts(),
                supplierReturnService
                    .getOrdersPage({ status: 'PENDING', page: 0, size: 100 })
                    .catch(() => ({ items: [], totalElements: 0, totalPages: 1 })),
            ]);
            setPendingReturnOrders(pendingReturnsRes.items);
            setTabCounts({
                ...counts,
                purchaseReturn: counts.purchaseReturn + pendingReturnsRes.totalElements,
            });
        } catch {
            // Giữ nguyên số lượng cũ nếu lỗi mạng tạm thời
        }
    }, []);

    /**
     * Tải dữ liệu theo từng trang từ Backend (theo tab đang mở)
     */
    const loadData = useCallback(async (isRefresh = false) => {
        if (isRefresh) setIsRefreshing(true);
        else setIsLoading(true);

        try {
            if (activeTab === 'purchase_return') {
                const backendDeliveryStatus =
                    statusFilter !== 'ALL' && statusFilter !== 'WAITING_HANDOVER'
                        ? (statusFilter as DeliveryStatus)
                        : undefined;
                const [returnDeliveryPage, pendingReturnsPage] = await Promise.all([
                    deliveryService.getDeliveries({
                        resourceType: 'PURCHASE_RETURN',
                        page: 0,
                        size: 100,
                        status: backendDeliveryStatus,
                        keyword: searchQuery.trim() || undefined,
                    }),
                    supplierReturnService
                        .getOrdersPage({
                            status: 'PENDING',
                            page: 0,
                            size: 100,
                            keyword: searchQuery.trim() || undefined,
                        })
                        .catch(() => ({ items: [], totalElements: 0, totalPages: 1 })),
                ]);
                const list = returnDeliveryPage?.content || [];
                setPurchaseReturnDeliveries(list);
                setPendingReturnOrders(pendingReturnsPage.items);
                const total = (returnDeliveryPage?.totalElements ?? list.length) + pendingReturnsPage.totalElements;
                setReturnTotalElements(total);
                setReturnTotalPages(Math.max(1, Math.ceil(total / pageSize)));
            } else if (activeTab === 'waiting_handover') {
                const pageRes = await orderFulfillmentService.getWaitingHandoverOrdersPage({
                    page: currentPage - 1,
                    size: pageSize,
                    keyword: searchQuery.trim() || undefined,
                    type: typeFilter !== 'ALL' ? (typeFilter as 'ONLINE' | 'IN_STORE') : undefined,
                    fromDate: fromDate ? `${fromDate}T00:00:00Z` : undefined,
                    toDate: toDate ? `${toDate}T23:59:59Z` : undefined,
                });
                setFulfillments(pageRes.items);
                setTotalElements(pageRes.totalElements);
                setTotalPages(pageRes.totalPages);
            } else {
                const backendDeliveryStatus =
                    statusFilter === 'HANDED_OVER_TO_CARRIER'
                        ? 'PICKED_UP'
                        : statusFilter === 'SHIPPING_IN_TRANSIT' || statusFilter === 'OUT_FOR_DELIVERY'
                            ? 'IN_TRANSIT'
                            : statusFilter === 'DELIVERED_SUCCESS' || statusFilter === 'COMPLETED'
                                ? 'DELIVERED'
                                : statusFilter === 'DELIVERY_FAILED_RETURNED'
                                    ? 'RETURNED'
                                    : undefined;
                const pageRes = await orderFulfillmentService.getDeliveriesPage({
                    page: currentPage - 1,
                    size: pageSize,
                    status: backendDeliveryStatus as DeliveryStatus | undefined,
                    carrierName: carrierFilter !== 'ALL' ? carrierFilter : undefined,
                    keyword: searchQuery.trim() || undefined,
                    fromDate: fromDate ? `${fromDate}T00:00:00Z` : undefined,
                    toDate: toDate ? `${toDate}T23:59:59Z` : undefined,
                });
                setFulfillments(pageRes.items);
                setTotalElements(pageRes.totalElements);
                setTotalPages(pageRes.totalPages);
            }
        } catch (error: any) {
            toast.error(error.message || 'Không thể tải danh sách bàn giao đơn hàng');
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [
        toast,
        activeTab,
        currentPage,
        pageSize,
        statusFilter,
        carrierFilter,
        typeFilter,
        searchQuery,
        fromDate,
        toDate,
    ]);

    const handleUpdateReturnDeliveryStatus = async (
        delivery: DeliveryResponse,
        nextStatus: DeliveryStatus
    ) => {
        setUpdatingDeliveryId(delivery.id);
        try {
            await deliveryService.updateDeliveryStatus(delivery.id, nextStatus);
            const labelMap: Record<DeliveryStatus, string> = {
                PICKED_UP: 'Đã lấy hàng',
                IN_TRANSIT: 'Đang vận chuyển',
                DELIVERED: 'Đã giao tới NCC',
                RETURNED: 'Hoàn về kho',
            };
            toast.success(
                `Đã cập nhật vận đơn ${delivery.trackingCode || `#${delivery.id}`} sang ${labelMap[nextStatus]}.`
            );
            await Promise.all([loadData(true), loadTabCounts()]);
        } catch (error: unknown) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Không thể cập nhật trạng thái vận đơn hoàn hàng NCC.'
            );
        } finally {
            setUpdatingDeliveryId(null);
        }
    };

    const returnHandoverFormRef = useRef<HTMLFormElement>(null);
    const returnHandoverValidation = useFormValidation<{ carrier: string; tracking: string }>({
        containerRef: returnHandoverFormRef,
        rules: {
            carrier: (val) => (isBlank(val) ? 'Vui lòng chọn đơn vị vận chuyển' : undefined),
            tracking: (val) => (isBlank(val) ? 'Vui lòng nhập mã vận đơn do ĐVVC cấp' : undefined),
        },
    });

    const handleOpenReturnHandoverModal = (order: SupplierReturnOrder) => {
        setTargetReturnOrder(order);
        setReturnCarrier(order.carrierName || '');
        setReturnTracking(order.trackingNumber || '');
        setReturnCarrierPhone(order.carrierPhone || '');
        setReturnHandoverNotes('Bàn giao kiện hàng hoàn NCC và chứng từ xuất hoàn trả có chữ ký hai bên.');
        returnHandoverValidation.resetErrors();
        setIsReturnHandoverModalOpen(true);
    };

    const handleReturnCarrierChange = (carrierName: string) => {
        setReturnCarrier(carrierName);
        returnHandoverValidation.clearFieldError('carrier');
        if (!carrierName) return;
        const carrierObj = POPULAR_LOGISTICS_CARRIERS.find((c) => c.name === carrierName);
        const prefix = carrierObj?.trackingPrefix || 'TRK-';
        const randomDigits = Math.floor(10000000 + Math.random() * 90000000);
        setReturnTracking(`${prefix}${randomDigits}${carrierObj?.code === 'VTP' ? 'VN' : ''}`);
        returnHandoverValidation.clearFieldError('tracking');
    };

    const handleConfirmReturnHandover = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!targetReturnOrder) return;
        if (!returnHandoverValidation.validateAll({ carrier: returnCarrier, tracking: returnTracking })) return;

        setIsSubmittingReturnHandover(true);
        try {
            const updated = await supplierReturnService.handoverToCarrier(targetReturnOrder.id, {
                carrierName: returnCarrier.trim(),
                trackingNumber: returnTracking.trim().toUpperCase(),
                carrierPhone: returnCarrierPhone.trim() || undefined,
                carrierNotes: returnHandoverNotes.trim() || undefined,
                staffName: handoverStaff,
            });
            toast.success(
                `Đã bàn giao phiếu hoàn hàng ${updated.code} cho ${returnCarrier}! Mã vận đơn: ${returnTracking.trim().toUpperCase()}.`
            );
            setIsReturnHandoverModalOpen(false);
            setTargetReturnOrder(null);
            await Promise.all([loadData(true), loadTabCounts()]);
        } catch (error: unknown) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Không thể bàn giao phiếu hoàn hàng cho ĐVVC.'
            );
        } finally {
            setIsSubmittingReturnHandover(false);
        }
    };

    type PurchaseReturnHandoverRow = {
        rowKey: string;
        kind: 'PENDING_RETURN' | 'DELIVERY';
        code: string;
        supplierName?: string;
        supplierCode?: string;
        carrierName?: string | null;
        trackingCode?: string | null;
        serialCount?: number;
        totalAmount?: number;
        status: 'WAITING_HANDOVER' | DeliveryStatus;
        timestamp?: string | null;
        timestampLabel: string;
        order?: SupplierReturnOrder;
        delivery?: DeliveryResponse;
    };

    const purchaseReturnRows = useMemo<PurchaseReturnHandoverRow[]>(() => {
        const pendingRows: PurchaseReturnHandoverRow[] = pendingReturnOrders.map((order) => ({
            rowKey: `pending-${order.id}`,
            kind: 'PENDING_RETURN',
            code: order.code,
            supplierName: order.supplierName,
            supplierCode: order.supplierCode,
            carrierName: null,
            trackingCode: null,
            serialCount: order.totalQuantity,
            totalAmount: order.totalEstimatedValue,
            status: 'WAITING_HANDOVER',
            timestamp: order.packedAt || order.createdAt,
            timestampLabel: order.packedAt ? 'Đóng gói' : 'Tạo phiếu',
            order,
        }));

        const deliveryRows: PurchaseReturnHandoverRow[] = purchaseReturnDeliveries.map((d) => ({
            rowKey: `delivery-${d.id}`,
            kind: 'DELIVERY',
            code: d.resourceCode || `PR-#${d.resourceId}`,
            carrierName: d.carrierName,
            trackingCode: d.trackingCode,
            status: d.status,
            timestamp: d.lastModifiedDate || d.createdDate,
            timestampLabel: 'Bàn giao',
            delivery: d,
        }));

        const q = searchQuery.toLowerCase().trim();
        return [...pendingRows, ...deliveryRows].filter((row) => {
            if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
            if (carrierFilter !== 'ALL' && row.carrierName !== carrierFilter) return false;
            if (fromDate && row.timestamp) {
                const rowTime = new Date(row.timestamp).getTime();
                const fromTime = new Date(`${fromDate}T00:00:00`).getTime();
                if (!isNaN(rowTime) && !isNaN(fromTime) && rowTime < fromTime) return false;
            }
            if (toDate && row.timestamp) {
                const rowTime = new Date(row.timestamp).getTime();
                const toTime = new Date(`${toDate}T23:59:59`).getTime();
                if (!isNaN(rowTime) && !isNaN(toTime) && rowTime > toTime) return false;
            }
            if (!q) return true;
            return (
                row.code.toLowerCase().includes(q) ||
                (row.supplierName || '').toLowerCase().includes(q) ||
                (row.supplierCode || '').toLowerCase().includes(q) ||
                (row.carrierName || '').toLowerCase().includes(q) ||
                (row.trackingCode || '').toLowerCase().includes(q) ||
                Boolean(row.order?.items.some((it) => it.serialNumber.toLowerCase().includes(q)))
            );
        });
    }, [pendingReturnOrders, purchaseReturnDeliveries, searchQuery, statusFilter, carrierFilter, fromDate, toDate]);

    const paginatedPurchaseReturnRows = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return purchaseReturnRows.slice(start, start + pageSize);
    }, [purchaseReturnRows, currentPage, pageSize]);

    const computedReturnTotalPages = Math.max(1, Math.ceil(purchaseReturnRows.length / pageSize));

    const renderReturnHandoverStatusIndicator = (status: 'WAITING_HANDOVER' | DeliveryStatus) => {
        const configMap: Record<'WAITING_HANDOVER' | DeliveryStatus, { label: string; dotClass: string }> = {
            WAITING_HANDOVER: { label: 'Chờ bàn giao ĐVVC', dotClass: 'bg-amber-500' },
            PICKED_UP: { label: 'Đã lấy hàng', dotClass: 'bg-amber-500' },
            IN_TRANSIT: { label: 'Đang vận chuyển', dotClass: 'bg-blue-600' },
            DELIVERED: { label: 'Đã giao tới NCC', dotClass: 'bg-emerald-600' },
            RETURNED: { label: 'Hoàn về kho', dotClass: 'bg-rose-500' },
        };
        const conf = configMap[status] || { label: status, dotClass: 'bg-slate-400' };
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${conf.dotClass}`} />
                <span>{conf.label}</span>
            </span>
        );
    };

    const purchaseReturnColumns: Column<PurchaseReturnHandoverRow>[] = [
        {
            key: 'code',
            header: 'Mã phiếu hoàn',
            render: (row) => (
                <div className="space-y-0.5">
                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {row.code}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                        {row.timestampLabel}: {formatDateTime(row.timestamp)}
                    </div>
                </div>
            ),
        },
        {
            key: 'supplier',
            header: 'Thông tin nhà cung cấp',
            render: (row) => (
                <div className="space-y-0.5 max-w-[260px]">
                    <div className="text-xs font-medium text-slate-900 truncate">
                        {row.supplierName || 'Hoàn trả nhà cung cấp'}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                        {row.supplierCode || (row.delivery ? `Vận đơn #${row.delivery.id}` : '---')}
                    </div>
                </div>
            ),
        },
        {
            key: 'carrier',
            header: 'Đơn vị vận chuyển',
            render: (row) => {
                if (!row.carrierName && !row.trackingCode) {
                    return <span className="text-xs text-slate-400">Chưa bàn giao</span>;
                }
                return (
                    <div className="space-y-1">
                        <div className="text-xs font-medium text-slate-900">
                            {row.carrierName || 'ĐVVC đối tác'}
                        </div>
                        {row.trackingCode && (
                            <div className="inline-flex items-center font-mono text-[11px] font-medium text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded-md border border-slate-200 tabular-nums">
                                {row.trackingCode}
                            </div>
                        )}
                    </div>
                );
            },
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (row) => renderReturnHandoverStatusIndicator(row.status),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (row) => {
                const delivery = row.delivery;
                const busy = delivery ? updatingDeliveryId === delivery.id : false;
                return (
                    <AdminActionDropdown
                        maxInline={3}
                        actions={[
                            {
                                key: 'handover-return',
                                label: 'Bàn giao ĐVVC',
                                icon: Truck,
                                variant: 'primary',
                                highlight: true,
                                hidden: !canCreateHandover || row.kind !== 'PENDING_RETURN' || !row.order,
                                onClick: () => row.order && handleOpenReturnHandoverModal(row.order),
                            },
                            {
                                key: 'return-in-transit',
                                label: busy ? 'Đang xử lý...' : 'Đang vận chuyển',
                                icon: Truck,
                                variant: 'primary',
                                highlight: true,
                                hidden: !canChangeHandoverStatus || !delivery || delivery.status !== 'PICKED_UP',
                                onClick: () => delivery && !busy && handleUpdateReturnDeliveryStatus(delivery, 'IN_TRANSIT'),
                            },
                            {
                                key: 'return-delivered',
                                label: busy ? 'Đang xử lý...' : 'Đã giao NCC',
                                icon: CheckCircle2,
                                variant: 'success',
                                highlight: true,
                                hidden: !canChangeHandoverStatus || !delivery || delivery.status !== 'IN_TRANSIT',
                                onClick: () => delivery && !busy && handleUpdateReturnDeliveryStatus(delivery, 'DELIVERED'),
                            },
                        ]}
                        moreActions={[
                            {
                                key: 'return-to-warehouse',
                                label: 'Hoàn về kho',
                                icon: AlertTriangle,
                                variant: 'danger',
                                hidden: !canChangeHandoverStatus || !delivery || delivery.status !== 'IN_TRANSIT',
                                onClick: () => delivery && !busy && handleUpdateReturnDeliveryStatus(delivery, 'RETURNED'),
                            },
                            {
                                key: 'open-supplier-returns',
                                label: 'Xem danh sách hoàn hàng NCC',
                                icon: ExternalLink,
                                variant: 'primary',
                                onClick: () => navigate('/admin/warehouse/supplier-returns'),
                            },
                        ]}
                    />
                );
            },
        },
    ];

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        loadTabCounts();
    }, [loadTabCounts]);

    // Lọc danh sách theo tab và các điều kiện lọc
    const filteredRecords = useMemo(() => {
        return fulfillments.filter((r) => {
            // 1. Theo Tab
            if (activeTab === 'waiting_handover') {
                if (r.fulfillmentStatus !== 'PACKED_WAITING_HANDOVER') return false;
            } else {
                const isHandedOverStage =
                    r.fulfillmentStatus === 'HANDED_OVER_TO_CARRIER' ||
                    r.fulfillmentStatus === 'SHIPPING_IN_TRANSIT' ||
                    r.fulfillmentStatus === 'OUT_FOR_DELIVERY' ||
                    r.fulfillmentStatus === 'DELIVERED_SUCCESS' ||
                    r.fulfillmentStatus === 'COMPLETED' ||
                    r.fulfillmentStatus === 'DELIVERY_FAILED_RETURNED';

                if (!isHandedOverStage) return false;

                // Bộ lọc trạng thái vận chuyển cụ thể trong tab Đã bàn giao
                if (statusFilter !== 'ALL') {
                    if (statusFilter === 'COMPLETED') {
                        if (r.fulfillmentStatus !== 'COMPLETED' && r.fulfillmentStatus !== 'DELIVERED_SUCCESS') {
                            return false;
                        }
                    } else if (statusFilter === 'HANDED_OVER_TO_CARRIER') {
                        if (r.fulfillmentStatus !== 'HANDED_OVER_TO_CARRIER' && r.fulfillmentStatus !== 'SHIPPING_IN_TRANSIT') {
                            return false;
                        }
                    } else if (r.fulfillmentStatus !== statusFilter) {
                        return false;
                    }
                }

                // Bộ lọc ĐVVC ngoài
                if (carrierFilter !== 'ALL' && r.carrierInfo?.carrierName !== carrierFilter) {
                    return false;
                }
            }

            // 2. Bộ lọc hình thức mua
            if (typeFilter !== 'ALL' && r.orderType !== typeFilter) {
                return false;
            }

            // 3. Bộ lọc tìm kiếm từ khóa
            const q = searchQuery.toLowerCase().trim();
            if (q) {
                const matchOrderCode = r.orderCode?.toLowerCase().includes(q);
                const matchCustomer = r.customerName?.toLowerCase().includes(q);
                const matchCustomerPhone = r.customerPhone?.includes(q);
                const matchRecipient = r.recipientName?.toLowerCase().includes(q);
                const matchRecipientPhone = r.recipientPhone?.includes(q);
                const matchAddress = r.address?.toLowerCase().includes(q);
                const matchTracking = r.carrierInfo?.trackingNumber?.toLowerCase().includes(q);
                const matchCarrierName = r.carrierInfo?.carrierName?.toLowerCase().includes(q);
                const matchDriverName = r.carrierInfo?.driverName?.toLowerCase().includes(q);
                const matchDriverPhone = r.carrierInfo?.driverPhone?.includes(q);
                const matchSerial = r.assignedSerials?.some((s) => s.serialNumber?.toLowerCase().includes(q));

                if (
                    !matchOrderCode &&
                    !matchCustomer &&
                    !matchCustomerPhone &&
                    !matchRecipient &&
                    !matchRecipientPhone &&
                    !matchAddress &&
                    !matchTracking &&
                    !matchCarrierName &&
                    !matchDriverName &&
                    !matchDriverPhone &&
                    !matchSerial
                ) {
                    return false;
                }
            }

            // 4. Bộ lọc khoảng ngày
            if (fromDate) {
                const recTime = new Date(r.createdAt).getTime();
                const fromTime = new Date(`${fromDate}T00:00:00`).getTime();
                if (!isNaN(recTime) && !isNaN(fromTime) && recTime < fromTime) {
                    return false;
                }
            }

            if (toDate) {
                const recTime = new Date(r.createdAt).getTime();
                const toTime = new Date(`${toDate}T23:59:59`).getTime();
                if (!isNaN(recTime) && !isNaN(toTime) && recTime > toTime) {
                    return false;
                }
            }

            return true;
        });
    }, [fulfillments, activeTab, statusFilter, carrierFilter, typeFilter, searchQuery, fromDate, toDate]);

    // Đã phân trang từ server
    const paginatedRecords = filteredRecords;

    /**
     * Mở modal bàn giao
     */
    const handleOpenHandoverModal = (record: OrderFulfillmentRecord) => {
        setTargetRecord(record);
        setSelectedCarrier('');
        setTrackingNumber('');
        setDriverName('Nguyễn Văn Tuấn (Tài xế giao vận)');
        setDriverPhone('0988.112.334');
        setLicensePlate('29C-881.92');
        setHandoverStaff(user?.fullName || record.warehouseStaffName || 'Lê Kho Vận (Thủ kho)');
        setShippingFee(45000);
        handoverValidation.resetErrors();
        setIsHandoverModalOpen(true);
    };

    const handoverFormRef = useRef<HTMLFormElement>(null);
    const handoverValidation = useFormValidation<{ selectedCarrier: string; trackingNumber: string }>({
        containerRef: handoverFormRef,
        rules: {
            selectedCarrier: (val) => (isBlank(val) ? 'Vui lòng chọn đơn vị vận chuyển' : undefined),
            trackingNumber: (val) => (isBlank(val) ? 'Vui lòng nhập mã vận đơn do ĐVVC cấp' : undefined),
        },
    });

    /**
     * Khi thay đổi ĐVVC ngoài, tự sinh mã vận đơn mẫu theo tiền tố của ĐVVC
     */
    const handleCarrierChange = (carrierName: string) => {
        setSelectedCarrier(carrierName);
        handoverValidation.clearFieldError('selectedCarrier');
        if (!carrierName) return;
        const carrierObj = POPULAR_LOGISTICS_CARRIERS.find((c) => c.name === carrierName);
        const prefix = carrierObj?.trackingPrefix || 'TRK-';
        const randomDigits = Math.floor(10000000 + Math.random() * 90000000);
        setTrackingNumber(`${prefix}${randomDigits}${carrierObj?.code === 'VTP' ? 'VN' : ''}`);
        handoverValidation.clearFieldError('trackingNumber');
    };

    /**
     * Xác nhận bàn giao đơn hàng cho ĐVVC ngoài hệ thống
     */
    const handleConfirmHandover = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!targetRecord) return;
        if (!handoverValidation.validateAll({ selectedCarrier, trackingNumber })) return;

        setIsSubmitting(true);
        try {
            const updated = await orderFulfillmentService.handoverToCarrier(targetRecord.orderId, {
                carrierName: selectedCarrier,
                trackingNumber: trackingNumber.trim().toUpperCase(),
                driverName,
                driverPhone,
                licensePlate,
                handoverStaffName: handoverStaff,
                handoverNotes,
                shippingFee,
                estimatedDeliveryDate: '1-2 ngày tới',
            });

            toast.success(
                `Bàn giao thành công đơn ${targetRecord.orderCode} cho đối tác ${selectedCarrier}! Mã vận đơn: ${trackingNumber}.`
            );
            setIsHandoverModalOpen(false);
            loadData();
            loadTabCounts();

            // Mở modal in biên bản bàn giao
            setPrintRecord(updated);
            setIsPrintModalOpen(true);
        } catch (e: any) {
            toast.error(e.message || 'Lỗi khi bàn giao đơn hàng');
        } finally {
            setIsSubmitting(false);
        }
    };

    /**
     * Thêm sự kiện lộ trình mới từ ĐVVC ngoài (Mô phỏng Webhook / Tra cứu bưu cục)
     */
    const handleAddSimulatedEvent = async () => {
        if (!trackingRecord) return;

        try {
            if (simEventStatus === 'DELIVERED_SUCCESS') {
                // Giai đoạn 4 Bước 3: Khách nhận hàng & Hoàn tất đơn -> Cập nhật serial sang SOLD!
                const updated = await orderFulfillmentService.confirmCustomerDelivery(trackingRecord.orderId, {
                    customerName: trackingRecord.recipientName,
                    inspectionPassed: true,
                    customerNotes: simEventDesc || 'Giao hàng thành công tới khách hàng.',
                    staffName: user?.fullName || 'Đơn vị vận chuyển',
                });
                toast.success(
                    `Đã cập nhật trạng thái đơn ${trackingRecord.orderCode} thành Giao thành công & toàn bộ serial đã chuyển sang ĐÃ BÁN!`
                );
                setIsSimulateEventModalOpen(false);
                setTrackingRecord(updated);
                loadData();
                loadTabCounts();
                return;
            }

            const updated = await orderFulfillmentService.addCarrierTimelineEvent(trackingRecord.orderId, {
                statusTitle: simEventTitle,
                description: simEventDesc,
                location: simEventLocation,
                fulfillmentStatus: simEventStatus,
            });

            toast.success('Đã cập nhật sự kiện mới từ hệ thống ĐVVC ngoài!');
            setIsSimulateEventModalOpen(false);
            setTrackingRecord(updated);
            loadData();
            loadTabCounts();
        } catch (e: any) {
            toast.error(e.message || 'Lỗi khi cập nhật lộ trình ĐVVC');
        }
    };

    /**
     * Giai đoạn 4 Bước 3: Xác nhận khách hàng nhận hàng thành công & Hoàn tất quy trình bán hàng
     * Cập nhật trạng thái serial sau khi đã hoàn thành đơn hàng -> SOLD
     */
    const handleConfirmCustomerDelivery = (rec: OrderFulfillmentRecord) => {
        confirm(
            {
                title: 'Xác nhận khách hàng đã nhận hàng',
                message: (
                    <>
                        Xác nhận khách hàng{' '}
                        <span className="font-medium text-slate-900">{rec.recipientName}</span> đã nhận đơn
                        hàng <span className="font-mono font-medium text-slate-900">{rec.orderCode}</span>,
                        ngoại quan nguyên vẹn và hoàn tất đơn hàng?
                    </>
                ),
                description:
                    'Toàn bộ các mã serial thuộc đơn hàng sẽ được cập nhật sang trạng thái ĐÃ BÁN.',
                confirmText: 'Xác nhận hoàn tất',
                variant: 'info',
            },
            async () => {
                try {
                    const updated = await orderFulfillmentService.confirmCustomerDelivery(rec.orderId, {
                        customerName: rec.recipientName,
                        inspectionPassed: true,
                        customerNotes: 'Giao hàng thành công, khách kiểm tra ngoại quan nguyên vẹn và ký nhận.',
                        staffName: user?.fullName || 'Nhân viên bán hàng',
                    });
                    toast.success(
                        `Đã hoàn tất đơn ${rec.orderCode}! Toàn bộ ${updated.assignedSerials?.length || 0} mã serial đã cập nhật sang trạng thái ĐÃ BÁN.`
                    );
                    loadData();
                    loadTabCounts();
                    if (trackingRecord?.orderId === rec.orderId) {
                        setTrackingRecord(updated);
                    }
                } catch (e: any) {
                    toast.error(e.message || 'Lỗi khi xác nhận giao hàng');
                }
            }
        );
    };

    const handleFailCustomerDelivery = (rec: OrderFulfillmentRecord) => {
        confirm(
            {
                title: 'Xác nhận giao hàng không thành công',
                message: (
                    <>
                        Xác nhận đơn hàng{' '}
                        <span className="font-mono font-medium text-slate-900">{rec.orderCode}</span>{' '}
                        giao tới khách hàng{' '}
                        <span className="font-medium text-slate-900">{rec.recipientName}</span>{' '}
                        không thành công và hoàn hàng về kho?
                    </>
                ),
                description:
                    'Vận đơn sẽ chuyển sang trạng thái Hoàn về kho, đơn hàng chuyển sang Đã trả hàng và toàn bộ mã serial thuộc đơn sẽ tự động hoàn lại tồn kho (IN_STOCK).',
                confirmText: 'Xác nhận giao thất bại',
                variant: 'danger',
            },
            async () => {
                try {
                    const updated = await orderFulfillmentService.markCustomerDeliveryFailed(rec.orderId, {
                        customerName: rec.recipientName,
                        reason: 'Giao hàng không thành công (khách không nhận hàng). Đã hoàn hàng về kho.',
                        staffName: user?.fullName || 'Nhân viên kho / bán hàng',
                    });
                    toast.success(
                        `Đã ghi nhận giao thất bại cho đơn ${rec.orderCode} và hoàn trả toàn bộ serial về kho (IN_STOCK).`
                    );
                    loadData();
                    loadTabCounts();
                    if (trackingRecord?.orderId === rec.orderId) {
                        setTrackingRecord(updated);
                    }
                } catch (e: any) {
                    toast.error(e.message || 'Lỗi khi cập nhật giao hàng không thành công');
                }
            }
        );
    };

    // Status dot indicator (restrained border-first style, no saturated pill clutter)
    const renderFulfillmentStatusIndicator = (status: OrderFulfillmentStatus) => {
        const conf = FULFILLMENT_STATUS_MAP[status];
        let dotClass = 'bg-slate-400';
        if (status === 'PACKED_WAITING_HANDOVER' || status === 'OUT_FOR_DELIVERY') {
            dotClass = 'bg-amber-500';
        } else if (status === 'HANDED_OVER_TO_CARRIER' || status === 'SHIPPING_IN_TRANSIT') {
            dotClass = 'bg-blue-600';
        } else if (status === 'DELIVERED_SUCCESS' || status === 'COMPLETED') {
            dotClass = 'bg-emerald-600';
        } else if (status === 'DELIVERY_FAILED_RETURNED' || status === 'OUT_OF_STOCK_CANCELLED') {
            dotClass = 'bg-rose-500';
        }

        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                <span>{conf.label}</span>
            </span>
        );
    };

    // Columns cho AdminTable
    const columns: Column<OrderFulfillmentRecord>[] = [
        {
            key: 'orderCode',
            header: 'Mã đơn hàng',
            render: (rec) => (
                <div className="space-y-0.5">
                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {rec.orderCode}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                        {rec.carrierInfo?.handoverAt
                            ? `Bàn giao: ${formatDateTime(rec.carrierInfo.handoverAt)}`
                            : `Đóng gói: ${formatDateTime(rec.packedAt)}`}
                    </div>
                </div>
            ),
        },
        {
            key: 'customer',
            header: 'Thông tin giao hàng',
            render: (rec) => (
                <div className="space-y-0.5 max-w-[260px]">
                    <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-medium text-slate-900 truncate">{rec.recipientName}</span>
                        <span className="text-slate-500 tabular-nums shrink-0">{rec.recipientPhone}</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate" title={rec.address}>
                        {rec.address}
                    </div>
                </div>
            ),
        },
        {
            key: 'carrier',
            header: 'Đơn vị vận chuyển',
            render: (rec) => {
                if (!rec.carrierInfo) {
                    return <span className="text-xs text-slate-400">Chưa bàn giao</span>;
                }

                return (
                    <div className="space-y-1">
                        <div className="text-xs font-medium text-slate-900">
                            {rec.carrierInfo.carrierName}
                        </div>
                        <div className="inline-flex items-center font-mono text-[11px] font-medium text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded-md border border-slate-200 tabular-nums">
                            {rec.carrierInfo.trackingNumber}
                        </div>
                    </div>
                );
            },
        },
        {
            key: 'serialCount',
            header: 'Serial',
            align: 'right',
            render: (rec) => (
                <div className="space-y-0.5 text-right tabular-nums">
                    <div className="text-xs font-medium text-slate-900">
                        {rec.assignedSerials.length} mã
                    </div>
                    {rec.boxWeightKg ? (
                        <div className="text-xs text-slate-500">{rec.boxWeightKg} kg</div>
                    ) : null}
                </div>
            ),
        },
        {
            key: 'amount',
            header: 'Giá trị đơn',
            align: 'right',
            render: (rec) => (
                <span className="text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatVND(rec.finalAmount)}
                </span>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (rec) => renderFulfillmentStatusIndicator(rec.fulfillmentStatus),
        },
        ...(activeTab === 'waiting_handover' && !canCreateHandover
            ? []
            : [
                {
                    key: 'actions',
                    header: 'Thao tác',
                    align: 'right' as const,
                    render: (rec: OrderFulfillmentRecord) => {
                        const isWaitingHandover = rec.fulfillmentStatus === 'PACKED_WAITING_HANDOVER';
                        const isTerminalDelivery =
                            rec.fulfillmentStatus === 'COMPLETED' ||
                            rec.fulfillmentStatus === 'DELIVERY_FAILED_RETURNED' ||
                            rec.fulfillmentStatus === 'OUT_OF_STOCK_CANCELLED';
                        return (
                            <AdminActionDropdown
                                maxInline={3}
                                actions={[
                                    {
                                        key: 'handover-carrier',
                                        label: 'Bàn giao ĐVVC',
                                        icon: Truck,
                                        variant: 'primary',
                                        highlight: true,
                                        hidden: !canCreateHandover || !isWaitingHandover,
                                        onClick: () => handleOpenHandoverModal(rec),
                                    },
                                    {
                                        key: 'confirm-delivery',
                                        label: 'Giao thành công (Khách hàng đã nhận hàng & Hoàn tất)',
                                        icon: CheckCircle2,
                                        variant: 'success',
                                        highlight: true,
                                        hidden:
                                            !canChangeHandoverStatus ||
                                            isWaitingHandover ||
                                            isTerminalDelivery,
                                        onClick: () => handleConfirmCustomerDelivery(rec),
                                    },
                                    {
                                        key: 'fail-delivery',
                                        label: 'Giao hàng không thành công (Hoàn hàng về kho)',
                                        icon: XCircle,
                                        variant: 'danger',
                                        highlight: true,
                                        hidden:
                                            !canChangeHandoverStatus ||
                                            isWaitingHandover ||
                                            isTerminalDelivery,
                                        onClick: () => handleFailCustomerDelivery(rec),
                                    },
                                    {
                                        key: 'shipping-tracking',
                                        label: 'Chi tiết vận chuyển',
                                        icon: ExternalLink,
                                        variant: 'primary',
                                        hidden: isWaitingHandover,
                                        onClick: () => {
                                            setTrackingRecord(rec);
                                            setIsTrackingModalOpen(true);
                                        },
                                    },
                                ]}
                                moreActions={
                                    isWaitingHandover
                                        ? []
                                        : [
                                            {
                                                key: 'print-handover',
                                                label: 'In biên bản bàn giao',
                                                icon: Printer,
                                                variant: 'primary',
                                                onClick: () => {
                                                    setPrintRecord(rec);
                                                    setIsPrintModalOpen(true);
                                                },
                                            },
                                        ]
                                }
                            />
                        );
                    },
                },
            ]),
    ];

    // Filter fields configuration for AdminFilter
    const filterFields: FilterField[] = useMemo(() => {
        const fields: FilterField[] = [];

        if (activeTab === 'purchase_return') {
            fields.push({
                id: 'status',
                label: 'Trạng thái',
                type: 'select',
                placeholder: 'Tất cả trạng thái',
                icon: Clock,
                options: [
                    { label: 'Chờ bàn giao ĐVVC', value: 'WAITING_HANDOVER' },
                    { label: 'Đã lấy hàng', value: 'PICKED_UP' },
                    { label: 'Đang vận chuyển', value: 'IN_TRANSIT' },
                    { label: 'Đã giao tới NCC', value: 'DELIVERED' },
                    { label: 'Hoàn về kho', value: 'RETURNED' },
                ],
            });

            fields.push({
                id: 'carrier',
                label: 'Đơn vị vận chuyển',
                type: 'select',
                placeholder: 'Tất cả ĐVVC',
                icon: Truck,
                options: POPULAR_LOGISTICS_CARRIERS.map((c) => ({
                    label: c.name,
                    value: c.name,
                })),
            });

            fields.push({
                id: 'fromDate',
                label: 'Từ ngày',
                type: 'date',
                icon: Calendar,
            });

            fields.push({
                id: 'toDate',
                label: 'Đến ngày',
                type: 'date',
                icon: Calendar,
            });

            return fields;
        }

        // Nếu ở tab Đã bàn giao, hiển thị thêm bộ lọc trạng thái vận chuyển và ĐVVC
        if (activeTab === 'handed_over') {
            fields.push({
                id: 'status',
                label: 'Trạng thái vận chuyển',
                type: 'select',
                placeholder: 'Tất cả trạng thái',
                icon: Clock,
                options: [
                    { label: 'Đã bàn giao ĐVVC', value: 'HANDED_OVER_TO_CARRIER' },
                    { label: 'Đang phát hàng', value: 'OUT_FOR_DELIVERY' },
                    { label: 'Giao thành công & Hoàn tất', value: 'COMPLETED' },
                    { label: 'Giao thất bại - Hoàn về kho', value: 'DELIVERY_FAILED_RETURNED' },
                ],
            });

            fields.push({
                id: 'carrier',
                label: 'Đơn vị vận chuyển',
                type: 'select',
                placeholder: 'Tất cả ĐVVC',
                icon: Truck,
                options: POPULAR_LOGISTICS_CARRIERS.map((c) => ({
                    label: c.name,
                    value: c.name,
                })),
            });
        }

        fields.push({
            id: 'type',
            label: 'Hình thức mua',
            type: 'select',
            placeholder: 'Tất cả hình thức',
            icon: Tag,
            options: [
                { label: 'Trực tuyến (ONLINE)', value: 'ONLINE' },
                { label: 'Bán tại quầy (IN_STORE)', value: 'IN_STORE' },
            ],
        });

        fields.push({
            id: 'fromDate',
            label: 'Từ ngày đặt',
            type: 'date',
            icon: Calendar,
        });

        fields.push({
            id: 'toDate',
            label: 'Đến ngày đặt',
            type: 'date',
            icon: Calendar,
        });

        return fields;
    }, [activeTab]);

    // Filter values passed to AdminFilter (chỉ truyền các giá trị đang kích hoạt thực tế)
    const filterValues = useMemo(() => {
        const vals: Record<string, any> = {};
        if (activeTab === 'handed_over' || activeTab === 'purchase_return') {
            if (statusFilter && statusFilter !== 'ALL') vals.status = statusFilter;
            if (carrierFilter && carrierFilter !== 'ALL') vals.carrier = carrierFilter;
        }
        if (activeTab !== 'purchase_return' && typeFilter && typeFilter !== 'ALL') {
            vals.type = typeFilter;
        }
        if (fromDate) vals.fromDate = fromDate;
        if (toDate) vals.toDate = toDate;
        return vals;
    }, [activeTab, statusFilter, carrierFilter, typeFilter, fromDate, toDate]);

    // Xử lý thay đổi bộ lọc
    const handleFilterChange = (newValues: Record<string, any>) => {
        setCarrierFilter(newValues.carrier || 'ALL');
        setStatusFilter(newValues.status || 'ALL');
        setTypeFilter(newValues.type || 'ALL');
        setFromDate(newValues.fromDate || '');
        setToDate(newValues.toDate || '');
        setCurrentPage(1);
    };

    // Đặt lại toàn bộ bộ lọc
    const handleResetFilters = () => {
        setSearchQuery('');
        setCarrierFilter('ALL');
        setStatusFilter('ALL');
        setTypeFilter('ALL');
        setFromDate('');
        setToDate('');
        setCurrentPage(1);
    };

    return (
        <div className="space-y-5">
            {/* ======================================================== */}
            {/* HEADER                                                   */}
            {/* ======================================================== */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý đơn bàn giao
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                        {tabCounts.waitingHandover} chờ bàn giao · {tabCounts.handedOver} đã bàn giao ĐVVC · {tabCounts.purchaseReturn} vận đơn hoàn hàng NCC
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            loadData(true);
                            loadTabCounts();
                        }}
                        disabled={isRefreshing || isLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                        <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
                        <span>Làm mới</span>
                    </button>
                </div>
            </div>

            {/* ======================================================== */}
            {/* TABS CHUYỂN ĐỔI                                          */}
            {/* ======================================================== */}
            <div className="flex border-b border-slate-200 gap-6">
                <button
                    type="button"
                    onClick={() => {
                        setActiveTab('waiting_handover');
                        setSearchParams({});
                        setStatusFilter('ALL');
                        setCurrentPage(1);
                    }}
                    className={`pb-2.5 text-sm font-medium flex items-center gap-2 border-b-2 -mb-px transition-colors cursor-pointer ${activeTab === 'waiting_handover'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                >
                    <span>Đơn chờ bàn giao</span>
                    <span
                        className={`text-xs px-1.5 py-0.5 rounded-md font-medium tabular-nums ${activeTab === 'waiting_handover'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                            }`}
                    >
                        {tabCounts.waitingHandover}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setActiveTab('handed_over');
                        setSearchParams({});
                        setStatusFilter('ALL');
                        setCurrentPage(1);
                    }}
                    className={`pb-2.5 text-sm font-medium flex items-center gap-2 border-b-2 -mb-px transition-colors cursor-pointer ${activeTab === 'handed_over'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                >
                    <span>Đã bàn giao</span>
                    <span
                        className={`text-xs px-1.5 py-0.5 rounded-md font-medium tabular-nums ${activeTab === 'handed_over'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                            }`}
                    >
                        {tabCounts.handedOver}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setActiveTab('purchase_return');
                        setSearchParams({ tab: 'purchase_return' });
                        setStatusFilter('ALL');
                        setCurrentPage(1);
                    }}
                    className={`pb-2.5 text-sm font-medium flex items-center gap-2 border-b-2 -mb-px transition-colors cursor-pointer ${activeTab === 'purchase_return'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                >
                    <span>Hoàn hàng NCC</span>
                    <span
                        className={`text-xs px-1.5 py-0.5 rounded-md font-medium tabular-nums ${activeTab === 'purchase_return'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                            }`}
                    >
                        {tabCounts.purchaseReturn}
                    </span>
                </button>
            </div>

            {/* ======================================================== */}
            {/* FILTER & TABLE                                           */}
            {/* ======================================================== */}
            <div className="space-y-4">
                {activeTab === 'purchase_return' ? (
                    <>
                        <AdminFilter
                            searchQuery={searchQuery}
                            onSearchChange={(q) => {
                                setSearchQuery(q);
                                setCurrentPage(1);
                            }}
                            onSearch={(q) => {
                                setSearchQuery(q);
                                setCurrentPage(1);
                            }}
                            searchPlaceholder="Tìm kiếm theo mã phiếu hoàn, mã vận đơn, nhà cung cấp, ĐVVC..."
                            fields={filterFields}
                            values={filterValues}
                            onFilterChange={handleFilterChange}
                            onReset={handleResetFilters}
                        />

                        <AdminTable
                            columns={purchaseReturnColumns}
                            data={paginatedPurchaseReturnRows}
                            loading={isLoading}
                            rowKey="rowKey"
                            currentPage={currentPage}
                            totalPages={computedReturnTotalPages}
                            totalItems={purchaseReturnRows.length}
                            pageSize={pageSize}
                            pageSizeOptions={[10, 15, 20, 50]}
                            onPageChange={(page) => setCurrentPage(page)}
                            onPageSizeChange={(newSize) => {
                                setPageSize(newSize);
                                setCurrentPage(1);
                            }}
                            emptyText="Hiện không có phiếu hoàn hàng NCC nào cần bàn giao hoặc đang vận chuyển phù hợp với bộ lọc"
                        />
                    </>
                ) : (
                    <>
                        <AdminFilter
                            searchQuery={searchQuery}
                            onSearchChange={(q) => {
                                setSearchQuery(q);
                                setCurrentPage(1);
                            }}
                            onSearch={(q) => {
                                setSearchQuery(q);
                                setCurrentPage(1);
                            }}
                            searchPlaceholder="Tìm kiếm theo mã đơn, mã vận đơn, khách hàng, số điện thoại, tài xế..."
                            fields={filterFields}
                            values={filterValues}
                            onFilterChange={handleFilterChange}
                            onReset={handleResetFilters}
                        />

                        <AdminTable
                            columns={columns}
                            data={paginatedRecords}
                            loading={isLoading}
                            rowKey="orderId"
                            currentPage={currentPage}
                            totalPages={totalPages}
                            totalItems={totalElements}
                            pageSize={pageSize}
                            pageSizeOptions={[10, 15, 20, 50]}
                            onPageChange={(page) => setCurrentPage(page)}
                            onPageSizeChange={(newSize) => {
                                setPageSize(newSize);
                                setCurrentPage(1);
                            }}
                            emptyText={
                                activeTab === 'waiting_handover'
                                    ? 'Hiện không có kiện hàng nào đang chờ bàn giao cho ĐVVC phù hợp với bộ lọc'
                                    : 'Chưa có đơn hàng nào đã bàn giao phù hợp với bộ lọc'
                            }
                        />
                    </>
                )}
            </div>

            {/* ======================================================== */}
            {/* MODAL BÀN GIAO PHIẾU HOÀN HÀNG NCC CHO ĐVVC              */}
            {/* ======================================================== */}
            <AdminModal
                isOpen={isReturnHandoverModalOpen && !!targetReturnOrder}
                onClose={() => {
                    returnHandoverValidation.resetErrors();
                    setIsReturnHandoverModalOpen(false);
                }}
                title={`Bàn giao hoàn hàng NCC cho ĐVVC: ${targetReturnOrder?.code || ''}`}
                subtitle={targetReturnOrder ? `NCC: ${targetReturnOrder.supplierName} • ${targetReturnOrder.totalQuantity} Serial` : ''}
                size="lg"
                formRef={returnHandoverFormRef}
                onSubmit={handleConfirmReturnHandover}
                footer={
                    <AdminModalFooter
                        onCancel={() => {
                            returnHandoverValidation.resetErrors();
                            setIsReturnHandoverModalOpen(false);
                        }}
                        onSubmit={() => { }}
                        submitType="submit"
                        cancelText="Hủy"
                        submitText="Xác nhận bàn giao"
                        submitIcon={Truck}
                        isSubmitting={isSubmittingReturnHandover}
                    />
                }
            >
                {targetReturnOrder && (
                    <div className="space-y-4 text-xs">
                        <div className="border border-slate-200 rounded-md grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5">
                            <div>
                                <div className="text-[11px] text-slate-500">Nhà cung cấp</div>
                                <div className="font-medium text-slate-900 truncate mt-0.5">
                                    {targetReturnOrder.supplierName}
                                </div>
                                <div className="text-slate-500 font-mono tabular-nums">{targetReturnOrder.supplierCode}</div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Số lượng hoàn</div>
                                <div className="font-medium text-slate-900 tabular-nums mt-0.5">
                                    {targetReturnOrder.totalQuantity} mã Serial
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Ngày tạo phiếu</div>
                                <div className="font-medium text-slate-900 tabular-nums mt-0.5">
                                    {formatDateTime(targetReturnOrder.createdAt)}
                                </div>
                            </div>
                            <div className="md:text-right">
                                <div className="text-[11px] text-slate-500">Giá trị hoàn</div>
                                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                                    {formatVND(targetReturnOrder.totalEstimatedValue)}
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            <div className="md:col-span-6">
                                <AdminSelect
                                    label="Đơn vị vận chuyển"
                                    placeholder="Chọn đơn vị vận chuyển..."
                                    value={returnCarrier}
                                    error={returnHandoverValidation.errors.carrier}
                                    onBlur={() =>
                                        returnHandoverValidation.handleBlur('carrier', {
                                            carrier: returnCarrier,
                                            tracking: returnTracking,
                                        })
                                    }
                                    onChange={(e) => handleReturnCarrierChange(e.target.value)}
                                    required
                                >
                                    {POPULAR_LOGISTICS_CARRIERS.map((c) => (
                                        <option key={c.name} value={c.name}>
                                            {c.name} ({c.estimatedHours} - Hotline: {c.hotline})
                                        </option>
                                    ))}
                                </AdminSelect>
                            </div>

                            <div className="md:col-span-6">
                                <AdminInput
                                    label="Mã vận đơn (Tracking)"
                                    type="text"
                                    value={returnTracking}
                                    error={returnHandoverValidation.errors.tracking}
                                    onBlur={() =>
                                        returnHandoverValidation.handleBlur('tracking', {
                                            carrier: returnCarrier,
                                            tracking: returnTracking,
                                        })
                                    }
                                    onChange={(e) => {
                                        returnHandoverValidation.clearFieldError('tracking');
                                        setReturnTracking(e.target.value);
                                    }}
                                    className="font-mono font-semibold tabular-nums"
                                    placeholder="Ví dụ: VTP-8849201948VN"
                                    required
                                />
                            </div>

                            <div className="md:col-span-6">
                                <AdminLabel>SĐT tài xế / Tổng đài ĐVVC</AdminLabel>
                                <AdminInput
                                    type="text"
                                    value={returnCarrierPhone}
                                    onChange={(e) => setReturnCarrierPhone(e.target.value)}
                                    className="font-mono tabular-nums"
                                    placeholder="09xx..."
                                />
                            </div>

                            <div className="md:col-span-6">
                                <AdminLabel>Nhân viên kho bàn giao</AdminLabel>
                                <AdminInput
                                    type="text"
                                    value={handoverStaff}
                                    disabled
                                    readOnly
                                    className="bg-slate-50 text-slate-700 cursor-not-allowed"
                                />
                            </div>

                            <div className="md:col-span-12">
                                <AdminLabel>Ghi chú biên bản bàn giao</AdminLabel>
                                <AdminTextarea
                                    rows={2}
                                    value={returnHandoverNotes}
                                    onChange={(e) => setReturnHandoverNotes(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </AdminModal>

            {/* ======================================================== */}
            {/* MODAL BÀN GIAO ĐƠN HÀNG CHO ĐVVC NGOÀI HỆ THỐNG          */}
            {/* ======================================================== */}
            <AdminModal
                isOpen={isHandoverModalOpen && !!targetRecord}
                onClose={() => {
                    handoverValidation.resetErrors();
                    setIsHandoverModalOpen(false);
                }}
                title={`Bàn giao đơn hàng cho ĐVVC: ${targetRecord?.orderCode || ''}`}
                subtitle="Đơn vị vận chuyển là đối tác dịch vụ bên ngoài hệ thống"
                size="lg"
                formRef={handoverFormRef}
                onSubmit={handleConfirmHandover}
                footer={
                    <AdminModalFooter
                        onCancel={() => {
                            handoverValidation.resetErrors();
                            setIsHandoverModalOpen(false);
                        }}
                        onSubmit={() => { }}
                        submitType="submit"
                        cancelText="Hủy"
                        submitText="Lưu"
                        isSubmitting={isSubmitting}
                    />
                }
            >
                {targetRecord && (
                    <div className="space-y-4 text-xs">
                        {/* Tóm tắt kiện hàng bàn giao */}
                        <div className="border border-slate-200 rounded-md grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5">
                            <div>
                                <div className="text-[11px] text-slate-500">Người nhận</div>
                                <div className="font-medium text-slate-900 truncate mt-0.5">
                                    {targetRecord.recipientName}
                                </div>
                                <div className="text-slate-500 font-mono tabular-nums">{targetRecord.recipientPhone}</div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Kiện HÀNG</div>
                                <div className="font-medium text-slate-900 tabular-nums mt-0.5">
                                    {targetRecord.assignedSerials.length} sản phẩm
                                </div>
                                <div className="text-slate-500 tabular-nums">
                                    {targetRecord.boxWeightKg || 3} kg
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Thời gian đóng gói</div>
                                <div className="font-medium text-slate-900 tabular-nums mt-0.5">
                                    {formatDateTime(targetRecord.packedAt)}
                                </div>
                            </div>
                            <div className="md:text-right">
                                <div className="text-[11px] text-slate-500">Giá trị đơn hàng</div>
                                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                                    {formatVND(targetRecord.finalAmount)}
                                </div>
                            </div>
                        </div>

                        {/* Form bàn giao 12-column grid */}
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            <div className="md:col-span-6">
                                <AdminSelect
                                    label="Đơn vị vận chuyển"
                                    placeholder="Chọn đơn vị vận chuyển..."
                                    required
                                    value={selectedCarrier}
                                    error={handoverValidation.errors.selectedCarrier}
                                    onBlur={() =>
                                        handoverValidation.handleBlur('selectedCarrier', {
                                            selectedCarrier,
                                            trackingNumber,
                                        })
                                    }
                                    onChange={(e) => handleCarrierChange(e.target.value)}
                                    className="font-medium"
                                    helperText={(() => {
                                        const c = POPULAR_LOGISTICS_CARRIERS.find((item) => item.name === selectedCarrier);
                                        return c ? `Hotline: ${c.hotline} · Ước tính: ${c.estimatedHours}` : undefined;
                                    })()}
                                >
                                    {POPULAR_LOGISTICS_CARRIERS.map((c) => (
                                        <option key={c.code} value={c.name}>
                                            {c.name} ({c.code}) - Hotline: {c.hotline}
                                        </option>
                                    ))}
                                </AdminSelect>
                            </div>

                            <div className="md:col-span-6">
                                <AdminInput
                                    label="Mã vận đơn"
                                    required
                                    type="text"
                                    value={trackingNumber}
                                    error={handoverValidation.errors.trackingNumber}
                                    onBlur={() => handoverValidation.handleBlur('trackingNumber', { selectedCarrier, trackingNumber })}
                                    onChange={(e) => {
                                        handoverValidation.clearFieldError('trackingNumber');
                                        setTrackingNumber(e.target.value);
                                    }}
                                    placeholder="VD: VTP-8849201948VN, GHTK-990142851..."
                                    className="font-mono font-semibold tabular-nums"
                                />
                            </div>

                            <div className="md:col-span-6">
                                <AdminLabel>Nhân viên kho thực hiện bàn giao</AdminLabel>
                                <AdminInput
                                    type="text"
                                    value={handoverStaff}
                                    onChange={(e) => setHandoverStaff(e.target.value)}
                                    className="font-medium bg-slate-50 text-slate-700"
                                    helperText=""
                                />
                            </div>

                            <div className="md:col-span-6">
                                <AdminLabel>Ghi chú biên bản bàn giao</AdminLabel>
                                <AdminTextarea
                                    rows={2}
                                    value={handoverNotes}
                                    onChange={(e) => setHandoverNotes(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </AdminModal>

            {/* ======================================================== */}
            {/* MODAL IN BIÊN BẢN BÀN GIAO HÀNG HÓA CHO ĐVVC             */}
            {/* ======================================================== */}
            {printRecord && (
                <AdminModal
                    isOpen={isPrintModalOpen}
                    onClose={() => setIsPrintModalOpen(false)}
                    title={`Biên bản bàn giao hàng hóa: ${printRecord.orderCode}`}
                    subtitle={`Mã vận đơn: ${printRecord.carrierInfo?.trackingNumber || '---'}`}
                    size="xl"
                    footer={
                        <AdminModalFooter>
                            <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => setIsPrintModalOpen(false)}
                            >
                                Đóng
                            </AdminButton>
                            <AdminButton
                                type="button"
                                variant="primary"
                                onClick={() => window.print()}
                                icon={Printer}
                            >
                                In biên bản bàn giao
                            </AdminButton>
                        </AdminModalFooter>
                    }
                >
                    {/* Mẫu biên bản bàn giao in ấn */}
                    <div className="p-5 bg-white space-y-5 text-slate-900 border border-dashed border-slate-300 rounded-md print:border-none">
                        <div className="text-center space-y-1 border-b border-slate-200 pb-4">
                            <h2 className="text-base font-semibold text-slate-900 uppercase tracking-tight">
                                Biên bản bàn giao hàng hóa cho đơn vị vận chuyển
                            </h2>
                            <p className="text-xs text-slate-500">
                                Áp dụng dịch vụ vận chuyển bên thứ ba (3PL)
                            </p>
                            <div className="flex flex-wrap justify-center gap-3 text-xs font-mono text-slate-700 mt-2 tabular-nums">
                                <span>Mã đơn: <strong className="text-slate-900">{printRecord.orderCode}</strong></span>
                                <span className="text-slate-300">|</span>
                                <span>Mã vận đơn: <strong className="text-slate-900">{printRecord.carrierInfo?.trackingNumber}</strong></span>
                            </div>
                        </div>

                        {/* Thông tin 2 bên */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50/60 p-3.5 rounded-md border border-slate-200">
                            <div className="space-y-0.5">
                                <div className="text-[11px] font-medium text-slate-500 uppercase">Bên giao (Cửa hàng)</div>
                                <div className="font-semibold text-slate-900">PCStore Việt Nam Center</div>
                                <div className="text-slate-600">Thủ kho: {printRecord.carrierInfo?.handoverStaffName}</div>
                                <div className="text-slate-600 tabular-nums">Thời gian: {formatDateTime(printRecord.carrierInfo?.handoverAt)}</div>
                            </div>
                            <div className="space-y-0.5">
                                <div className="text-[11px] font-medium text-slate-500 uppercase">Bên nhận (ĐVVC ngoài)</div>
                                <div className="font-semibold text-slate-900">{printRecord.carrierInfo?.carrierName}</div>
                                <div className="text-slate-600">Tài xế: {printRecord.carrierInfo?.driverName}</div>
                                <div className="text-slate-600 tabular-nums">
                                    SĐT: {printRecord.carrierInfo?.driverPhone} · Xe: {printRecord.carrierInfo?.licensePlate}
                                </div>
                            </div>
                        </div>

                        {/* Danh sách linh kiện kèm serial */}
                        <div className="space-y-2">
                            <div className="text-xs font-semibold text-slate-900">Chi tiết kiện hàng bàn giao</div>
                            <div className="border border-slate-200 rounded-md overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                                        <tr>
                                            <th className="py-2 px-3 text-left font-medium w-10">#</th>
                                            <th className="py-2 px-3 text-left font-medium">Tên sản phẩm</th>
                                            <th className="py-2 px-3 text-left font-medium">Mã Serial niêm phong</th>
                                            <th className="py-2 px-3 text-right font-medium">Giá trị</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                        {isLoadingPrintRows ? (
                                            <tr>
                                                <td colSpan={4} className="py-6 px-3 text-center text-xs text-slate-500">
                                                    Đang tải chi tiết sản phẩm & linh kiện...
                                                </td>
                                            </tr>
                                        ) : (
                                            printRows.map((row) => {
                                                if (row.rowType === 'pc_bundle') {
                                                    return (
                                                        <tr key={row.key} className="bg-slate-50/80">
                                                            <td className="py-2 px-3 text-slate-500 text-xs font-semibold tabular-nums">
                                                                {row.indexNumber}
                                                            </td>
                                                            <td className="py-2 px-3 font-semibold text-slate-900">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span>{row.productName}</span>
                                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                                        Bộ PC{row.quantity > 1 ? ` ×${row.quantity}` : ''}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="py-2 px-3 text-xs text-slate-500">
                                                                {row.componentCount ? `Gồm ${row.componentCount} linh kiện` : '—'}
                                                            </td>
                                                            <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                                                {row.price !== null ? formatVND(row.price) : '—'}
                                                            </td>
                                                        </tr>
                                                    );
                                                }

                                                if (row.rowType === 'pc_component') {
                                                    return (
                                                        <tr key={row.key} className="bg-white">
                                                            <td className="py-1.5 px-3 text-xs text-slate-300"></td>
                                                            <td className="py-1.5 pl-7 pr-3 text-xs text-slate-700">
                                                                <span className="text-slate-400 mr-1.5">↳</span>
                                                                <span>{row.productName}</span>
                                                                {row.quantity > 1 && (
                                                                    <span className="ml-1 text-slate-500">(×{row.quantity})</span>
                                                                )}
                                                            </td>
                                                            <td className="py-1.5 px-3 font-mono font-medium text-slate-700 tabular-nums text-xs">
                                                                {row.serialNumber || <span className="text-slate-400 font-sans">—</span>}
                                                            </td>
                                                            <td className="py-1.5 px-3 text-right text-xs text-slate-400"></td>
                                                        </tr>
                                                    );
                                                }

                                                return (
                                                    <tr key={row.key}>
                                                        <td className="py-2 px-3 text-slate-500 text-xs tabular-nums">
                                                            {row.indexNumber}
                                                        </td>
                                                        <td className="py-2 px-3 font-medium text-slate-900">
                                                            {row.productName}
                                                            {row.quantity > 1 && (
                                                                <span className="ml-1 text-xs text-slate-500">(×{row.quantity})</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 font-mono font-medium text-slate-700 tabular-nums">
                                                            {row.serialNumber || '—'}
                                                        </td>
                                                        <td className="py-2 px-3 text-right text-slate-900 tabular-nums whitespace-nowrap">
                                                            {row.price !== null ? formatVND(row.price) : '—'}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Quy cách và cam kết */}
                        <div className="text-xs text-slate-600 bg-slate-50/60 p-3 rounded-md border border-slate-200 space-y-1">
                            <div className="tabular-nums">
                                <strong className="text-slate-900">Quy cách:</strong> Đóng thùng xốp, dán tem niêm phong PCStore. Trọng lượng: {printRecord.boxWeightKg || 3} kg.
                            </div>
                            <div>
                                <strong className="text-slate-900">Cam kết:</strong> ĐVVC ngoài xác nhận kiện hàng còn nguyên vẹn tem niêm phong, không cấn móp, cam kết giao đến đúng địa chỉ người nhận.
                            </div>
                        </div>

                        {/* Chữ ký 2 bên */}
                        <div className="grid grid-cols-2 gap-8 pt-4 border-t border-slate-200 text-xs text-center">
                            <div className="space-y-10">
                                <p className="font-medium text-slate-600">Đại diện bên giao (Thủ kho)</p>
                                <p className="font-semibold text-slate-900">{printRecord.carrierInfo?.handoverStaffName}</p>
                            </div>
                            <div className="space-y-10">
                                <p className="font-medium text-slate-600">Đại diện bên nhận</p>
                                <p className="font-semibold text-slate-900">{printRecord.carrierInfo?.driverName}</p>
                            </div>
                        </div>
                    </div>
                </AdminModal>
            )}

            {/* ======================================================== */}
            {/* MODAL THEO DÕI LỘ TRÌNH ĐVVC NGOÀI HỆ THỐNG              */}
            {/* ======================================================== */}
            {trackingRecord && (
                <AdminModal
                    isOpen={isTrackingModalOpen}
                    onClose={() => setIsTrackingModalOpen(false)}
                    title={`Lộ trình vận chuyển: ${trackingRecord.carrierInfo?.carrierName || ''}`}
                    subtitle={`Mã vận đơn: ${trackingRecord.carrierInfo?.trackingNumber || '---'} · Đơn: ${trackingRecord.orderCode}`}
                    size="xl"
                    footer={
                        <AdminModalFooter>
                            <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => setIsTrackingModalOpen(false)}
                            >
                                Đóng
                            </AdminButton>
                            {canChangeHandoverStatus &&
                                trackingRecord.fulfillmentStatus !== 'COMPLETED' &&
                                trackingRecord.fulfillmentStatus !== 'DELIVERY_FAILED_RETURNED' &&
                                trackingRecord.fulfillmentStatus !== 'OUT_OF_STOCK_CANCELLED' && (
                                    <>
                                        <AdminButton
                                            type="button"
                                            variant="danger"
                                            onClick={() => handleFailCustomerDelivery(trackingRecord)}
                                        >
                                            Giao hàng không thành công
                                        </AdminButton>
                                        <AdminButton
                                            type="button"
                                            variant="primary"
                                            onClick={() => handleConfirmCustomerDelivery(trackingRecord)}
                                        >
                                            Hoàn tất đơn hàng
                                        </AdminButton>
                                    </>
                                )}
                        </AdminModalFooter>
                    }
                >
                    <div className="space-y-5">
                        {/* Thông tin đối tác ĐVVC (Metadata Summary Grid) */}
                        <div className="border border-slate-200 rounded-md grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 text-xs">
                            <div>
                                <div className="text-[11px] text-slate-500">Đối tác vận chuyển</div>
                                <div className="font-semibold text-slate-900 mt-0.5">
                                    {trackingRecord.carrierInfo?.carrierName}
                                </div>
                                <div className="text-slate-500 tabular-nums">
                                    Hotline: {trackingRecord.carrierInfo?.carrierHotline || '1900 8095'}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Mã vận đơn</div>
                                <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                    {trackingRecord.carrierInfo?.trackingNumber}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Tài xế giao nhận</div>
                                <div className="font-semibold text-slate-900 mt-0.5">
                                    {trackingRecord.carrierInfo?.driverName}
                                </div>
                                <div className="text-slate-500 font-mono tabular-nums">
                                    {trackingRecord.carrierInfo?.driverPhone}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Biển số xe</div>
                                <div className="font-mono font-medium text-slate-900 tabular-nums mt-0.5">
                                    {trackingRecord.carrierInfo?.licensePlate || 'Chưa cập nhật'}
                                </div>
                            </div>
                        </div>

                        {/* Lộ trình Timeline */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="font-semibold text-sm text-slate-900 tabular-nums">
                                    Tiến trình giao hàng ({trackingRecord.carrierTimeline.length})
                                </h3>
                                <Can perform={PERMISSIONS.HANDOVERS_EDIT}>
                                    <button
                                        type="button"
                                        onClick={() => setIsSimulateEventModalOpen(true)}
                                        className="border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    >
                                        + Cập nhật tiến độ ĐVVC
                                    </button>
                                </Can>
                            </div>

                            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
                                {trackingRecord.carrierTimeline.map((evt, idx) => (
                                    <div key={evt.id || idx} className="p-3.5 text-xs space-y-1">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${idx === 0 ? 'bg-blue-600' : 'bg-slate-300'
                                                        }`}
                                                />
                                                <span className="font-semibold text-slate-900">{evt.statusTitle}</span>
                                            </div>
                                            <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                                                {formatDateTime(evt.timestamp)}
                                            </span>
                                        </div>
                                        <p className="text-slate-600 pl-3.5">{evt.description}</p>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-3.5 text-[11px] text-slate-500">
                                            {evt.location && (
                                                <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                                    <MapPin className="w-3 h-3 text-slate-400" />
                                                    <span>{evt.location}</span>
                                                </span>
                                            )}
                                            <span>
                                                Ghi nhận bởi: {evt.actorRole} {evt.actorName ? `(${evt.actorName})` : ''}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </AdminModal>
            )}

            {/* ======================================================== */}
            {/* MODAL MÔ PHỎNG CẬP NHẬT TIẾN ĐỘ TỪ ĐVVC NGOÀI (WEBHOOK)  */}
            {/* ======================================================== */}
            {trackingRecord && (
                <AdminModal
                    isOpen={isSimulateEventModalOpen}
                    onClose={() => setIsSimulateEventModalOpen(false)}
                    title="Cập nhật tiến độ từ ĐVVC ngoài"
                    subtitle={`Mô phỏng thông điệp phản hồi / webhook từ ${trackingRecord.carrierInfo?.carrierName || 'ĐVVC'}`}
                    size="md"
                    footer={
                        <AdminModalFooter
                            onCancel={() => setIsSimulateEventModalOpen(false)}
                            onSubmit={handleAddSimulatedEvent}
                            cancelText="Hủy"
                            submitText="Lưu"
                        />
                    }
                >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
                        <div className="md:col-span-6">
                            <AdminLabel>Tiêu đề trạng thái</AdminLabel>
                            <AdminInput
                                type="text"
                                value={simEventTitle}
                                onChange={(e) => setSimEventTitle(e.target.value)}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminLabel>Vị trí hiện tại</AdminLabel>
                            <AdminInput
                                type="text"
                                value={simEventLocation}
                                onChange={(e) => setSimEventLocation(e.target.value)}
                            />
                        </div>

                        <div className="md:col-span-12">
                            <AdminLabel>Cập nhật trạng thái đơn</AdminLabel>
                            <AdminSelect
                                value={simEventStatus}
                                onChange={(e) => setSimEventStatus(e.target.value as OrderFulfillmentStatus)}
                            >
                                <option value="SHIPPING_IN_TRANSIT">Đang trung chuyển bưu cục</option>
                                <option value="OUT_FOR_DELIVERY">Shipper đang phát hàng tới khách</option>
                                <option value="DELIVERED_SUCCESS">Đã giao tới khách hàng</option>
                            </AdminSelect>
                        </div>

                        <div className="md:col-span-12">
                            <AdminLabel>Mô tả chi tiết</AdminLabel>
                            <AdminTextarea
                                rows={3}
                                value={simEventDesc}
                                onChange={(e) => setSimEventDesc(e.target.value)}
                            />
                        </div>
                    </div>
                </AdminModal>
            )}

            <ConfirmModal {...confirmModalProps} />
        </div>
    );
}
