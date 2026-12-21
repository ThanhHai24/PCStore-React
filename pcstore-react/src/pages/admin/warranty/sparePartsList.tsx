import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Component,
    Boxes,
    Search,
    RefreshCw,
    Download,
    Eye,
    RotateCcw,
    CheckCircle2,
    Clock,
    XCircle,
    Barcode,
    DollarSign,
    ClipboardList,
    User,
    Calendar,
    ArrowRight,
    Sparkles,
    Plus,
    X,
    Trash2,
    AlertCircle,
    Loader2,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import { AdminTable, AdminActionDropdown, type Column } from '../../../components/admin/common/table';
import {
    AdminModal,
    AdminModalFooter,
    AdminInput,
    AdminButton,
    AdminLabel,
} from '../../../components/admin/common/modal';
import { AdminConfirmModal } from '../../../components/admin/common/confirmModal';
import { useToast } from '../../../components/admin/common/toast';
import { usePermission } from '../../../hooks/usePermission';
import { PERMISSIONS } from '../../../config/rbac';
import { adminWarrantyService } from '../../../services/adminWarrantyService';
import { adminGoodsReceiptService } from '../../../services/adminGoodsReceiptService';
import type { SparePartItem, WarrantyRequestStatus } from '../../../types/adminWarranty';
import type { ProductSerialResponse } from '../../../types/adminGoodsReceipt';
import { formatVND } from '../../../utils/format';

interface AssignedSerialEntry {
    id?: number;
    serialNumber: string;
}

type PartStepTargetStatus = 'RESERVED' | 'INSTALLED' | 'RETURNED' | 'CANCELLED';

const normalizePartStatus = (
    status: SparePartItem['status']
): 'PENDING' | 'RESERVED' | 'INSTALLED' | 'RETURNED' | 'CANCELLED' => {
    if (status === 'PENDING' || status === 0) return 'PENDING';
    if (status === 'RESERVED' || status === 1) return 'RESERVED';
    if (status === 'INSTALLED' || status === 2) return 'INSTALLED';
    if (status === 'RETURNED' || status === 3) return 'RETURNED';
    return 'CANCELLED';
};

const PART_STEP_CONFIG: Record<
    PartStepTargetStatus,
    {
        title: string;
        confirmText: string;
        description: string;
        successLabel: string;
        variant: 'primary' | 'success' | 'warning' | 'danger';
    }
> = {
    RESERVED: {
        title: 'Xác nhận duyệt giữ kho',
        confirmText: 'Duyệt giữ kho',
        description: 'Linh kiện sẽ được chuyển sang trạng thái Đã giữ kho cho ca sửa chữa này.',
        successLabel: 'Đã giữ kho',
        variant: 'primary',
    },
    INSTALLED: {
        title: 'Xác nhận đã lắp vào máy',
        confirmText: 'Xác nhận đã lắp',
        description: 'Linh kiện sẽ được ghi nhận là Đã lắp vào thiết bị khách hàng.',
        successLabel: 'Đã lắp vào máy',
        variant: 'success',
    },
    RETURNED: {
        title: 'Xác nhận hoàn trả linh kiện về kho',
        confirmText: 'Hoàn trả kho',
        description: 'Linh kiện và các mã Serial đã gán (nếu có) sẽ được hoàn trả lại kho.',
        successLabel: 'Đã hoàn kho',
        variant: 'warning',
    },
    CANCELLED: {
        title: 'Xác nhận hủy cấp linh kiện',
        confirmText: 'Xác nhận hủy',
        description: 'Yêu cầu cấp linh kiện này sẽ bị hủy và giải phóng Serial đang giữ (nếu có).',
        successLabel: 'Đã hủy',
        variant: 'danger',
    },
};

const isPartAssignableStatus = (status: SparePartItem['status']) =>
    status === 'PENDING' || status === 0 || status === 'RESERVED' || status === 1;

const isRequestLockedStatus = (status?: WarrantyRequestStatus | null) =>
    status === 'COMPLETED' || status === 3 || status === 'REJECTED' || status === 2;

