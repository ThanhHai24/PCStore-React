import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    Box,
    Building2,
    Package,
    Barcode,
    Search,
    RefreshCw,
    Printer,
    CheckCircle2,
    Clock,
    AlertTriangle,
    Check,
    ArrowRight,
    Copy,
    Tag,
    Truck,
    User,
    Phone,
    MapPin,
    Calendar,
    Sparkles,
    Eye,
    QrCode,
    FileText,
    ShieldCheck,
    CheckSquare,
    Square,
    ChevronRight,
    Layers,
    DollarSign,
    Filter,
    Package2,
    RotateCcw,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import { AdminTable, AdminActionDropdown, type Column } from '../../../components/admin/common/table';
import {
    AdminModal,
    type ModalTab,
    AdminModalHeader,
    AdminModalFooter,
    AdminLabel,
    AdminInput,
    AdminSelect,
    AdminTextarea,
    AdminButton,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { useAuth } from '../../../context/AuthContext';
import { orderFulfillmentService } from '../../../services/orderFulfillmentService';
import { adminOrderService } from '../../../services/adminOrderService';
import { adminGoodsReceiptService } from '../../../services/adminGoodsReceiptService';
import { supplierReturnService } from '../../../services/supplierReturnService';
import { getProductById } from '../../../services/productService';
import type {
    OrderFulfillmentRecord,
    OrderFulfillmentStatus,
    AssignedOrderSerialItem,
} from '../../../types/orderFulfillment';
import { FULFILLMENT_STATUS_MAP } from '../../../types/orderFulfillment';
import type { OrderResponse } from '../../../types/adminOrder';
import type { SupplierReturnOrder, SupplierReturnStatus } from '../../../types/supplierReturn';
import { formatVND } from '../../../utils/format';
import { formatDateTime } from '../../../utils/date';
import { getValidFirstImageUrl } from '../../../utils/image';
import { buildPackingSlipRows, type PackingSlipRow } from '../../../utils/packingSlipItems';

const RETURN_PACK_STATUS_CONFIG: Record<
    SupplierReturnStatus,
    { label: string; dotColor: string }
> = {
    WAITING_PACK: { label: 'Chờ đóng gói', dotColor: 'bg-amber-500' },
    WAITING_HANDOVER: { label: 'Chờ bàn giao ĐVVC', dotColor: 'bg-sky-500' },
    HANDED_OVER: { label: 'Đang gửi trả NCC', dotColor: 'bg-blue-500' },
    DELIVERED_SUPPLIER: { label: 'Đã giao NCC', dotColor: 'bg-slate-700' },
    COMPLETED: { label: 'Đã hoàn tất', dotColor: 'bg-emerald-500' },
    RETURNED_TO_WAREHOUSE: { label: 'Hoàn về kho', dotColor: 'bg-orange-500' },
    CANCELLED: { label: 'Đã hủy', dotColor: 'bg-slate-400' },
};

// Format tiền VND
// Format ngày giờ
export default function PackagingList() {
    const { toast } = useToast();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    // Active main tab: 'sales_order' | 'supplier_return'
    const [activeMainTab, setActiveMainTab] = useState<'sales_order' | 'supplier_return'>(
        searchParams.get('tab') === 'supplier_return' ? 'supplier_return' : 'sales_order'
    );

    // Data State (Đơn bán hàng)
    const [fulfillments, setFulfillments] = useState<OrderFulfillmentRecord[]>([]);
    const [orders, setOrders] = useState<OrderResponse[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

    // Data State (Đóng gói hoàn hàng NCC)
    const [returnOrders, setReturnOrders] = useState<SupplierReturnOrder[]>([]);
    const [returnTotalElements, setReturnTotalElements] = useState<number>(0);
    const [returnTotalPages, setReturnTotalPages] = useState<number>(1);
    const [returnPage, setReturnPage] = useState<number>(1);
    const [returnPageSize, setReturnPageSize] = useState<number>(10);
    const [returnSearchQuery, setReturnSearchQuery] = useState('');
    const [returnStatusFilter, setReturnStatusFilter] = useState<string>('ALL');
    const [returnFromDate, setReturnFromDate] = useState<string>('');
    const [returnToDate, setReturnToDate] = useState<string>('');
    const [isLoadingReturns, setIsLoadingReturns] = useState<boolean>(false);
    const [isRefreshingReturns, setIsRefreshingReturns] = useState<boolean>(false);

    // Modal Đóng gói hoàn hàng NCC
    const [isReturnPackModalOpen, setIsReturnPackModalOpen] = useState(false);
    const [returnPackTarget, setReturnPackTarget] = useState<SupplierReturnOrder | null>(null);
    const [returnPackNotes, setReturnPackNotes] = useState(
        'Đã lấy các serial chỉ định từ khu hàng lỗi, đóng gói thùng xốp theo quy chuẩn bảo quản và dán tem niêm phong.'
    );
    const [isSubmittingReturnPack, setIsSubmittingReturnPack] = useState(false);

    // Search & Filter states
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('ALL');
    const [typeFilter, setTypeFilter] = useState<string>('ALL');
    const [serialFilter, setSerialFilter] = useState<string>('ALL');
    const [fromDate, setFromDate] = useState<string>('');
    const [toDate, setToDate] = useState<string>('');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10);

    // Stepper workflow toggle
    const [showWorkflowGuide, setShowWorkflowGuide] = useState(true);

    // Modal Lấy hàng & Đóng gói
    const [isPackingModalOpen, setIsPackingModalOpen] = useState(false);
    const [targetRecord, setTargetRecord] = useState<OrderFulfillmentRecord | null>(null);
    const [targetOrder, setTargetOrder] = useState<OrderResponse | null>(null);

    // State khi thực hiện đóng gói - Tự động cập nhật theo tài khoản đăng nhập
    const currentStaffName = user?.fullName || user?.username || 'Nhân viên kho';
    const [warehouseStaff, setWarehouseStaff] = useState(currentStaffName);
    const [packingNotes, setPackingNotes] = useState('Lấy hàng thực tế từ kho, kiểm tra ngoại quan linh kiện, bọc xốp chống sốc và dán tem niêm phong.');
    const [boxDimensions, setBoxDimensions] = useState('45 x 35 x 25 cm');
    const [boxWeight, setBoxWeight] = useState<number>(3.2);
    const [checklist, setChecklist] = useState({
        inspectedAppearance: true,
        testedPowerAccessories: true,
        bubbleWrapProtected: true,
        securityTapeSealed: true,
        fragileLabelApplied: true,
    });

    // Đồng bộ tên nhân viên theo tài khoản đăng nhập khi user thay đổi
    useEffect(() => {
        if (user?.fullName || user?.username) {
            setWarehouseStaff(user.fullName || user.username);
        }
    }, [user]);

    // Quét và gán mã serial (Duy nhất 1 ô nhập - tự động nhận diện sản phẩm)
    const [packingSlots, setPackingSlots] = useState<
        Array<{
            key: string;
            orderItemId: number;
            productId: number;
            productName: string;
            productCode: string;
            productImage?: string;
            unitPrice: number;
            quantity: number;
            parentPcName?: string;
        }>
    >([]);
    const [failedImageKeys, setFailedImageKeys] = useState<Record<string, boolean>>({});
    const [activeSerials, setActiveSerials] = useState<AssignedOrderSerialItem[]>([]);
    const [inputBarcode, setInputBarcode] = useState('');
    const [fifoSuggestions, setFifoSuggestions] = useState<any[]>([]);
    const [isLoadingFifo, setIsLoadingFifo] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Modal In phiếu đóng gói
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
        const cachedOrder = orders.find((o) => o.id === printRecord.orderId) || null;
        buildPackingSlipRows(printRecord, cachedOrder)
            .then((rows) => {
                if (!cancelled) setPrintRows(rows);
            })
            .finally(() => {
                if (!cancelled) setIsLoadingPrintRows(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isPrintModalOpen, printRecord, orders]);

    // Copy helper
    const [copiedSerial, setCopiedSerial] = useState<string | null>(null);

    /**
     * Tải toàn bộ đơn hàng thuộc giai đoạn đóng gói kho (CONFIRMED & DELIVERING) từ Backend
     * rồi lọc & phân trang chuẩn ở FE để tránh bị lẫn đơn PENDING/COMPLETED/CANCELLED làm trang chỉ còn 1-2 đơn.
     */
    const loadData = useCallback(async (isRefresh = false) => {
        if (isRefresh) setIsRefreshing(true);
        else setIsLoading(true);

        try {
            const baseParams = {
                keyword: searchQuery.trim() || undefined,
                type: typeFilter !== 'ALL' ? (typeFilter as 'ONLINE' | 'IN_STORE') : undefined,
                fromDate: fromDate ? `${fromDate}T00:00:00Z` : undefined,
                toDate: toDate ? `${toDate}T23:59:59Z` : undefined,
                sort: ['createdDate,desc'],
            };

            const fetchAllByStatus = async (status: 'CONFIRMED' | 'DELIVERING'): Promise<OrderResponse[]> => {
                const batchSize = 100;
                const maxPages = 20;
                const firstPage = await adminOrderService.getAllOrders({
                    ...baseParams,
                    status,
                    page: 0,
                    size: batchSize,
                });
                const items: OrderResponse[] = [...(firstPage?.content || [])];
                const pages = Math.min(firstPage?.totalPages || 1, maxPages);

                if (pages > 1) {
                    const restPages = await Promise.all(
                        Array.from({ length: pages - 1 }, (_, idx) =>
                            adminOrderService.getAllOrders({
                                ...baseParams,
                                status,
                                page: idx + 1,
                                size: batchSize,
                            })
                        )
                    );
                    restPages.forEach((p) => {
                        if (p?.content?.length) items.push(...p.content);
                    });
                }

                return items;
            };

            try {
                const [confirmedOrders, deliveringOrders] = await Promise.all([
                    fetchAllByStatus('CONFIRMED'),
                    fetchAllByStatus('DELIVERING'),
                ]);

                const dedupedMap = new Map<number, OrderResponse>();
                [...confirmedOrders, ...deliveringOrders].forEach((ord) => {
                    dedupedMap.set(ord.id, ord);
                });

                const mergedOrders = Array.from(dedupedMap.values()).sort((a, b) => {
                    const timeA = a.createdDate ? new Date(a.createdDate).getTime() : 0;
                    const timeB = b.createdDate ? new Date(b.createdDate).getTime() : 0;
                    return timeB - timeA || b.id - a.id;
                });

                setOrders(mergedOrders);

                const mappedFulfillments = mergedOrders.map((ord) =>
                    orderFulfillmentService.ensureFulfillmentRecord(ord)
                );
                setFulfillments(mappedFulfillments);
            } catch (err) {
                setOrders([]);
                setFulfillments([]);
                toast.error((err as Error)?.message || 'Không thể tải danh sách đơn hàng từ hệ thống');
            }
        } catch (error: any) {
            toast.error(error.message || 'Không thể tải danh sách đóng gói đơn hàng');
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [toast, searchQuery, typeFilter, fromDate, toDate]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    /**
     * Tải danh sách phiếu hoàn hàng NCC cần đóng gói / bàn giao
     */
    const loadReturnOrders = useCallback(async (isRefresh = false) => {
        if (isRefresh) setIsRefreshingReturns(true);
        else setIsLoadingReturns(true);

        try {
            const res = await supplierReturnService.getOrdersPage({
                page: Math.max(0, returnPage - 1),
                size: returnPageSize,
                keyword: returnSearchQuery.trim() || undefined,
                status: returnStatusFilter !== 'ALL' ? returnStatusFilter : undefined,
                fromDate: returnFromDate ? `${returnFromDate}T00:00:00Z` : undefined,
                toDate: returnToDate ? `${returnToDate}T23:59:59Z` : undefined,
            });
            setReturnOrders(res.items);
            setReturnTotalElements(res.totalElements);
            setReturnTotalPages(res.totalPages);
        } catch (err: any) {
            setReturnOrders([]);
            setReturnTotalElements(0);
            setReturnTotalPages(1);
            toast.error(err?.message || 'Không thể tải danh sách phiếu hoàn hàng NCC.');
        } finally {
            setIsLoadingReturns(false);
            setIsRefreshingReturns(false);
        }
    }, [toast, returnPage, returnPageSize, returnSearchQuery, returnStatusFilter, returnFromDate, returnToDate]);

    useEffect(() => {
        loadReturnOrders();
    }, [loadReturnOrders]);

    const filteredReturnOrders = useMemo(() => {
        return returnOrders.filter((order) => {
            if (returnStatusFilter === 'WAITING_PACK' && order.status !== 'WAITING_PACK') return false;
            if (returnStatusFilter === 'WAITING_HANDOVER' && order.status !== 'WAITING_HANDOVER') return false;
            if (returnStatusFilter === 'HANDED_OVER' && order.status !== 'HANDED_OVER') return false;
            return true;
        });
    }, [returnOrders, returnStatusFilter]);

    const returnStats = useMemo(() => {
        let waitingPack = 0;
        let waitingHandover = 0;
        let handedOver = 0;
        returnOrders.forEach((o) => {
            if (o.status === 'WAITING_PACK') waitingPack++;
            if (o.status === 'WAITING_HANDOVER') waitingHandover++;
            if (o.status === 'HANDED_OVER') handedOver++;
        });
        return { waitingPack, waitingHandover, handedOver };
    }, [returnOrders]);

    const handleOpenReturnPackModal = (order: SupplierReturnOrder) => {
        setReturnPackTarget(order);
        setReturnPackNotes(
            order.warehouseNotes ||
            'Đã lấy các serial chỉ định từ khu hàng lỗi, đóng gói thùng xốp theo quy chuẩn bảo quản và dán tem niêm phong.'
        );
        setIsReturnPackModalOpen(true);
    };

    const handleConfirmReturnPack = async () => {
        if (!returnPackTarget) return;
        setIsSubmittingReturnPack(true);
        try {
            const updated = await supplierReturnService.confirmPacking(returnPackTarget.id, {
                warehouseStaff: warehouseStaff,
                warehouseNotes: returnPackNotes,
                packedItemIds: returnPackTarget.items.map((it) => it.id),
            });
            toast.success(
                `Đã xác nhận đóng gói phiếu hoàn hàng ${updated.code}! Chuyển sang Quản lý đơn bàn giao để bàn giao ĐVVC.`
            );
            setIsReturnPackModalOpen(false);
            setReturnPackTarget(null);
            await loadReturnOrders(true);
        } catch (err: any) {
            toast.error(err?.message || 'Lỗi khi xác nhận đóng gói phiếu hoàn hàng NCC.');
        } finally {
            setIsSubmittingReturnPack(false);
        }
    };

    const returnFilterFields: FilterField[] = useMemo(
        () => [
            {
                id: 'status',
                label: 'Trạng thái hoàn hàng',
                type: 'select',
                placeholder: 'Tất cả trạng thái',
                icon: Clock,
                options: [
                    { label: 'Chờ đóng gói', value: 'WAITING_PACK' },
                    { label: 'Chờ bàn giao ĐVVC', value: 'WAITING_HANDOVER' },
                    { label: 'Đang gửi trả NCC', value: 'HANDED_OVER' },
                    { label: 'Đã hoàn tất', value: 'COMPLETED' },
                ],
            },
            {
                id: 'fromDate',
                label: 'Từ ngày tạo',
                type: 'date',
                icon: Calendar,
            },
            {
                id: 'toDate',
                label: 'Đến ngày tạo',
                type: 'date',
                icon: Calendar,
            },
        ],
        []
    );

    const returnFilterValues = useMemo(() => {
        const vals: Record<string, any> = {};
        if (returnStatusFilter && returnStatusFilter !== 'ALL') vals.status = returnStatusFilter;
        if (returnFromDate) vals.fromDate = returnFromDate;
        if (returnToDate) vals.toDate = returnToDate;
        return vals;
    }, [returnStatusFilter, returnFromDate, returnToDate]);

    const handleReturnFilterChange = (newValues: Record<string, any>) => {
        setReturnStatusFilter(newValues.status || 'ALL');
        setReturnFromDate(newValues.fromDate || '');
        setReturnToDate(newValues.toDate || '');
        setReturnPage(1);
    };

    const handleResetReturnFilters = () => {
        setReturnSearchQuery('');
        setReturnStatusFilter('ALL');
        setReturnFromDate('');
        setReturnToDate('');
        setReturnPage(1);
    };

    // Thống kê nhanh cho thủ kho
    const stats = useMemo(() => {
        let readyToPack = 0;
        let packingInProgress = 0;
        let packedWaitingHandover = 0;
        let handedOverToCarrier = 0;
        let totalAssignedSerials = 0;
        let totalPackaging = 0;

        fulfillments.forEach((r) => {
            const isPackagingStage =
                r.fulfillmentStatus === 'READY_TO_PACK' ||
                r.fulfillmentStatus === 'PACKING_IN_PROGRESS' ||
                r.fulfillmentStatus === 'PACKED_WAITING_HANDOVER' ||
                r.fulfillmentStatus === 'HANDED_OVER_TO_CARRIER';

            if (isPackagingStage) {
                totalPackaging++;
            }
            if (r.fulfillmentStatus === 'READY_TO_PACK') readyToPack++;
            if (r.fulfillmentStatus === 'PACKING_IN_PROGRESS') packingInProgress++;
            if (r.fulfillmentStatus === 'PACKED_WAITING_HANDOVER') packedWaitingHandover++;
            if (r.fulfillmentStatus === 'HANDED_OVER_TO_CARRIER') handedOverToCarrier++;
            totalAssignedSerials += r.assignedSerials?.length || 0;
        });

        return {
            readyToPack,
            packingInProgress,
            packedWaitingHandover,
            handedOverToCarrier,
            totalAssignedSerials,
            totalPackaging,
        };
    }, [fulfillments]);

    // Quick status navigation tabs
    const statusTabs = useMemo(
        () => [
            {
                key: 'ALL',
                label: 'Tất cả đơn đóng gói',
                icon: Layers,
                count: stats.totalPackaging,
            },
            {
                key: 'READY_TO_PACK',
                label: 'Chờ đóng gói',
                icon: Clock,
                count: stats.readyToPack,
            },
            {
                key: 'PACKING_IN_PROGRESS',
                label: 'Đang đóng gói',
                icon: Barcode,
                count: stats.packingInProgress,
            },
            {
                key: 'PACKED_WAITING_HANDOVER',
                label: 'Đã đóng gói',
                icon: Package,
                count: stats.packedWaitingHandover,
            },
            {
                key: 'HANDED_OVER_TO_CARRIER',
                label: 'Đã bàn giao',
                icon: Truck,
                count: stats.handedOverToCarrier,
            },
        ],
        [stats]
    );

    // Filter fields configuration for AdminFilter
    const filterFields: FilterField[] = useMemo(
        () => [
            {
                id: 'status',
                label: 'Trạng thái đóng gói',
                type: 'select',
                placeholder: 'Tất cả trạng thái',
                icon: Clock,
                options: [
                    { label: 'Chờ đóng gói', value: 'READY_TO_PACK' },
                    { label: 'Đang đóng gói', value: 'PACKING_IN_PROGRESS' },
                    { label: 'Đã đóng gói', value: 'PACKED_WAITING_HANDOVER' },
                    { label: 'Đã bàn giao', value: 'HANDED_OVER_TO_CARRIER' },
                ],
            },
            {
                id: 'type',
                label: 'Loại đơn hàng',
                type: 'select',
                placeholder: 'Tất cả loại đơn',
                icon: Tag,
                options: [
                    { label: 'Trực tuyến (ONLINE)', value: 'ONLINE' },
                    { label: 'Bán tại quầy (IN_STORE)', value: 'IN_STORE' },
                ],
            },
            {
                id: 'serialStatus',
                label: 'Tình trạng Serial FIFO',
                type: 'select',
                placeholder: 'Tất cả tình trạng',
                icon: Barcode,
                options: [
                    { label: 'Đã gán mã Serial', value: 'ASSIGNED' },
                    { label: 'Chưa gán Serial (Cần quét FIFO)', value: 'UNASSIGNED' },
                ],
            },
            {
                id: 'fromDate',
                label: 'Từ ngày đặt',
                type: 'date',
                icon: Calendar,
            },
            {
                id: 'toDate',
                label: 'Đến ngày đặt',
                type: 'date',
                icon: Calendar,
            },
        ],
        []
    );

    // Active filter values passed to AdminFilter (only truly active filters)
    const filterValues = useMemo(() => {
        const vals: Record<string, any> = {};
        if (statusFilter && statusFilter !== 'ALL') {
            vals.status = statusFilter;
        }
        if (typeFilter && typeFilter !== 'ALL') {
            vals.type = typeFilter;
        }
        if (serialFilter && serialFilter !== 'ALL') {
            vals.serialStatus = serialFilter;
        }
        if (fromDate) {
            vals.fromDate = fromDate;
        }
        if (toDate) {
            vals.toDate = toDate;
        }
        return vals;
    }, [statusFilter, typeFilter, serialFilter, fromDate, toDate]);

    // Handle filter changes from AdminFilter (dropdowns, chips, clear button)
    const handleFilterChange = (newValues: Record<string, any>) => {
        setStatusFilter(newValues.status || 'ALL');
        setTypeFilter(newValues.type || 'ALL');
        setSerialFilter(newValues.serialStatus || 'ALL');
        setFromDate(newValues.fromDate || '');
        setToDate(newValues.toDate || '');
        setCurrentPage(1);
    };

    // Handle complete filter reset
    const handleResetFilters = () => {
        setSearchQuery('');
        setStatusFilter('ALL');
        setTypeFilter('ALL');
        setSerialFilter('ALL');
        setFromDate('');
        setToDate('');
        setCurrentPage(1);
    };

    // Lọc danh sách đơn phù hợp với trang Đóng gói kho:
    // Hiển thị các đơn ở Giai đoạn 3 (READY_TO_PACK, PACKING_IN_PROGRESS, PACKED_WAITING_HANDOVER, HANDED_OVER_TO_CARRIER) hoặc theo bộ lọc
    const filteredRecords = useMemo(() => {
        return fulfillments.filter((r) => {
            // Bộ lọc search
            const q = searchQuery.toLowerCase().trim();
            if (q) {
                const matchOrderCode = r.orderCode?.toLowerCase().includes(q);
                const matchCustomer = r.customerName?.toLowerCase().includes(q);
                const matchCustomerPhone = r.customerPhone?.includes(q);
                const matchRecipient = r.recipientName?.toLowerCase().includes(q);
                const matchRecipientPhone = r.recipientPhone?.includes(q);
                const matchAddress = r.address?.toLowerCase().includes(q);
                const matchStaff = r.warehouseStaffName?.toLowerCase().includes(q);
                const matchSerial = r.assignedSerials?.some(
                    (s) =>
                        s.serialNumber?.toLowerCase().includes(q) ||
                        s.productName?.toLowerCase().includes(q) ||
                        s.productCode?.toLowerCase().includes(q)
                );

                if (
                    !matchOrderCode &&
                    !matchCustomer &&
                    !matchCustomerPhone &&
                    !matchRecipient &&
                    !matchRecipientPhone &&
                    !matchAddress &&
                    !matchStaff &&
                    !matchSerial
                ) {
                    return false;
                }
            }

            // Bộ lọc status
            if (statusFilter === 'ALL') {
                const isPackagingStage =
                    r.fulfillmentStatus === 'READY_TO_PACK' ||
                    r.fulfillmentStatus === 'PACKING_IN_PROGRESS' ||
                    r.fulfillmentStatus === 'PACKED_WAITING_HANDOVER' ||
                    r.fulfillmentStatus === 'HANDED_OVER_TO_CARRIER';
                if (!isPackagingStage) return false;
            } else if (r.fulfillmentStatus !== statusFilter) {
                return false;
            }

            // Bộ lọc loại đơn
            if (typeFilter && typeFilter !== 'ALL' && r.orderType !== typeFilter) {
                return false;
            }

            // Bộ lọc tình trạng Serial
            if (serialFilter === 'ASSIGNED') {
                if (!r.assignedSerials || r.assignedSerials.length === 0) return false;
            } else if (serialFilter === 'UNASSIGNED') {
                if (r.assignedSerials && r.assignedSerials.length > 0) return false;
            }

            // Bộ lọc khoảng thời gian
            if (fromDate) {
                const orderTime = new Date(r.createdAt).getTime();
                const fromTime = new Date(`${fromDate}T00:00:00`).getTime();
                if (!isNaN(orderTime) && !isNaN(fromTime) && orderTime < fromTime) {
                    return false;
                }
            }

            if (toDate) {
                const orderTime = new Date(r.createdAt).getTime();
                const toTime = new Date(`${toDate}T23:59:59`).getTime();
                if (!isNaN(orderTime) && !isNaN(toTime) && orderTime > toTime) {
                    return false;
                }
            }

            return true;
        });
    }, [fulfillments, searchQuery, statusFilter, typeFilter, serialFilter, fromDate, toDate]);

    // Phân trang chuẩn theo danh sách đã lọc
    const totalElements = filteredRecords.length;
    const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
    const safeCurrentPage = Math.min(currentPage, totalPages);

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedRecords = useMemo(() => {
        const start = (safeCurrentPage - 1) * pageSize;
        return filteredRecords.slice(start, start + pageSize);
    }, [filteredRecords, safeCurrentPage, pageSize]);

    /**
     * Mở Modal Lấy hàng & Đóng gói
     */
    const handleOpenPackingModal = async (record: OrderFulfillmentRecord) => {
        setTargetRecord(record);
        setActiveSerials([...record.assignedSerials]);
        setInputBarcode('');
        // Nhân viên thực hiện tự động cập nhật theo tài khoản đang login
        setWarehouseStaff(user?.fullName || user?.username || record.warehouseStaffName || 'Nhân viên kho');
        setPackingNotes(record.packingNotes || 'Lấy hàng thực tế từ kho, kiểm tra ngoại quan linh kiện, bọc xốp chống sốc và dán tem niêm phong.');
        setBoxDimensions(record.boxDimensionsCm || '45 x 35 x 25 cm');
        setBoxWeight(record.boxWeightKg || 3.2);

        // Lấy chi tiết order từ backend để có danh sách items
        let orderObj: OrderResponse | undefined = orders.find((o) => o.id === record.orderId);
        if (!orderObj) {
            try {
                orderObj = await adminOrderService.getOrderById(record.orderId);
            } catch {
                toast.error(`Không thể tải chi tiết đơn hàng ${record.orderCode} từ hệ thống.`);
                return;
            }
        }
        setTargetOrder(orderObj);
        setFailedImageKeys({});

        // Tự động bung linh kiện cấu thành nếu trong đơn có sản phẩm PC và tải danh sách serial FIFO khả dụng
        if (orderObj?.items && orderObj.items.length > 0) {
            const expandedSlots: Array<{
                key: string;
                orderItemId: number;
                productId: number;
                productName: string;
                productCode: string;
                productImage?: string;
                unitPrice: number;
                quantity: number;
                parentPcName?: string;
            }> = [];

            await Promise.all(
                orderObj.items.map(async (item) => {
                    let prodDetail: Awaited<ReturnType<typeof getProductById>> | null = null;
                    try {
                        prodDetail = await getProductById(item.productId);
                        if (
                            prodDetail?.productType === 'PC' &&
                            Array.isArray(prodDetail.items) &&
                            prodDetail.items.length > 0
                        ) {
                            for (const comp of prodDetail.items) {
                                const compQty = Math.max(1, Number(comp.quantity) || 1) * Math.max(1, item.quantity || 1);
                                expandedSlots.push({
                                    key: `${item.id}-${comp.productId}`,
                                    orderItemId: item.id,
                                    productId: comp.productId,
                                    productName: comp.productName || `Linh kiện #${comp.productId}`,
                                    productCode: comp.productCode || `SP-${comp.productId}`,
                                    productImage: getValidFirstImageUrl(comp.imageUrl) || undefined,
                                    unitPrice: Number(comp.price) || 0,
                                    quantity: compQty,
                                    parentPcName: item.productName,
                                });
                            }
                            return;
                        }
                    } catch {
                        // fallback to direct item slot
                    }
                    const resolvedImage =
                        getValidFirstImageUrl((item as any).productImage || item.productImageUrl) ||
                        getValidFirstImageUrl(prodDetail?.imageUrl) ||
                        undefined;
                    expandedSlots.push({
                        key: `${item.id}-${item.productId}`,
                        orderItemId: item.id,
                        productId: item.productId,
                        productName: item.productName,
                        productCode: item.productCode,
                        productImage: resolvedImage,
                        unitPrice: item.unitPrice,
                        quantity: item.quantity,
                    });
                })
            );

            setPackingSlots(expandedSlots);
            loadStockSerialsForAllItems(expandedSlots);
        } else {
            setPackingSlots([]);
        }

        setIsPackingModalOpen(true);
    };

    /**
     * Tải danh sách Serial khả dụng trong kho cho toàn bộ sản phẩm trong đơn
     */
    const loadStockSerialsForAllItems = async (items: any[]) => {
        setIsLoadingFifo(true);
        try {
            const results = await Promise.all(
                items.map(async (item) => {
                    try {
                        const list = await orderFulfillmentService.getFifoAvailableSerials(item.productId, item.quantity);
                        return list.map((s) => ({
                            ...s,
                            productId: item.productId,
                            productName: item.productName,
                            productCode: item.productCode,
                        }));
                    } catch {
                        return [];
                    }
                })
            );
            setFifoSuggestions(results.flat());
        } catch (e) {
            console.error(e);
        } finally {
            setIsLoadingFifo(false);
        }
    };

    /**
     * Quét / Nhập mã Serial duy nhất - Tự động nhận diện loại sản phẩm tương ứng và cập nhật vào đơn
     */
    const handleScanSingleSerial = async (rawCode?: string) => {
        const code = (rawCode !== undefined ? rawCode : inputBarcode).trim().toUpperCase();
        if (!code || !targetRecord || !targetOrder) return;

        // 1. Kiểm tra xem mã serial đã được quét vào đơn hàng này chưa
        if (activeSerials.some((s) => s.serialNumber.toUpperCase() === code)) {
            toast.warning(`Mã serial "${code}" đã được quét vào đơn hàng này rồi!`);
            return;
        }

        // 2. Tự động nhận diện loại sản phẩm của mã serial này
        // Cách 2.1: Tìm trong danh sách tồn kho đã tải trước của các sản phẩm / linh kiện PC trong đơn
        const slotList = packingSlots.length > 0
            ? packingSlots
            : targetOrder.items.map((it) => ({
                key: `${it.id}-${it.productId}`,
                orderItemId: it.id,
                productId: it.productId,
                productName: it.productName,
                productCode: it.productCode,
                unitPrice: it.unitPrice,
                quantity: it.quantity,
            }));

        let matchedItem = slotList.find((slot) =>
            fifoSuggestions.some(
                (s) => s.productId === slot.productId && s.serialNumber.toUpperCase() === code
            ) &&
            activeSerials.filter((a) => a.orderItemId === slot.orderItemId && a.productId === slot.productId).length < slot.quantity
        ) || slotList.find((slot) =>
            fifoSuggestions.some(
                (s) => s.productId === slot.productId && s.serialNumber.toUpperCase() === code
            )
        );
        let matchedStock = fifoSuggestions.find(
            (s) => s.serialNumber.toUpperCase() === code
        );

        // Cách 2.2: Nếu chưa có trong danh sách FIFO đã tải, bắt buộc tra cứu trực tiếp qua API backend
        if (!matchedItem) {
            try {
                const serialDetail = await adminGoodsReceiptService.getSerialByNumber(code);
                if (!serialDetail || !serialDetail.productId) {
                    toast.error(`Mã serial "${code}" không tồn tại trong hệ thống!`);
                    return;
                }
                if (serialDetail.isTerminated || serialDetail.terminated) {
                    toast.error(`Mã serial "${code}" đã bị kết thúc/hủy, không thể xuất kho!`);
                    return;
                }
                if (serialDetail.status !== 'IN_STOCK') {
                    toast.error(
                        `Mã serial "${code}" không còn khả dụng trong kho (trạng thái hiện tại: ${serialDetail.status})!`
                    );
                    return;
                }

                matchedItem = slotList.find(
                    (slot) =>
                        slot.productId === serialDetail.productId &&
                        activeSerials.filter((a) => a.orderItemId === slot.orderItemId && a.productId === slot.productId).length < slot.quantity
                ) || slotList.find((slot) => slot.productId === serialDetail.productId);
                if (!matchedItem) {
                    toast.error(
                        `Mã serial "${code}" thuộc sản phẩm khác (Product ID: ${serialDetail.productId}), không có trong đơn hàng này!`
                    );
                    return;
                }

                matchedStock = {
                    serialNumber: serialDetail.serialNumber,
                    serialId: Number(serialDetail.id),
                    receiptCode: (serialDetail as any).goodsReceiptCode || 'Kho chính',
                    receiptDate: serialDetail.createdDate
                        ? new Date(serialDetail.createdDate).toLocaleDateString('vi-VN')
                        : '---',
                    warehouseLocation: (serialDetail as any).warehouseLocation || 'Kho chính',
                    isFifoRecommended: false,
                    productId: matchedItem.productId,
                    productName: matchedItem.productName,
                    productCode: matchedItem.productCode,
                };
            } catch (err: any) {
                toast.error(
                    err?.message ||
                    `Không tìm thấy mã serial "${code}" trong hệ thống kho. Vui lòng kiểm tra lại!`
                );
                return;
            }
        }

        // Nếu không tìm được sản phẩm nào phù hợp
        if (!matchedItem) {
            toast.error(
                `Không tìm thấy sản phẩm phù hợp trong đơn cho mã serial "${code}". Vui lòng kiểm tra lại!`
            );
            return;
        }

        // 3. Kiểm tra sản phẩm đã đủ số lượng serial yêu cầu chưa
        const currentCount = activeSerials.filter(
            (s) => s.orderItemId === matchedItem!.orderItemId && s.productId === matchedItem!.productId
        ).length;
        if (currentCount >= matchedItem.quantity) {
            toast.warning(
                `Sản phẩm "${matchedItem.productName}" đã gán đủ ${matchedItem.quantity}/${matchedItem.quantity} serial. Vui lòng quét serial cho sản phẩm khác!`
            );
            return;
        }

        // 4. Tự động gán mã Serial vào đúng loại sản phẩm
        const newSerialItem: AssignedOrderSerialItem = {
            id: `ser-${targetRecord.orderId}-${matchedItem.productId}-${Date.now()}`,
            orderId: targetRecord.orderId,
            orderCode: targetRecord.orderCode,
            orderItemId: matchedItem.orderItemId,
            productId: matchedItem.productId,
            productName: matchedItem.productName,
            productCode: matchedItem.productCode,
            productPrice: matchedItem.unitPrice,
            serialId: matchedStock?.serialId,
            serialNumber: code,
            goodsReceiptCode: matchedStock?.receiptCode || 'GR-KHO-TON',
            receiptDate: matchedStock?.receiptDate || new Date().toLocaleDateString('vi-VN'),
            warehouseLocation: matchedStock?.warehouseLocation || 'Kho tổng PCStore',
            assignedAt: new Date().toISOString(),
            assignedBy: warehouseStaff,
            status: 'PACKED',
        };

        setActiveSerials((prev) => [...prev, newSerialItem]);
        setInputBarcode('');
        toast.success(
            `✓ Đã tự động nhận diện và gán Serial "${code}" cho "${matchedItem.productName}" (${currentCount + 1}/${matchedItem.quantity})!`
        );
    };

    /**
     * Xóa 1 serial khỏi danh sách gán
     */
    const handleRemoveAssignedSerial = (serialNumber: string) => {
        setActiveSerials((prev) => prev.filter((s) => s.serialNumber !== serialNumber));
    };

    /**
     * Xác nhận đóng gói hoàn tất (Giai đoạn 3: Bước 4)
     */
    const handleConfirmPackaging = async () => {
        if (!targetRecord || !targetOrder) return;

        // Kiểm tra xem đã gán đủ serial cho từng sản phẩm / linh kiện PC chưa
        const slotsToValidate = packingSlots.length > 0
            ? packingSlots
            : targetOrder.items.map((it) => ({
                orderItemId: it.id,
                productId: it.productId,
                productName: it.productName,
                quantity: it.quantity,
            }));
        for (const slot of slotsToValidate) {
            const count = activeSerials.filter(
                (s) => s.orderItemId === slot.orderItemId && s.productId === slot.productId
            ).length;
            if (count < slot.quantity) {
                toast.error(
                    `Sản phẩm "${slot.productName}" cần ${slot.quantity} serial, hiện mới quét ${count}. Vui lòng quét đủ serial!`
                );
                return;
            }
        }

        setIsSubmitting(true);
        try {
            const updated = await orderFulfillmentService.confirmPackaging(targetRecord.orderId, {
                warehouseStaffName: warehouseStaff,
                assignedSerials: activeSerials,
                packingNotes,
                boxWeightKg: boxWeight,
                boxDimensionsCm: boxDimensions,
            });

            toast.success(
                `Đã xác nhận đóng gói thành công đơn ${targetRecord.orderCode}! Trạng thái chuyển sang "Chờ bàn giao ĐVVC".`
            );
            setIsPackingModalOpen(false);
            loadData();

            // Mở modal in phiếu đóng gói cho thủ kho
            setPrintRecord(updated);
            setIsPrintModalOpen(true);
        } catch (e: any) {
            toast.error(e.message || 'Lỗi khi xác nhận đóng gói');
        } finally {
            setIsSubmitting(false);
        }
    };

    /**
     * Sao chép mã
     */
    const handleCopy = (text: string) => {
        navigator.clipboard.writeText(text);
        setCopiedSerial(text);
        setTimeout(() => setCopiedSerial(null), 2000);
        toast.success(`Đã sao chép: ${text}`);
    };

    const renderFulfillmentStatusIndicator = (status: OrderFulfillmentStatus) => {
        const conf = FULFILLMENT_STATUS_MAP[status];
        const dotColor =
            status === 'READY_TO_PACK'
                ? 'bg-amber-500'
                : status === 'PACKING_IN_PROGRESS'
                    ? 'bg-blue-500'
                    : status === 'PACKED_WAITING_HANDOVER'
                        ? 'bg-emerald-500'
                        : status === 'HANDED_OVER_TO_CARRIER'
                            ? 'bg-sky-500'
                            : 'bg-slate-400';

        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                <span>{conf?.label || status}</span>
            </span>
        );
    };

    // Columns cho AdminTable
    const columns: Column<OrderFulfillmentRecord>[] = [
        {
            key: 'orderCode',
            header: 'Mã đơn hàng',
            render: (rec) => (
                <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {rec.orderCode}
                        </span>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleCopy(rec.orderCode);
                            }}
                            className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                            title="Sao chép mã đơn"
                        >
                            {copiedSerial === rec.orderCode ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                                <Copy className="w-3 h-3" />
                            )}
                        </button>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[200px]" title={rec.packingNotes || ''}>
                        {rec.orderType === 'IN_STORE' ? 'Tại quầy' : 'Trực tuyến'}
                        {rec.packingNotes ? ` · ${rec.packingNotes}` : ''}
                    </div>
                </div>
            ),
        },
        {
            key: 'customer',
            header: 'Khách hàng',
            render: (rec) => (
                <div className="space-y-0.5 min-w-0 max-w-[220px]">
                    <div className="text-sm font-medium text-slate-900 truncate" title={rec.customerName}>
                        {rec.customerName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                        {rec.customerPhone}
                    </div>
                    <div className="text-[11px] text-slate-400 line-clamp-1" title={rec.address}>
                        {rec.address}
                    </div>
                </div>
            ),
        },
        {
            key: 'staff',
            header: 'Nhân viên kho',
            render: (rec) => (
                <div className="text-xs text-slate-700 whitespace-nowrap">
                    {rec.warehouseStaffName || <span className="text-slate-400">Chưa phân công</span>}
                </div>
            ),
        },
        {
            key: 'assignedSerials',
            header: 'Tiến độ Serial',
            align: 'right',
            render: (rec) => {
                const count = rec.assignedSerials?.length || 0;
                if (count === 0) {
                    return (
                        <div className="text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                            Chờ gán Serial
                        </div>
                    );
                }
                return (
                    <div className="space-y-0.5 text-right tabular-nums">
                        <div className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                            Đã gán {count} Serial
                        </div>
                        <div
                            className="font-mono text-[11px] text-slate-500 truncate max-w-[160px] ml-auto"
                            title={rec.assignedSerials.map((s) => s.serialNumber).join(', ')}
                        >
                            {rec.assignedSerials.map((s) => s.serialNumber).join(', ')}
                        </div>
                    </div>
                );
            },
        },
        {
            key: 'finalAmount',
            header: 'Giá trị đơn',
            align: 'right',
            render: (rec) => (
                <div className="text-sm font-semibold text-slate-900 text-right tabular-nums whitespace-nowrap">
                    {formatVND(rec.finalAmount)}
                </div>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (rec) => renderFulfillmentStatusIndicator(rec.fulfillmentStatus),
        },
        {
            key: 'time',
            header: 'Thời gian',
            align: 'right',
            render: (rec) => (
                <div className="space-y-0.5 text-right tabular-nums whitespace-nowrap">
                    <div className="text-xs text-slate-700">
                        {formatDateTime(rec.packedAt || rec.createdAt)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                        {rec.packedAt ? 'Hoàn tất đóng gói' : 'Thời gian đặt'}
                    </div>
                </div>
            ),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (rec) => {
                const canPack =
                    rec.fulfillmentStatus === 'READY_TO_PACK' ||
                    rec.fulfillmentStatus === 'PACKING_IN_PROGRESS';
                return (
                    <AdminActionDropdown
                        maxInline={3}
                        actions={[
                            {
                                key: 'pack-order',
                                label: 'Đóng gói',
                                icon: Box,
                                variant: 'primary',
                                highlight: true,
                                hidden: !canPack,
                                onClick: () => handleOpenPackingModal(rec),
                            },
                            {
                                key: 'handover-carrier',
                                label: 'Bàn giao ĐVVC',
                                icon: Truck,
                                variant: 'primary',
                                highlight: true,
                                hidden: rec.fulfillmentStatus !== 'PACKED_WAITING_HANDOVER',
                                onClick: () => navigate('/admin/warehouse/handover'),
                            },
                        ]}
                        moreActions={
                            canPack
                                ? []
                                : [
                                    {
                                        key: 'print-packing',
                                        label: 'In phiếu đóng gói',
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
    ];

    const returnColumns: Column<SupplierReturnOrder>[] = [
        {
            key: 'code',
            header: 'Mã phiếu hoàn',
            render: (order) => {
                const receiptCode = order.items[0]?.goodsReceiptCode;
                return (
                    <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                                {order.code}
                            </span>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleCopy(order.code);
                                }}
                                className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                                title="Sao chép mã phiếu hoàn"
                            >
                                {copiedSerial === order.code ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                    <Copy className="w-3 h-3" />
                                )}
                            </button>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate max-w-[200px]">
                            {receiptCode ? `Phiếu nhập: ${receiptCode}` : order.trackingNumber ? `VĐ: ${order.trackingNumber}` : '---'}
                        </div>
                    </div>
                );
            },
        },
        {
            key: 'supplier',
            header: 'Nhà cung cấp',
            render: (order) => (
                <div className="space-y-0.5 min-w-0 max-w-[220px]">
                    <div className="text-sm font-medium text-slate-900 truncate" title={order.supplierName}>
                        {order.supplierName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                        {order.supplierCode}
                    </div>
                </div>
            ),
        },
        {
            key: 'reason',
            header: 'Lý do / Yêu cầu kho',
            render: (order) => (
                <div className="space-y-0.5 max-w-[240px]">
                    <div
                        className="text-xs text-slate-700 line-clamp-2"
                        title={order.returnReasonGeneral || order.managerNotes || ''}
                    >
                        {order.returnReasonGeneral || order.managerNotes || '---'}
                    </div>
                    {order.carrierName && (
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            {order.carrierName}{order.trackingNumber ? ` · ${order.trackingNumber}` : ''}
                        </div>
                    )}
                </div>
            ),
        },
        {
            key: 'serials',
            header: 'SL hoàn',
            align: 'right',
            render: (order) => (
                <div className="space-y-0.5 text-right tabular-nums">
                    <div className="text-xs font-medium text-slate-900 whitespace-nowrap">
                        {order.totalQuantity} Serial
                    </div>
                    <div
                        className="font-mono text-[11px] text-slate-500 truncate max-w-[160px] ml-auto"
                        title={order.items.map((it) => it.serialNumber).join(', ')}
                    >
                        {order.items.map((it) => it.serialNumber).join(', ')}
                    </div>
                </div>
            ),
        },
        {
            key: 'totalValue',
            header: 'Giá trị hoàn',
            align: 'right',
            render: (order) => (
                <div className="text-sm font-semibold text-slate-900 text-right tabular-nums whitespace-nowrap">
                    {formatVND(order.totalEstimatedValue)}
                </div>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (order) => {
                const conf = RETURN_PACK_STATUS_CONFIG[order.status] || RETURN_PACK_STATUS_CONFIG.WAITING_PACK;
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${conf.dotColor}`} />
                        <span>{conf.label}</span>
                    </span>
                );
            },
        },
        {
            key: 'createdAt',
            header: 'Ngày tạo phiếu',
            align: 'right',
            render: (order) => (
                <div className="text-xs text-slate-600 text-right tabular-nums whitespace-nowrap">
                    {formatDateTime(order.createdAt)}
                </div>
            ),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (order) => (
                <AdminActionDropdown
                    maxInline={3}
                    actions={[
                        {
                            key: 'pack-return',
                            label: 'Đóng gói',
                            icon: Box,
                            variant: 'primary',
                            highlight: true,
                            hidden: order.status !== 'WAITING_PACK',
                            onClick: () => handleOpenReturnPackModal(order),
                        },
                        {
                            key: 'handover-return',
                            label: 'Bàn giao ĐVVC',
                            icon: Truck,
                            variant: 'primary',
                            highlight: true,
                            hidden: order.status !== 'WAITING_HANDOVER' && order.status !== 'HANDED_OVER',
                            onClick: () => navigate('/admin/warehouse/handover?tab=purchase_return'),
                        },
                    ]}
                />
            ),
        },
    ];

    const totalRequiredPackingQty = targetOrder
        ? targetOrder.items.reduce((sum, it) => sum + (it.quantity || 0), 0)
        : 0;

    return (
        <div className="space-y-4">
            {/* Compact Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý đóng gói hàng
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                        {activeMainTab === 'sales_order'
                            ? `${stats.totalPackaging} đơn bán · ${stats.readyToPack} chờ đóng gói · ${stats.packingInProgress} đang xử lý · ${stats.packedWaitingHandover} đã đóng gói`
                            : `${returnTotalElements} phiếu hoàn NCC · ${returnStats.waitingPack} chờ đóng gói · ${returnStats.waitingHandover} chờ bàn giao ĐVVC · ${returnStats.handedOver} đang gửi trả`}
                    </p>
                </div>

                {/* Header Utility Action */}
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            if (activeMainTab === 'sales_order') loadData(true);
                            else loadReturnOrders(true);
                        }}
                        disabled={
                            activeMainTab === 'sales_order'
                                ? isRefreshing || isLoading
                                : isRefreshingReturns || isLoadingReturns
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                        title="Tải lại dữ liệu"
                    >
                        <RefreshCw
                            className={`w-4 h-4 text-slate-500 ${(activeMainTab === 'sales_order' ? isRefreshing : isRefreshingReturns)
                                ? 'animate-spin text-blue-600'
                                : ''
                                }`}
                        />
                        <span>Làm mới</span>
                    </button>
                </div>
            </div>

            {/* Main View Tabs: Đơn bán hàng | Đóng gói hoàn hàng NCC */}
            <div className="flex items-center gap-5 border-b border-slate-200">
                <button
                    type="button"
                    onClick={() => {
                        setActiveMainTab('sales_order');
                        setSearchParams({}, { replace: true });
                    }}
                    className={`flex items-center gap-2 pb-2.5 px-0.5 border-b-2 font-medium text-sm transition-colors cursor-pointer focus-visible:outline-none ${activeMainTab === 'sales_order'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                >
                    <Package className="w-4 h-4" />
                    <span>Đóng gói đơn bán</span>
                    <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 tabular-nums font-medium">
                        {totalElements}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setActiveMainTab('supplier_return');
                        setSearchParams({ tab: 'supplier_return' }, { replace: true });
                    }}
                    className={`flex items-center gap-2 pb-2.5 px-0.5 border-b-2 font-medium text-sm transition-colors cursor-pointer focus-visible:outline-none ${activeMainTab === 'supplier_return'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                >
                    <RotateCcw className="w-4 h-4" />
                    <span>Đóng gói hoàn hàng NCC</span>
                    {returnTotalElements > 0 && (
                        <span className="text-xs px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 tabular-nums font-medium">
                            {returnTotalElements}
                        </span>
                    )}
                </button>
            </div>

            {/* TAB 1: ĐÓNG GÓI ĐƠN BÁN HÀNG */}
            {activeMainTab === 'sales_order' && (
                <div className="space-y-4">
                    {/* Single-row Toolbar: Search + Filters */}
                    <AdminFilter
                        searchQuery={searchQuery}
                        onSearchChange={(q) => {
                            setSearchQuery(q);
                            setCurrentPage(1);
                        }}
                        searchPlaceholder="Tìm theo mã đơn hàng, tên/SĐT khách hàng, mã Serial..."
                        fields={filterFields}
                        values={filterValues}
                        onFilterChange={handleFilterChange}
                        onReset={handleResetFilters}
                    />

                    {/* Main Packaging Table (Border-first, no outer card-in-card) */}
                    <AdminTable
                        columns={columns}
                        data={paginatedRecords}
                        loading={isLoading}
                        rowKey="orderId"
                        currentPage={safeCurrentPage}
                        totalPages={totalPages}
                        totalItems={totalElements}
                        pageSize={pageSize}
                        pageSizeOptions={[10, 15, 20, 50]}
                        onPageChange={(page) => setCurrentPage(page)}
                        onPageSizeChange={(size) => {
                            setPageSize(size);
                            setCurrentPage(1);
                        }}
                        emptyText="Không có đơn hàng nào cần đóng gói phù hợp với bộ lọc"
                    />
                </div>
            )}

            {/* TAB 2: ĐÓNG GÓI HOÀN HÀNG NCC */}
            {activeMainTab === 'supplier_return' && (
                <div className="space-y-4">
                    <AdminFilter
                        searchQuery={returnSearchQuery}
                        onSearchChange={(q) => {
                            setReturnSearchQuery(q);
                            setReturnPage(1);
                        }}
                        searchPlaceholder="Tìm theo mã phiếu hoàn, nhà cung cấp, mã vận đơn..."
                        fields={returnFilterFields}
                        values={returnFilterValues}
                        onFilterChange={handleReturnFilterChange}
                        onReset={handleResetReturnFilters}
                    />

                    <AdminTable<SupplierReturnOrder>
                        columns={returnColumns}
                        data={filteredReturnOrders}
                        loading={isLoadingReturns}
                        rowKey="id"
                        currentPage={returnPage}
                        totalPages={returnTotalPages}
                        totalItems={returnTotalElements}
                        pageSize={returnPageSize}
                        pageSizeOptions={[10, 15, 20, 50]}
                        onPageChange={(page) => setReturnPage(page)}
                        onPageSizeChange={(size) => {
                            setReturnPageSize(size);
                            setReturnPage(1);
                        }}
                        itemUnitName="phiếu hoàn"
                        emptyText="Không có phiếu hoàn hàng NCC nào cần đóng gói phù hợp với bộ lọc"
                        emptyIcon={RotateCcw}
                    />
                </div>
            )}

            {/* ======================================================== */}
            {/* MODAL LẤY HÀNG TRONG KHO & ĐÓNG GÓI SẢN PHẨM (GIAI ĐOẠN 3) */}
            {/* ======================================================== */}
            {isPackingModalOpen && targetRecord && targetOrder && (
                <AdminModal
                    isOpen={isPackingModalOpen}
                    onClose={() => setIsPackingModalOpen(false)}
                    title={
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span>Đóng gói đơn hàng</span>
                            <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                                {targetRecord.orderCode}
                            </span>
                        </div>
                    }
                    subtitle={`${targetRecord.recipientName} • ${targetRecord.recipientPhone}`}
                    size="xl"
                    footer={
                        <AdminModalFooter className="justify-between">
                            <div className="text-xs text-slate-600 tabular-nums">
                                Tiến độ gán Serial:{' '}
                                <strong className="text-slate-900">
                                    {activeSerials.length} / {totalRequiredPackingQty} SP
                                </strong>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <AdminButton
                                    type="button"
                                    variant="secondary"
                                    onClick={() => setIsPackingModalOpen(false)}
                                >
                                    Hủy
                                </AdminButton>
                                <AdminButton
                                    type="button"
                                    variant="primary"
                                    onClick={handleConfirmPackaging}
                                    isLoading={isSubmitting}
                                    disabled={isSubmitting}
                                    icon={<CheckCircle2 className="w-4 h-4" />}
                                >
                                    Lưu
                                </AdminButton>
                            </div>
                        </AdminModalFooter>
                    }
                >
                    <div className="space-y-4 text-xs">
                        {/* Order Metadata Summary Grid */}
                        <div className="border border-slate-200 rounded-md grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5">
                            <div>
                                <div className="text-[11px] text-slate-500">Người nhận</div>
                                <div className="font-medium text-slate-900 mt-0.5 truncate">
                                    {targetRecord.recipientName}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Số điện thoại</div>
                                <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                                    {targetRecord.recipientPhone}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] text-slate-500">Địa chỉ giao hàng</div>
                                <div className="text-slate-700 mt-0.5 line-clamp-1" title={targetRecord.address}>
                                    {targetRecord.address}
                                </div>
                            </div>
                            <div className="md:text-right tabular-nums">
                                <div className="text-[11px] text-slate-500">Giá trị đơn hàng</div>
                                <div className="font-semibold text-slate-900 mt-0.5">
                                    {formatVND(targetRecord.finalAmount)}
                                </div>
                            </div>
                        </div>

                        {/* Barcode Scan Bar */}
                        <div className="p-3.5 bg-white rounded-md border border-slate-200 space-y-2">
                            <div className="flex items-center justify-between text-xs font-medium text-slate-800 tabular-nums">
                                <span className="flex items-center gap-1.5">
                                    <Barcode className="w-4 h-4 text-slate-500" />
                                    Nhập / Quét mã Serial sản phẩm
                                </span>
                                <span className="text-slate-600">
                                    Đã quét: <strong className="text-slate-900">{activeSerials.length} / {totalRequiredPackingQty}</strong>
                                </span>
                            </div>
                            <div className="flex gap-2">
                                <AdminInput
                                    type="text"
                                    value={inputBarcode}
                                    onChange={(e) => setInputBarcode(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleScanSingleSerial();
                                        }
                                    }}
                                    placeholder="Quét mã vạch Barcode hoặc nhập Serial rồi nhấn Enter..."
                                    className="flex-1 font-mono tabular-nums uppercase bg-white text-xs"
                                    autoFocus
                                />
                                <AdminButton
                                    type="button"
                                    onClick={() => handleScanSingleSerial()}
                                    variant="primary"
                                    className="shrink-0"
                                >
                                    Gán Serial
                                </AdminButton>
                            </div>
                        </div>

                        {/* Flat divide-y Product & Serial Assignment List */}
                        <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-200/80">
                            {(packingSlots.length > 0
                                ? packingSlots
                                : targetOrder.items.map((it) => ({
                                    key: `${it.id}-${it.productId}`,
                                    orderItemId: it.id,
                                    productId: it.productId,
                                    productName: it.productName,
                                    productCode: it.productCode,
                                    productImage:
                                        getValidFirstImageUrl((it as any).productImage || it.productImageUrl) ||
                                        undefined,
                                    unitPrice: it.unitPrice,
                                    quantity: it.quantity,
                                    parentPcName: undefined as string | undefined,
                                }))
                            ).map((prod) => {
                                const assignedForThis = activeSerials.filter(
                                    (s) => s.orderItemId === prod.orderItemId && s.productId === prod.productId
                                );
                                const isDone = assignedForThis.length >= prod.quantity;
                                const availableFifo = fifoSuggestions.filter(
                                    (f) =>
                                        f.productId === prod.productId &&
                                        !activeSerials.some((a) => a.serialNumber === f.serialNumber)
                                );

                                return (
                                    <div key={prod.key} className={`p-3.5 space-y-2.5 ${isDone ? 'bg-emerald-50/30' : 'bg-white'}`}>
                                        {/* Product Row Header */}
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div className="flex items-center gap-3 min-w-0">
                                                {prod.productImage && !failedImageKeys[prod.key] ? (
                                                    <img
                                                        src={prod.productImage}
                                                        alt={prod.productName}
                                                        onError={() =>
                                                            setFailedImageKeys((prev) => ({
                                                                ...prev,
                                                                [prod.key]: true,
                                                            }))
                                                        }
                                                        className="w-10 h-10 rounded-md object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                                                    />
                                                ) : (
                                                    <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                                        <Package className="w-4 h-4" />
                                                    </div>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-medium text-slate-900 text-sm truncate">
                                                            {prod.productName}
                                                        </span>
                                                        <span className="font-mono text-[11px] tabular-nums bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md border border-slate-200">
                                                            {prod.productCode}
                                                        </span>
                                                        {prod.parentPcName && (
                                                            <span className="text-[10px] font-semibold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded-md border border-blue-200">
                                                                Linh kiện của {prod.parentPcName}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                                        SL: <strong className="text-slate-800">{prod.quantity}</strong> · Đơn giá: {formatVND(prod.unitPrice)}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="shrink-0 tabular-nums">
                                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full ${isDone ? 'bg-emerald-500' : 'bg-amber-500'
                                                            }`}
                                                    />
                                                    {isDone
                                                        ? `Đã đủ ${assignedForThis.length}/${prod.quantity}`
                                                        : `Đã gán ${assignedForThis.length}/${prod.quantity}`}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Assigned Serial Chips */}
                                        {assignedForThis.length > 0 ? (
                                            <div className="flex flex-wrap gap-1.5 pl-12">
                                                {assignedForThis.map((s) => (
                                                    <span
                                                        key={s.serialNumber}
                                                        className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md text-xs font-mono tabular-nums font-medium border border-emerald-200"
                                                    >
                                                        <span>{s.serialNumber}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveAssignedSerial(s.serialNumber)}
                                                            className="text-emerald-700 hover:text-rose-600 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 rounded-md"
                                                            title="Gỡ serial này"
                                                        >
                                                            ×
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="text-slate-400 text-[11px] pl-12">
                                                Chưa gán mã Serial cho sản phẩm này.
                                            </div>
                                        )}

                                        {/* FIFO Suggestions */}
                                        {availableFifo.length > 0 && !isDone && (
                                            <div className="pl-12 pt-1.5 flex flex-wrap items-center gap-1.5">
                                                <span className="text-[11px] text-slate-500 mr-1">
                                                    {isLoadingFifo ? 'Đang tra cứu...' : 'Gợi ý:'}
                                                </span>
                                                {availableFifo.slice(0, 6).map((f) => (
                                                    <button
                                                        key={f.serialNumber}
                                                        type="button"
                                                        onClick={() => handleScanSingleSerial(f.serialNumber)}
                                                        className="px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-medium bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600"
                                                        title={`Gán Serial: ${f.serialNumber}`}
                                                    >
                                                        + {f.serialNumber}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Packing Specs Form (12-column grid) */}
                        <div className="border-t border-slate-200 pt-4">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                                <div className="md:col-span-4">
                                    <AdminLabel>Nhân viên đóng gói</AdminLabel>
                                    <AdminInput
                                        type="text"
                                        value={warehouseStaff}
                                        disabled
                                        readOnly
                                        className="bg-slate-50 text-slate-700 cursor-not-allowed"
                                    />
                                </div>
                                <div className="md:col-span-4">
                                    <AdminLabel>Kích thước thùng (D × R × C)</AdminLabel>
                                    <AdminInput
                                        type="text"
                                        value={boxDimensions}
                                        onChange={(e) => setBoxDimensions(e.target.value)}
                                        className="tabular-nums"
                                    />
                                </div>
                                <div className="md:col-span-4">
                                    <AdminLabel>Khối lượng kiện (kg)</AdminLabel>
                                    <AdminInput
                                        type="number"
                                        step="0.1"
                                        value={boxWeight}
                                        onChange={(e) => setBoxWeight(Number(e.target.value))}
                                        className="font-medium tabular-nums"
                                    />
                                </div>
                                <div className="md:col-span-12">
                                    <AdminLabel>Ghi chú quy cách đóng gói</AdminLabel>
                                    <AdminTextarea
                                        rows={2}
                                        value={packingNotes}
                                        onChange={(e) => setPackingNotes(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </AdminModal>
            )}

            {/* ======================================================== */}
            {/* MODAL IN PHIẾU ĐÓNG GÓI & TEM NIÊM PHONG (PACKING SLIP)   */}
            {/* ======================================================== */}
            {printRecord && (
                <AdminModal
                    isOpen={isPrintModalOpen}
                    onClose={() => setIsPrintModalOpen(false)}
                    title={`Phiếu đóng gói: ${printRecord.orderCode}`}
                    subtitle={`Ngày đóng gói: ${formatDateTime(printRecord.packedAt || new Date().toISOString())}`}
                    size="xl"
                    footer={
                        <AdminModalFooter className="justify-between">
                            <span className="text-xs text-slate-500">Phiếu đóng gói xuất kho</span>
                            <div className="flex items-center gap-2">
                                <AdminButton
                                    type="button"
                                    onClick={() => {
                                        setIsPrintModalOpen(false);
                                        navigate('/admin/warehouse/handover');
                                    }}
                                    variant="secondary"
                                    size="sm"
                                    icon={Truck}
                                >
                                    Chuyển sang Bàn giao ĐVVC
                                </AdminButton>
                                <AdminButton
                                    type="button"
                                    onClick={() => window.print()}
                                    variant="primary"
                                    size="sm"
                                    icon={Printer}
                                >
                                    In phiếu đóng gói
                                </AdminButton>
                            </div>
                        </AdminModalFooter>
                    }
                >
                    <div className="p-5 bg-white space-y-4 text-slate-900 border border-dashed border-slate-300 rounded-md print:border-none">
                        {/* Tiêu đề phiếu */}
                        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                            <div>
                                <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                                    PCSTORE VIỆT NAM
                                </h2>
                                <p className="text-xs text-slate-500">
                                    Hệ thống bán lẻ & Phân phối máy tính
                                </p>
                                <p className="text-xs text-slate-500 tabular-nums">
                                    Hotline: 1900 8888
                                </p>
                            </div>
                            <div className="text-right tabular-nums">
                                <div className="inline-block bg-slate-900 text-white font-mono font-semibold px-2.5 py-1 rounded-md text-xs">
                                    {printRecord.orderCode}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1">
                                    Ngày đóng gói: {formatDateTime(printRecord.packedAt || new Date().toISOString())}
                                </p>
                            </div>
                        </div>

                        {/* Thông tin giao hàng */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50/60 p-3.5 rounded-md border border-slate-200">
                            <div>
                                <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                                    Người gửi (Kho hàng)
                                </div>
                                <div className="font-semibold text-slate-900">Tổng kho PCStore Center</div>
                                <div className="text-slate-600">Thủ kho: {printRecord.warehouseStaffName}</div>
                                <div className="text-slate-600 tabular-nums">Hotline điều phối: 1900 8888 (Nhánh 2)</div>
                            </div>
                            <div>
                                <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                                    Người nhận (Khách hàng)
                                </div>
                                <div className="font-semibold text-slate-900">{printRecord.recipientName}</div>
                                <div className="font-mono font-medium tabular-nums text-slate-800">{printRecord.recipientPhone}</div>
                                <div className="text-slate-600 line-clamp-2">{printRecord.address}</div>
                            </div>
                        </div>

                        {/* Danh sách cá thể Serial đã gán */}
                        <div className="space-y-2">
                            <div className="text-xs font-semibold text-slate-800 flex items-center justify-between tabular-nums">
                                <span>Danh sách sản phẩm & Mã Serial xuất kho</span>
                                <span className="text-slate-500 font-normal">
                                    {printRecord.assignedSerials.length} serial
                                </span>
                            </div>
                            <div className="border border-slate-200 rounded-md overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                                        <tr>
                                            <th className="py-2 px-3 text-center w-10">#</th>
                                            <th className="py-2 px-3 text-left">Tên sản phẩm</th>
                                            <th className="py-2 px-3 text-left">Mã Serial</th>
                                            <th className="py-2 px-3 text-right">Ngày nhập</th>
                                            <th className="py-2 px-3 text-right">Giá trị</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200/80">
                                        {isLoadingPrintRows ? (
                                            <tr>
                                                <td colSpan={5} className="py-6 px-3 text-center text-xs text-slate-500">
                                                    Đang tải chi tiết sản phẩm & linh kiện...
                                                </td>
                                            </tr>
                                        ) : (
                                            printRows.map((row) => {
                                                if (row.rowType === 'pc_bundle') {
                                                    return (
                                                        <tr key={row.key} className="bg-slate-50/80">
                                                            <td className="py-2 px-3 text-center text-slate-500 font-mono tabular-nums text-xs font-semibold">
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
                                                            <td className="py-2 px-3 text-right text-slate-400 text-xs">—</td>
                                                            <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                                                {row.price !== null ? formatVND(row.price) : '—'}
                                                            </td>
                                                        </tr>
                                                    );
                                                }

                                                if (row.rowType === 'pc_component') {
                                                    return (
                                                        <tr key={row.key} className="bg-white hover:bg-slate-50/60">
                                                            <td className="py-1.5 px-3 text-center text-xs text-slate-300"></td>
                                                            <td className="py-1.5 pl-7 pr-3 text-xs text-slate-700">
                                                                <span className="text-slate-400 mr-1.5">↳</span>
                                                                <span>{row.productName}</span>
                                                                {row.quantity > 1 && (
                                                                    <span className="ml-1 text-slate-500">(×{row.quantity})</span>
                                                                )}
                                                            </td>
                                                            <td className="py-1.5 px-3 font-mono font-medium tabular-nums text-slate-800 text-xs">
                                                                {row.serialNumber || <span className="text-slate-400 font-sans">—</span>}
                                                            </td>
                                                            <td className="py-1.5 px-3 text-right text-slate-500 text-xs tabular-nums whitespace-nowrap">
                                                                {row.receiptDate || '—'}
                                                            </td>
                                                            <td className="py-1.5 px-3 text-right text-xs text-slate-400"></td>
                                                        </tr>
                                                    );
                                                }

                                                return (
                                                    <tr key={row.key} className="hover:bg-slate-50">
                                                        <td className="py-2 px-3 text-center text-slate-400 font-mono tabular-nums text-xs">
                                                            {row.indexNumber}
                                                        </td>
                                                        <td className="py-2 px-3 font-medium text-slate-900">
                                                            {row.productName}
                                                            {row.quantity > 1 && (
                                                                <span className="ml-1 text-xs text-slate-500">(×{row.quantity})</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 font-mono font-semibold tabular-nums text-slate-900">
                                                            {row.serialNumber || '—'}
                                                        </td>
                                                        <td className="py-2 px-3 text-right text-slate-600 text-xs tabular-nums whitespace-nowrap">
                                                            {row.receiptDate || 'FIFO'}
                                                        </td>
                                                        <td className="py-2 px-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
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

                        {/* Thông số kiện hàng */}
                        <div className="border border-slate-200 rounded-md bg-slate-50/60 grid grid-cols-3 divide-x divide-slate-200 text-center text-xs tabular-nums">
                            <div className="p-2.5">
                                <div className="text-[10px] text-slate-500">Kích thước</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{printRecord.boxDimensionsCm || '45x35x25 cm'}</div>
                            </div>
                            <div className="p-2.5">
                                <div className="text-[10px] text-slate-500">Trọng lượng</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{printRecord.boxWeightKg || 3.2} kg</div>
                            </div>
                            <div className="p-2.5 bg-rose-50/70 text-rose-700">
                                <div className="text-[10px] uppercase font-semibold">Cảnh báo</div>
                                <div className="font-semibold mt-0.5">HÀNG DỄ VỠ</div>
                            </div>
                        </div>

                        {/* Chữ ký hai bên */}
                        <div className="grid grid-cols-2 gap-8 pt-4 border-t border-slate-200 text-xs text-center">
                            <div className="space-y-10">
                                <p className="font-semibold text-slate-700">Thủ kho đóng gói</p>
                                <p className="font-semibold text-slate-900">{printRecord.warehouseStaffName}</p>
                            </div>
                            <div className="space-y-10">
                                <p className="font-semibold text-slate-700">Đơn vị vận chuyển (Ký nhận)</p>
                                <p className="text-slate-400 italic">(Ký và ghi rõ họ tên)</p>
                            </div>
                        </div>
                    </div>
                </AdminModal>
            )}

            {/* ======================================================== */}
            {/* MODAL ĐÓNG GÓI PHIẾU HOÀN HÀNG NCC                       */}
            {/* ======================================================== */}
            {returnPackTarget && (
                <AdminModal
                    isOpen={isReturnPackModalOpen}
                    onClose={() => setIsReturnPackModalOpen(false)}
                    title={
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span>Đóng gói hoàn hàng NCC</span>
                            <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                                {returnPackTarget.code}
                            </span>
                        </div>
                    }
                    subtitle={`NCC: ${returnPackTarget.supplierName} • ${returnPackTarget.totalQuantity} Serial`}
                    size="lg"
                    footer={
                        <AdminModalFooter
                            onCancel={() => setIsReturnPackModalOpen(false)}
                            onSubmit={handleConfirmReturnPack}
                            cancelText="Hủy"
                            submitText="Xác nhận đóng gói"
                            submitIcon={CheckCircle2}
                            isSubmitting={isSubmittingReturnPack}
                        />
                    }
                >
                    <div className="space-y-4 text-xs">
                        {returnPackTarget.managerNotes && (
                            <div className="p-3.5 bg-slate-50/60 border border-slate-200 rounded-md text-slate-700 space-y-1">
                                <div className="font-semibold text-slate-800">Yêu cầu từ Quản lý cửa hàng</div>
                                <p className="leading-relaxed">{returnPackTarget.managerNotes}</p>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <AdminLabel className="tabular-nums">
                                Danh sách Serial lỗi cần đóng gói ({returnPackTarget.items.length})
                            </AdminLabel>
                            <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-200/80 max-h-52 overflow-y-auto">
                                {returnPackTarget.items.map((it) => (
                                    <div key={it.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                        <div className="min-w-0">
                                            <span className="font-mono font-semibold tabular-nums text-slate-900">
                                                {it.serialNumber}
                                            </span>
                                            <span className="text-slate-500 ml-2 truncate">{it.productName}</span>
                                        </div>
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                            Đã kiểm
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            <div className="md:col-span-5">
                                <AdminLabel>Nhân viên kho đóng gói</AdminLabel>
                                <AdminInput
                                    type="text"
                                    value={warehouseStaff}
                                    disabled
                                    readOnly
                                    className="bg-slate-50 text-slate-700 cursor-not-allowed"
                                />
                            </div>
                            <div className="md:col-span-7">
                                <AdminLabel>Quy cách & Ghi chú đóng gói</AdminLabel>
                                <AdminTextarea
                                    rows={2}
                                    value={returnPackNotes}
                                    onChange={(e) => setReturnPackNotes(e.target.value)}
                                    placeholder="Ghi chú quy chuẩn đóng gói thùng xốp, dán tem niêm phong..."
                                />
                            </div>
                        </div>
                    </div>
                </AdminModal>
            )}
        </div>
    );
}
