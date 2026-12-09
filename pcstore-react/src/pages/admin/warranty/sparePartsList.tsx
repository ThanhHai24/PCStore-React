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
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import { AdminTable, AdminActionDropdown, type Column } from '../../../components/admin/common/table';
import {
    AdminModal,
    AdminModalFooter,
    AdminSelect,
    AdminButton,
    AdminLabel,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { adminWarrantyService } from '../../../services/adminWarrantyService';
import type { SparePartItem } from '../../../types/adminWarranty';

// Helper format VND
function formatVND(amount?: number | null): string {
    if (amount === undefined || amount === null || isNaN(amount)) return '0 ₫';
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

export default function SparePartsList() {
    const navigate = useNavigate();
    const { addToast } = useToast();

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

    // Modals
    const [selectedPart, setSelectedPart] = useState<SparePartItem | null>(null);
    const [isStatusModalOpen, setIsStatusModalOpen] = useState<boolean>(false);
    const [newStatus, setNewStatus] = useState<string>('INSTALLED');
    const [isUpdating, setIsUpdating] = useState<boolean>(false);

    // Assign Serial Modal (Warehouse -> Technical / 1:1 Exchange)
    const [isAssignModalOpen, setIsAssignModalOpen] = useState<boolean>(false);
    const [assignPart, setAssignPart] = useState<SparePartItem | null>(null);
    const [availableSerials, setAvailableSerials] = useState<Array<{ id: number; serialNumber: string; status?: string }>>([]);
    const [loadingSerials, setLoadingSerials] = useState<boolean>(false);
    const [serialInputText, setSerialInputText] = useState<string>('');
    const [isAssigning, setIsAssigning] = useState<boolean>(false);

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

    useEffect(() => {
        fetchParts();
    }, [fetchParts]);

    // KPI Metrics
    const stats = useMemo(() => {
        const total = totalElements || parts.length;
        const reserved = parts.filter((p) => p.status === 'RESERVED' || p.status === 1).length;
        const installed = parts.filter((p) => p.status === 'INSTALLED' || p.status === 2).length;
        const returned = parts.filter((p) => p.status === 'RETURNED' || p.status === 3).length;
        const totalCost = parts.reduce((acc, cur) => acc + (cur.totalCost || 0), 0);
        return { total, reserved, installed, returned, totalCost };
    }, [parts, totalElements]);

    // Open Status Modal
    const handleOpenStatus = (part: SparePartItem) => {
        setSelectedPart(part);
        setNewStatus(String(part.status));
        setIsStatusModalOpen(true);
    };

    // Open Assign Serial Modal
    const handleOpenAssignSerials = async (part: SparePartItem) => {
        setAssignPart(part);
        setSerialInputText((part.serialNumbers || []).join('\n'));
        setAvailableSerials([]);
        setIsAssignModalOpen(true);
        if (!part.productId) return;
        setLoadingSerials(true);
        try {
            const list = await adminWarrantyService.getAvailableInStockSerials(part.productId);
            setAvailableSerials(list);
        } catch (err: any) {
            addToast({
                type: 'warning',
                title: 'Không tải được serial sẵn kho',
                message: err?.message || 'Bạn vẫn có thể nhập serial thủ công',
            });
        } finally {
            setLoadingSerials(false);
        }
    };

    const handleAppendSerial = (serial: string) => {
        const clean = serial.trim();
        if (!clean) return;
        const current = serialInputText
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        if (current.includes(clean)) return;
        if (assignPart && current.length >= assignPart.quantity) {
            addToast({
                type: 'warning',
                title: 'Đủ số lượng',
                message: `Linh kiện này chỉ cần gán tối đa ${assignPart.quantity} serial`,
            });
            return;
        }
        setSerialInputText([...current, clean].join('\n'));
    };

    const handleConfirmAssignSerials = async () => {
        if (!assignPart) return;
        const serialNumbers = Array.from(
            new Set(
                serialInputText
                    .split(/[\n,;]+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
            ),
        );
        if (serialNumbers.length === 0) {
            addToast({ type: 'warning', title: 'Thiếu serial', message: 'Vui lòng nhập hoặc chọn ít nhất 1 serial' });
            return;
        }
        if (serialNumbers.length !== assignPart.quantity) {
            addToast({
                type: 'warning',
                title: 'Số lượng chưa khớp',
                message: `Cần gán đúng ${assignPart.quantity} serial (hiện có ${serialNumbers.length})`,
            });
            return;
        }
        setIsAssigning(true);
        try {
            await adminWarrantyService.assignSerialsToPart(
                assignPart.warrantyRequestId,
                assignPart.id,
                serialNumbers,
            );
            addToast({
                type: 'success',
                title: 'Đã gán Serial xuất kho',
                message: `Đã gán ${serialNumbers.length} serial cho phiếu ${assignPart.requestCode}`,
            });
            setIsAssignModalOpen(false);
            await fetchParts();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Lỗi gán serial',
                message: error.message || 'Không thể gán serial cho linh kiện',
            });
        } finally {
            setIsAssigning(false);
        }
    };

    // Update Status
    const handleConfirmStatus = async () => {
        if (!selectedPart) return;
        setIsUpdating(true);
        try {
            await adminWarrantyService.updatePartStatus(selectedPart.warrantyRequestId, selectedPart.id, newStatus);
            addToast({
                type: 'success',
                title: 'Đã cập nhật linh kiện',
                message: `Linh kiện "${selectedPart.productName}" đã chuyển sang trạng thái ${newStatus}.`,
            });
            setIsStatusModalOpen(false);
            fetchParts();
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
                        <span className="inline-block font-mono text-[11px] text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded-md border border-slate-200 tabular-nums">
                            {item.serialNumbers.join(', ')}
                        </span>
                    ) : (
                        <span className="text-[11px] text-slate-400">Chưa gắn serial</span>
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
                const canAssignSerial =
                    item.productId != null &&
                    (item.status === 'PENDING' || item.status === 'RESERVED' || item.status === 0 || item.status === 1);
                return (
                    <AdminActionDropdown
                        actions={[
                            ...(canAssignSerial
                                ? [
                                      {
                                          key: 'assign-serials',
                                          label: 'Gán Serial xuất kho',
                                          icon: Barcode,
                                          variant: 'primary' as const,
                                          highlight: true,
                                          onClick: () => handleOpenAssignSerials(item),
                                      },
                                  ]
                                : []),
                            {
                                key: 'change-status',
                                label: 'Đổi trạng thái linh kiện',
                                icon: RefreshCw,
                                variant: 'primary',
                                highlight: !canAssignSerial,
                                onClick: () => handleOpenStatus(item),
                            },
                        ]}
                    />
                );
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
                { label: 'Chờ duyệt xuất (PENDING)', value: 'PENDING' },
                { label: 'Đang giữ kho (RESERVED)', value: 'RESERVED' },
                { label: 'Đã lắp vào máy (INSTALLED)', value: 'INSTALLED' },
                { label: 'Đã hoàn kho (RETURNED)', value: 'RETURNED' },
                { label: 'Đã hủy (CANCELLED)', value: 'CANCELLED' },
            ],
        },
    ];

    const quickTabs = [
        { key: 'ALL', label: 'Tất cả linh kiện', count: stats.total },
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
                        {stats.total} linh kiện · {stats.reserved} đang giữ kho · {stats.installed} đã lắp · {formatVND(stats.totalCost)}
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
                    <AdminButton
                        variant="primary"
                        icon={<ClipboardList className="w-4 h-4" />}
                        onClick={() => navigate('/admin/warranty/technical-handling')}
                    >
                        Ca kỹ thuật đang xử lý
                    </AdminButton>
                </div>
            </div>

            {/* Quick Status Tabs */}
            <div className="flex items-center gap-6 overflow-x-auto border-b border-slate-200">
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

            {/* Modal Update Part Status */}
            <AdminModal
                isOpen={isStatusModalOpen}
                onClose={() => setIsStatusModalOpen(false)}
                title="Cập nhật trạng thái linh kiện thay thế"
                size="md"
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsStatusModalOpen(false)}
                        cancelText="Hủy"
                        onSubmit={handleConfirmStatus}
                        isSubmitting={isUpdating}
                        submitText="Lưu"
                    />
                }
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-slate-50/60 border border-slate-200 rounded-md text-xs">
                        <div className="col-span-2">
                            <div className="text-slate-500">Linh kiện</div>
                            <div className="font-semibold text-slate-900 mt-0.5 truncate">{selectedPart?.productName}</div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {selectedPart?.productCode}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Phiếu bảo hành</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                {selectedPart?.requestCode}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Số lượng / Giá trị</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                SL: {selectedPart?.quantity}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatVND(selectedPart?.totalCost)}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-12">
                            <AdminLabel required>Trạng thái mới của linh kiện</AdminLabel>
                            <AdminSelect
                                value={newStatus}
                                onChange={(e) => setNewStatus(e.target.value)}
                                options={[
                                    { label: 'Chờ duyệt xuất kho (PENDING)', value: 'PENDING' },
                                    { label: 'Đang giữ cho ca sửa (RESERVED)', value: 'RESERVED' },
                                    { label: 'Đã lắp ráp vào thiết bị khách (INSTALLED)', value: 'INSTALLED' },
                                    { label: 'Hoàn trả lại kho kỹ thuật (RETURNED)', value: 'RETURNED' },
                                    { label: 'Hủy bỏ cấp linh kiện (CANCELLED)', value: 'CANCELLED' },
                                ]}
                            />
                        </div>
                    </div>
                </div>
            </AdminModal>

            {/* Assign Serial Modal */}
            <AdminModal
                isOpen={isAssignModalOpen}
                onClose={() => !isAssigning && setIsAssignModalOpen(false)}
                title="Gán Serial xuất kho bảo hành / đổi 1:1"
                description={
                    assignPart
                        ? `Phiếu ${assignPart.requestCode} — ${assignPart.productName} (Cần ${assignPart.quantity} serial)`
                        : undefined
                }
                size="md"
                footer={
                    <AdminModalFooter
                        cancelText="Hủy"
                        onCancel={() => setIsAssignModalOpen(false)}
                        onSubmit={handleConfirmAssignSerials}
                        submitText={isAssigning ? 'Đang gán...' : 'Xác nhận xuất kho'}
                        isSubmitting={isAssigning}
                    />
                }
            >
                <div className="space-y-4">
                    <div>
                        <AdminLabel>Chọn nhanh Serial IN_STOCK trong kho</AdminLabel>
                        {loadingSerials ? (
                            <p className="text-xs text-slate-500 py-2">Đang tải danh sách serial sẵn kho...</p>
                        ) : availableSerials.length > 0 ? (
                            <AdminSelect
                                value=""
                                onChange={(e) => handleAppendSerial(e.target.value)}
                                options={[
                                    { label: `-- Chọn serial sẵn kho (${availableSerials.length}) --`, value: '' },
                                    ...availableSerials.map((s) => ({
                                        label: s.serialNumber,
                                        value: s.serialNumber,
                                    })),
                                ]}
                            />
                        ) : (
                            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                Không tìm thấy serial IN_STOCK khả dụng hoặc chưa có tồn kho cho sản phẩm này.
                            </p>
                        )}
                    </div>
                    <div>
                        <AdminLabel required>
                            Danh sách Serial gán (mỗi serial 1 dòng hoặc phân tách dấu phẩy — cần đúng {assignPart?.quantity ?? 1} serial)
                        </AdminLabel>
                        <textarea
                            rows={4}
                            value={serialInputText}
                            onChange={(e) => setSerialInputText(e.target.value)}
                            placeholder="VD: SN-NEW-001"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                        />
                    </div>
                </div>
            </AdminModal>
        </div>
    );
}