// Helper format VND
export default function SparePartsList() {
    const navigate = useNavigate();
    const { addToast } = useToast();
    const { hasPermission } = usePermission();
    const canViewTechnicalHandling = hasPermission(PERMISSIONS.TECHNICAL_PROCESSING_VIEW);

    // Data State
    const [loading, setLoading] = useState<boolean>(true);
    const [parts, setParts] = useState<SparePartItem[]>([]);
    const [totalElements, setTotalElements] = useState<number>(0);
    const [totalPages, setTotalPages] = useState<number>(1);
    const [page, setPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10);

    // Filters
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [filters, setFilters] = useState<Record<string, string>>({
        status: '',
    });
    const [quickStatusTab, setQuickStatusTab] = useState<string>('ALL');

    // Confirm Step Transition Modal
    const [pendingStepAction, setPendingStepAction] = useState<{
        part: SparePartItem;
        targetStatus: PartStepTargetStatus;
    } | null>(null);
    const [isUpdating, setIsUpdating] = useState<boolean>(false);

    // Modals - Assign / Remove Serials
    const [isSerialModalOpen, setIsSerialModalOpen] = useState<boolean>(false);
    const [serialTargetPart, setSerialTargetPart] = useState<SparePartItem | null>(null);
    const [loadingSerialModal, setLoadingSerialModal] = useState<boolean>(false);
    const [availableSerials, setAvailableSerials] = useState<ProductSerialResponse[]>([]);
    const [assignedSerialEntries, setAssignedSerialEntries] = useState<AssignedSerialEntry[]>([]);
    const [selectedSerialNumbers, setSelectedSerialNumbers] = useState<string[]>([]);
    const [serialScanInput, setSerialScanInput] = useState<string>('');
    const [availableSerialSearch, setAvailableSerialSearch] = useState<string>('');
    const [parentRequestStatus, setParentRequestStatus] = useState<WarrantyRequestStatus | null>(null);
    const [isAssigningSerials, setIsAssigningSerials] = useState<boolean>(false);
    const [removingSerialId, setRemovingSerialId] = useState<number | null>(null);

    // Fetch spare parts (server-side pagination & filtering)
    const fetchParts = useCallback(async () => {
        setLoading(true);
        try {
            const res = await adminWarrantyService.getSparePartsPage({
                keyword: searchQuery.trim() || undefined,
                status: filters.status || undefined,
                page: page - 1,
                size: pageSize,
            });
            setParts(res.content || []);
            const total = res.totalElements ?? (res.content?.length || 0);
            setTotalElements(total);
            setTotalPages(Math.max(1, res.totalPages || Math.ceil(total / pageSize)));
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Lỗi tải dữ liệu',
                message: error.message || 'Không thể tải danh sách linh kiện bảo hành',
            });
        } finally {
            setLoading(false);
        }
    }, [searchQuery, filters.status, page, pageSize, addToast]);

    const [tabCounts, setTabCounts] = useState({
        total: 0,
        pending: 0,
        reserved: 0,
        installed: 0,
        returned: 0,
    });

    const fetchTabCounts = useCallback(async () => {
        try {
            const [allRes, pendingRes, reservedRes, installedRes, returnedRes] = await Promise.all([
                adminWarrantyService.getSparePartsPage({ page: 0, size: 1 }),
                adminWarrantyService.getSparePartsPage({ status: 'PENDING', page: 0, size: 1 }),
                adminWarrantyService.getSparePartsPage({ status: 'RESERVED', page: 0, size: 1 }),
                adminWarrantyService.getSparePartsPage({ status: 'INSTALLED', page: 0, size: 1 }),
                adminWarrantyService.getSparePartsPage({ status: 'RETURNED', page: 0, size: 1 }),
            ]);
            setTabCounts({
                total: Number(allRes.totalElements ?? 0),
                pending: Number(pendingRes.totalElements ?? 0),
                reserved: Number(reservedRes.totalElements ?? 0),
                installed: Number(installedRes.totalElements ?? 0),
                returned: Number(returnedRes.totalElements ?? 0),
            });
        } catch {
            // Giữ nguyên số lượng cũ nếu lỗi mạng tạm thời
        }
    }, []);

    useEffect(() => {
        fetchParts();
    }, [fetchParts]);

    useEffect(() => {
        fetchTabCounts();
    }, [fetchTabCounts]);

    // KPI Metrics (tổng thực tế từ Backend, độc lập với tab & phân trang)
    const stats = useMemo(() => {
        const totalCost = parts.reduce((acc, cur) => acc + (cur.totalCost || 0), 0);
        return {
            total: tabCounts.total,
            pending: tabCounts.pending,
            reserved: tabCounts.reserved,
            installed: tabCounts.installed,
            returned: tabCounts.returned,
            totalCost,
        };
    }, [parts, tabCounts]);

    // Load serial data for a specific spare part
    const loadSerialModalData = useCallback(
        async (part: SparePartItem) => {
            setLoadingSerialModal(true);
            try {
                const [reqDetail, stockSerialPage] = await Promise.all([
                    adminWarrantyService.getRequestById(part.warrantyRequestId),
                    part.productId
                        ? adminGoodsReceiptService.getActiveSerialsByProduct(part.productId, {
                              status: 'IN_STOCK',
                              page: 0,
                              size: 200,
                          })
                        : Promise.resolve({ content: [] as ProductSerialResponse[] }),
                ]);

                setParentRequestStatus(reqDetail.status);
                const matchedPart = reqDetail.parts?.find((p) => p.id === part.id);
                const currentSerialNumbers = matchedPart?.serialNumbers ?? part.serialNumbers ?? [];
                const currentSerialIds = matchedPart?.productSerialIds ?? [];

                const entries: AssignedSerialEntry[] = currentSerialNumbers.map((sn, idx) => ({
                    id: currentSerialIds[idx],
                    serialNumber: sn,
                }));

                setAssignedSerialEntries(entries);
                setSelectedSerialNumbers(currentSerialNumbers);
                setAvailableSerials(
                    (stockSerialPage.content || []).filter((s) => !s.terminated && !s.isTerminated)
                );
            } catch (error: any) {
                addToast({
                    type: 'error',
                    title: 'Lỗi tải danh sách serial',
                    message: error.message || 'Không thể tải serial tồn kho của linh kiện này',
                });
            } finally {
                setLoadingSerialModal(false);
            }
        },
        [addToast]
    );

    // Open Assign Serial Modal
    const handleOpenSerialModal = (part: SparePartItem) => {
        if (!part.productId) {
            addToast({
                type: 'warning',
                title: 'Không cần gán serial',
                message: 'Hạng mục dịch vụ sửa chữa không gắn sản phẩm kho nên không cần gán serial.',
            });
            return;
        }
        setSerialTargetPart(part);
        setSerialScanInput('');
        setAvailableSerialSearch('');
        setAssignedSerialEntries([]);
        setSelectedSerialNumbers(part.serialNumbers || []);
        setAvailableSerials([]);
        setParentRequestStatus(null);
        setIsSerialModalOpen(true);
        loadSerialModalData(part);
    };

    const handleCloseSerialModal = () => {
        if (isAssigningSerials || removingSerialId !== null) return;
        setIsSerialModalOpen(false);
        setSerialTargetPart(null);
    };

    const handleAddScannedSerial = () => {
        if (!serialTargetPart) return;
        const clean = serialScanInput.trim();
        if (!clean) return;

        if (selectedSerialNumbers.some((s) => s.toLowerCase() === clean.toLowerCase())) {
            addToast({
                type: 'warning',
                title: 'Trùng số serial',
                message: `Serial "${clean}" đã có trong danh sách chọn.`,
            });
            setSerialScanInput('');
            return;
        }

        if (selectedSerialNumbers.length >= serialTargetPart.quantity) {
            addToast({
                type: 'warning',
                title: 'Đã đủ số lượng serial',
                message: `Linh kiện này chỉ cần đúng ${serialTargetPart.quantity} serial. Hãy gỡ bớt serial cũ trước khi thêm mới.`,
            });
            return;
        }

        setSelectedSerialNumbers((prev) => [...prev, clean]);
        setSerialScanInput('');
    };

    const handleToggleAvailableSerial = (serialNumber: string) => {
        if (!serialTargetPart) return;
        const exists = selectedSerialNumbers.includes(serialNumber);
        if (exists) {
            setSelectedSerialNumbers((prev) => prev.filter((s) => s !== serialNumber));
            return;
        }
        if (selectedSerialNumbers.length >= serialTargetPart.quantity) {
            addToast({
                type: 'warning',
                title: 'Đã đủ số lượng serial',
                message: `Chỉ được chọn tối đa ${serialTargetPart.quantity} serial cho linh kiện này.`,
            });
            return;
        }
        setSelectedSerialNumbers((prev) => [...prev, serialNumber]);
    };

    const handleRemoveSelectedSerialChip = (serialNumber: string) => {
        setSelectedSerialNumbers((prev) => prev.filter((s) => s !== serialNumber));
    };

    const handleConfirmAssignSerials = async () => {
        if (!serialTargetPart) return;
        if (selectedSerialNumbers.length !== serialTargetPart.quantity) {
            addToast({
                type: 'warning',
                title: 'Số lượng serial chưa khớp',
                message: `Cần chọn đúng ${serialTargetPart.quantity} serial (hiện có ${selectedSerialNumbers.length}).`,
            });
            return;
        }

        setIsAssigningSerials(true);
        try {
            await adminWarrantyService.assignSerialsToPart(
                serialTargetPart.warrantyRequestId,
                serialTargetPart.id,
                selectedSerialNumbers
            );
            addToast({
                type: 'success',
                title: 'Đã gán serial thành công',
                message: `Đã gán ${selectedSerialNumbers.length} serial cho "${serialTargetPart.productName}" (phiếu ${serialTargetPart.requestCode}).`,
            });
            setIsSerialModalOpen(false);
            setSerialTargetPart(null);
            fetchParts();
            fetchTabCounts();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Gán serial thất bại',
                message: error.message || 'Không thể gán serial cho linh kiện bảo hành',
            });
        } finally {
            setIsAssigningSerials(false);
        }
    };

    const handleRemoveAssignedSerial = async (entry: AssignedSerialEntry) => {
        if (!serialTargetPart || !entry.id) return;
        setRemovingSerialId(entry.id);
        try {
            await adminWarrantyService.removeSerialFromPart(
                serialTargetPart.warrantyRequestId,
                serialTargetPart.id,
                entry.id
            );
            addToast({
                type: 'success',
                title: 'Đã gỡ serial về kho',
                message: `Serial "${entry.serialNumber}" đã được hoàn trả về trạng thái IN_STOCK.`,
            });
            await Promise.all([loadSerialModalData(serialTargetPart), fetchParts(), fetchTabCounts()]);
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Gỡ serial thất bại',
                message: error.message || `Không thể gỡ serial "${entry.serialNumber}"`,
            });
        } finally {
            setRemovingSerialId(null);
        }
    };

    const filteredAvailableSerials = useMemo(() => {
        const kw = availableSerialSearch.trim().toLowerCase();
        if (!kw) return availableSerials;
        return availableSerials.filter((s) => s.serialNumber.toLowerCase().includes(kw));
    }, [availableSerials, availableSerialSearch]);

    const isSerialModalLocked =
        isRequestLockedStatus(parentRequestStatus) ||
        (serialTargetPart ? !isPartAssignableStatus(serialTargetPart.status) : true);

    // Open Step Confirmation Modal
    const handleOpenStepConfirm = (part: SparePartItem, targetStatus: PartStepTargetStatus) => {
        setPendingStepAction({ part, targetStatus });
    };

    // Execute Step Transition
    const handleConfirmStepAction = async () => {
        if (!pendingStepAction) return;
        const { part, targetStatus } = pendingStepAction;
        const stepCfg = PART_STEP_CONFIG[targetStatus];
        setIsUpdating(true);
        try {
            await adminWarrantyService.updatePartStatus(part.warrantyRequestId, part.id, targetStatus);
            addToast({
                type: 'success',
                title: 'Đã cập nhật linh kiện',
                message: `Linh kiện "${part.productName}" đã chuyển sang trạng thái ${stepCfg.successLabel}.`,
            });
            setPendingStepAction(null);
            fetchParts();
            fetchTabCounts();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Cập nhật thất bại',
                message: error.message || 'Lỗi cập nhật trạng thái linh kiện',
            });
        } finally {
            setIsUpdating(false);
        }
    };

    // Export CSV
    const handleExport = () => {
        if (parts.length === 0) {
            addToast({ type: 'warning', title: 'Chưa có dữ liệu', message: 'Không có linh kiện thay thế nào để xuất CSV.' });
            return;
        }

        const headers = ['Mã linh kiện', 'Tên linh kiện', 'Mã phiếu WR', 'Serial linh kiện', 'Số lượng', 'Đơn giá', 'Tổng tiền', 'Kỹ thuật viên', 'Trạng thái'];
        const csvRows = parts.map((p) => [
            `"${p.productCode}"`,
            `"${p.productName.replace(/"/g, '""')}"`,
            `"${p.requestCode}"`,
            `"${p.serialNumbers.join(', ')}"`,
            p.quantity,
            p.unitCost,
            p.totalCost,
            `"${p.assignedTechnician || ''}"`,
            p.status,
        ]);

        const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `linh-kien-thay-the-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        addToast({ type: 'success', title: 'Đã xuất file CSV', message: `Đã xuất ${parts.length} linh kiện thay thế ra file CSV.` });
    };

    // Restrained 6px status dot indicator (no colorful rounded-full pills)
    const renderPartStatusIndicator = (st: SparePartItem['status']) => {
        if (st === 'PENDING' || st === 0) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    <span>Chờ duyệt xuất</span>
                </span>
            );
        }
        if (st === 'RESERVED' || st === 1) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>Đã giữ kho</span>
                </span>
            );
        }
        if (st === 'INSTALLED' || st === 2) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                    <span>Đã lắp vào máy</span>
                </span>
            );
        }
        if (st === 'RETURNED' || st === 3) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                    <span>Đã hoàn kho</span>
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <span>Đã hủy</span>
            </span>
        );
    };

    // Table Columns
    const columns: Column<SparePartItem>[] = [
        {
            key: 'productName',
            header: 'Linh kiện & Mã',
            render: (item) => (
                <div className="max-w-[260px] space-y-0.5">
                    <div className="text-xs font-medium text-slate-900 truncate" title={item.productName}>
                        {item.productName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Mã: {item.productCode}
                    </div>
                </div>
            ),
        },
        {
            key: 'requestCode',
            header: 'Phiếu BH & Serial',
            render: (item) => (
                <div className="space-y-1 min-w-[160px]">
                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {item.requestCode}
                    </div>
                    {item.serialNumbers && item.serialNumbers.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                            {item.serialNumbers.map((sn) => (
                                <span
                                    key={sn}
                                    className="inline-block font-mono text-[11px] text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded-md border border-slate-200 tabular-nums"
                                >
                                    {sn}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <span className="text-[11px] text-amber-600">
                            {item.productId ? `Chưa gắn serial (0/${item.quantity})` : 'Không cần serial'}
                        </span>
                    )}
                </div>
            ),
        },
        {
            key: 'assignedTechnician',
            header: 'Kỹ thuật thực hiện',
            render: (item) => (
                <span className="text-xs text-slate-800 whitespace-nowrap">
                    {item.assignedTechnician || <span className="text-slate-400">Chưa phân công</span>}
                </span>
            ),
        },
        {
            key: 'quantity',
            header: 'SL',
            align: 'right',
            render: (item) => (
                <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {item.quantity}
                </span>
            ),
        },
        {
            key: 'totalCost',
            header: 'Đơn giá / Thành tiền',
            align: 'right',
            render: (item) => (
                <div className="space-y-0.5 text-right tabular-nums whitespace-nowrap">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                        {formatVND(item.totalCost)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                        {formatVND(item.unitCost)} / cái
                    </div>
                </div>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (item) => renderPartStatusIndicator(item.status),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (item) => {
                const status = normalizePartStatus(item.status);
                const hasProduct = Boolean(item.productId);
                const hasAssignedSerials = Boolean(item.serialNumbers && item.serialNumbers.length > 0);
                const hasEnoughSerials = (item.serialNumbers?.length ?? 0) >= item.quantity;
                const actions = [];

                if (status === 'PENDING') {
                    if (hasProduct) {
                        actions.push({
                            key: 'assign-serials',
                            label: hasAssignedSerials ? 'Đổi / Gỡ Serial' : 'Gán Serial từ kho',
                            icon: Barcode,
                            variant: 'primary' as const,
                            highlight: !hasEnoughSerials,
                            onClick: () => handleOpenSerialModal(item),
                        });
                    }
                    if (!hasProduct || hasEnoughSerials) {
                        actions.push({
                            key: 'reserve-part',
                            label: 'Duyệt giữ kho',
                            icon: CheckCircle2,
                            variant: 'success' as const,
                            highlight: true,
                            onClick: () => handleOpenStepConfirm(item, 'RESERVED'),
                        });
                    }
                    actions.push({
                        key: 'cancel-part',
                        label: 'Hủy linh kiện',
                        icon: XCircle,
                        variant: 'danger' as const,
                        onClick: () => handleOpenStepConfirm(item, 'CANCELLED'),
                    });
                } else if (status === 'RESERVED') {
                    actions.push({
                        key: 'install-part',
                        label: 'Xác nhận đã lắp',
                        icon: CheckCircle2,
                        variant: 'success' as const,
                        highlight: true,
                        onClick: () => handleOpenStepConfirm(item, 'INSTALLED'),
                    });
                    if (hasProduct) {
                        actions.push({
                            key: 'assign-serials',
                            label: 'Đổi / Gỡ Serial',
                            icon: Barcode,
                            variant: 'default' as const,
                            onClick: () => handleOpenSerialModal(item),
                        });
                    }
                    actions.push({
                        key: 'return-part',
                        label: 'Hoàn trả kho',
                        icon: RotateCcw,
                        variant: 'warning' as const,
                        onClick: () => handleOpenStepConfirm(item, 'RETURNED'),
                    });
                    actions.push({
                        key: 'cancel-part',
                        label: 'Hủy linh kiện',
                        icon: XCircle,
                        variant: 'danger' as const,
                        onClick: () => handleOpenStepConfirm(item, 'CANCELLED'),
                    });
                }

                if (actions.length === 0) {
                    return <span className="text-xs text-slate-400">—</span>;
                }

                return <AdminActionDropdown maxInline={2} actions={actions} />;
            },
        },
    ];

    // Filter fields
    const filterFields: FilterField[] = [
        {
            name: 'status',
            label: 'Trạng thái linh kiện',
            type: 'select',
            placeholder: 'Tất cả trạng thái',
            options: [
                { label: 'Tất cả trạng thái', value: '' },
                { label: 'Chờ duyệt xuất', value: 'PENDING' },
                { label: 'Đang giữ kho', value: 'RESERVED' },
                { label: 'Đã lắp vào máy', value: 'INSTALLED' },
                { label: 'Đã hoàn kho', value: 'RETURNED' },
                { label: 'Đã hủy', value: 'CANCELLED' },
            ],
        },
    ];

    const quickTabs = [
        { key: 'ALL', label: 'Tất cả linh kiện', count: stats.total },
        { key: 'PENDING', label: 'Chờ gán serial', count: stats.pending },
        { key: 'RESERVED', label: 'Đang giữ kho', count: stats.reserved },
        { key: 'INSTALLED', label: 'Đã lắp vào máy', count: stats.installed },
        { key: 'RETURNED', label: 'Đã hoàn kho', count: stats.returned },
    ];

    const handleTabChange = (key: string) => {
        setQuickStatusTab(key);
        setFilters((prev) => ({
            ...prev,
            status: key === 'ALL' ? '' : key,
        }));
        setPage(1);
    };

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý linh kiện thay thế
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                        {stats.total} linh kiện · {stats.pending} chờ gán serial · {stats.reserved} đang giữ kho · {stats.installed} đã lắp · {formatVND(stats.totalCost)}
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <AdminButton
                        variant="secondary"
                        icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />}
                        onClick={fetchParts}
                    >
                        Làm mới
                    </AdminButton>
                    <AdminButton variant="secondary" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
                        Xuất file
                    </AdminButton>
                    {canViewTechnicalHandling && (
                        <AdminButton
                            variant="primary"
                            icon={<ClipboardList className="w-4 h-4" />}
                            onClick={() => navigate('/admin/warranty/technical-handling')}
                        >
                            Ca kỹ thuật đang xử lý
                        </AdminButton>
                    )}
                </div>
            </div>

            {/* Quick Status Tabs */}
            <div className="flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar border-b border-slate-200">
                {quickTabs.map((tab) => {
                    const isActive = quickStatusTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => handleTabChange(tab.key)}
                            className={`pb-2.5 text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-2 border-b-2 -mb-px cursor-pointer focus-visible:outline-none focus-visible:text-blue-600 ${
                                isActive
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-900'
                            }`}
                        >
                            <span>{tab.label}</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${
                                    isActive ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'
                                }`}
                            >
                                {tab.count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Filter & Table */}
            <div className="space-y-4">
                <AdminFilter
                    fields={filterFields}
                    searchPlaceholder="Tìm theo tên linh kiện, mã linh kiện, mã phiếu WR, serial..."
                    searchQuery={searchQuery}
                    onSearchChange={(v) => {
                        setSearchQuery(v);
                        setPage(1);
                    }}
                    values={filters}
                    onFilterChange={(vals) => {
                        const nextFilters = { ...filters, ...vals };
                        setFilters(nextFilters);
                        setQuickStatusTab(nextFilters.status || 'ALL');
                        setPage(1);
                    }}
                    onReset={() => {
                        setSearchQuery('');
                        setFilters({ status: '' });
                        setQuickStatusTab('ALL');
                        setPage(1);
                    }}
                />

                <AdminTable
                    columns={columns}
                    data={parts}
                    rowKey="id"
                    loading={loading}
                    totalItems={totalElements}
                    currentPage={page}
                    pageSize={pageSize}
                    totalPages={totalPages}
                    pageSizeOptions={[5, 10, 15, 20, 50]}
                    onPageChange={(p) => setPage(p)}
                    onPageSizeChange={(s) => {
                        setPageSize(s);
                        setPage(1);
                    }}
                    emptyText="Chưa có linh kiện thay thế nào trong danh sách"
                />
            </div>

            {/* Modal Assign / Remove Serials */}
            <AdminModal
                isOpen={isSerialModalOpen}
                onClose={handleCloseSerialModal}
                title="Gán Serial linh kiện bảo hành từ kho"
                size="lg"
                footer={
                    <AdminModalFooter
                        onCancel={handleCloseSerialModal}
                        cancelText="Đóng"
                        onSubmit={handleConfirmAssignSerials}
                        isSubmitting={isAssigningSerials}
                        isSubmitDisabled={
                            loadingSerialModal ||
                            isSerialModalLocked ||
                            !serialTargetPart ||
                            selectedSerialNumbers.length !== serialTargetPart.quantity
                        }
                        submitText={`Lưu gán Serial (${selectedSerialNumbers.length}/${serialTargetPart?.quantity ?? 0})`}
                    />
                }
            >
                <div className="space-y-4">
                    {/* Part Summary */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-slate-50/60 border border-slate-200 rounded-md text-xs">
                        <div className="col-span-2">
                            <div className="text-slate-500">Linh kiện</div>
                            <div className="font-semibold text-slate-900 mt-0.5 truncate" title={serialTargetPart?.productName}>
                                {serialTargetPart?.productName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {serialTargetPart?.productCode}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Phiếu bảo hành</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                {serialTargetPart?.requestCode}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Số lượng cần gán</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                {selectedSerialNumbers.length} / {serialTargetPart?.quantity ?? 0} serial
                            </div>
                            <div className="mt-0.5">
                                {serialTargetPart && renderPartStatusIndicator(serialTargetPart.status)}
                            </div>
                        </div>
                    </div>

                    {loadingSerialModal ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            <span>Đang tải danh sách serial tồn kho...</span>
                        </div>
                    ) : (
                        <>
                            {isSerialModalLocked && (
                                <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                                    <span>
                                        Phiếu bảo hành đã hoàn tất/từ chối hoặc linh kiện không ở trạng thái PENDING/RESERVED nên không thể thay đổi serial.
                                    </span>
                                </div>
                            )}

                            {/* Currently Assigned Serials in DB */}
                            {assignedSerialEntries.length > 0 && (
                                <div className="space-y-2">
                                    <AdminLabel>Serial đang giữ cho linh kiện này ({assignedSerialEntries.length})</AdminLabel>
                                    <div className="flex flex-wrap gap-2">
                                        {assignedSerialEntries.map((entry) => (
                                            <div
                                                key={`${entry.id ?? 'sn'}-${entry.serialNumber}`}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50/70 text-xs font-mono text-blue-900"
                                            >
                                                <span>{entry.serialNumber}</span>
                                                {!isSerialModalLocked && entry.id && (
                                                    <button
                                                        type="button"
                                                        disabled={removingSerialId === entry.id}
                                                        onClick={() => handleRemoveAssignedSerial(entry)}
                                                        title="Gỡ serial này và hoàn trả về kho"
                                                        className="text-blue-600 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                                                    >
                                                        {removingSerialId === entry.id ? (
                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        ) : (
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Scan / Manual Input */}
                            {!isSerialModalLocked && (
                                <div className="space-y-1.5">
                                    <AdminLabel>Quét mã vạch hoặc nhập số Serial</AdminLabel>
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1">
                                            <AdminInput
                                                value={serialScanInput}
                                                onChange={(e) => setSerialScanInput(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleAddScannedSerial();
                                                    }
                                                }}
                                                placeholder="Quét hoặc nhập số serial tồn kho rồi nhấn Enter..."
                                            />
                                        </div>
                                        <AdminButton
                                            variant="secondary"
                                            icon={<Plus className="w-4 h-4" />}
                                            onClick={handleAddScannedSerial}
                                            disabled={!serialScanInput.trim()}
                                        >
                                            Thêm
                                        </AdminButton>
                                    </div>
                                </div>
                            )}

                            {/* Selected Serials Preview */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <AdminLabel>
                                        Serial sẽ gán ({selectedSerialNumbers.length}/{serialTargetPart?.quantity ?? 0})
                                    </AdminLabel>
                                    {serialTargetPart && selectedSerialNumbers.length !== serialTargetPart.quantity && (
                                        <span className="text-[11px] text-amber-600 font-medium">
                                            Cần chọn đủ {serialTargetPart.quantity} serial
                                        </span>
                                    )}
                                </div>
                                {selectedSerialNumbers.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/50">
                                        {selectedSerialNumbers.map((sn) => (
                                            <span
                                                key={sn}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-xs text-slate-800"
                                            >
                                                <span>{sn}</span>
                                                {!isSerialModalLocked && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveSelectedSerialChip(sn)}
                                                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                                        title="Bỏ chọn serial"
                                                    >
                                                        <X className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="p-3 rounded-md border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                                        Chưa chọn serial nào. Hãy quét mã hoặc chọn từ danh sách tồn kho bên dưới.
                                    </div>
                                )}
                            </div>

                            {/* Available IN_STOCK Serials Picker */}
                            {!isSerialModalLocked && (
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <AdminLabel>
                                            Serial tồn kho khả dụng (IN_STOCK · {availableSerials.length})
                                        </AdminLabel>
                                        <div className="w-56">
                                            <AdminInput
                                                value={availableSerialSearch}
                                                onChange={(e) => setAvailableSerialSearch(e.target.value)}
                                                placeholder="Lọc nhanh số serial..."
                                            />
                                        </div>
                                    </div>

                                    {filteredAvailableSerials.length > 0 ? (
                                        <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
                                            {filteredAvailableSerials.map((s) => {
                                                const isSelected = selectedSerialNumbers.includes(s.serialNumber);
                                                return (
                                                    <button
                                                        key={s.id}
                                                        type="button"
                                                        onClick={() => handleToggleAvailableSerial(s.serialNumber)}
                                                        className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-blue-50/70 text-blue-900'
                                                                : 'bg-white hover:bg-slate-50 text-slate-800'
                                                        }`}
                                                    >
                                                        <span className="font-mono font-medium tabular-nums">
                                                            {s.serialNumber}
                                                        </span>
                                                        <span
                                                            className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                                                isSelected ? 'text-blue-600' : 'text-emerald-600'
                                                            }`}
                                                        >
                                                            {isSelected ? (
                                                                <>
                                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                                    Đã chọn
                                                                </>
                                                            ) : (
                                                                'Chọn'
                                                            )}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="p-4 rounded-md border border-slate-200 bg-slate-50/40 text-xs text-slate-500 text-center">
                                            {availableSerials.length === 0
                                                ? 'Không có serial nào ở trạng thái IN_STOCK cho linh kiện này.'
                                                : 'Không tìm thấy serial khớp từ khóa lọc.'}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </AdminModal>

            {/* Confirm Step Transition Modal */}
            {pendingStepAction && (() => {
                const { part, targetStatus } = pendingStepAction;
                const stepCfg = PART_STEP_CONFIG[targetStatus];
                return (
                    <AdminConfirmModal
                        isOpen={Boolean(pendingStepAction)}
                        onClose={() => {
                            if (!isUpdating) setPendingStepAction(null);
                        }}
                        onConfirm={handleConfirmStepAction}
                        isLoading={isUpdating}
                        variant={stepCfg.variant}
                        title={stepCfg.title}
                        message={`Thực hiện bước "${stepCfg.confirmText}" cho linh kiện "${part.productName}"?`}
                        description={stepCfg.description}
                        confirmText={stepCfg.confirmText}
                        cancelText="Đóng"
                        itemPreview={{
                            title: part.productName,
                            subtitle: `Phiếu ${part.requestCode} · SL: ${part.quantity} · ${formatVND(part.totalCost)}`,
                            badge: part.productCode,
                        }}
                    />
                );
            })()}
        </div>
    );
}
