import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormValidation, isBlank } from '../../../hooks/useFormValidation';
import {
    ClipboardList,
    Plus,
    Search,
    RefreshCw,
    Download,
    Eye,
    Printer,
    CheckCircle2,
    Clock,
    XCircle,
    Barcode,
    Phone,
    User,
    Wrench,
    FileText,
    Copy,
    Check,
    AlertCircle,
    Calendar,
    ArrowRight,
    Tag,
    Loader2,
    X,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import {
    AdminTable,
    AdminActionDropdown,
    type Column,
} from '../../../components/admin/common/table';
import {
    AdminModal,
    AdminModalFooter,
    AdminInput,
    AdminButton,
    AdminLabel,
    AdminTextarea,
    type ModalTab,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { adminWarrantyService } from '../../../services/adminWarrantyService';
import type {
    WarrantyRequestItem,
    WarrantyRequestStatus,
    ProductWarrantyItem,
    WarrantyRequestCreateInput,
} from '../../../types/adminWarranty';
import { formatDateTime } from '../../../utils/date';

export default function WarrantyRequestList() {
    const navigate = useNavigate();
    const { addToast } = useToast();

    // Data State
    const [loading, setLoading] = useState<boolean>(true);
    const [requests, setRequests] = useState<WarrantyRequestItem[]>([]);
    const [totalElements, setTotalElements] = useState<number>(0);
    const [page, setPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10);
    const [totalPages, setTotalPages] = useState<number>(1);

    // Filters
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [filters, setFilters] = useState<Record<string, string>>({
        status: '',
    });
    const [quickStatusTab, setQuickStatusTab] = useState<string>('ALL');

    // Modals
    const [selectedRequest, setSelectedRequest] = useState<WarrantyRequestItem | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
    const [isPrintOpen, setIsPrintOpen] = useState<boolean>(false);
    const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
    const [detailTab, setDetailTab] = useState<string>('overview');

    // Create Form State
    const [warrantyCandidates, setWarrantyCandidates] = useState<ProductWarrantyItem[]>([]);
    const [selectedWarranty, setSelectedWarranty] = useState<ProductWarrantyItem | null>(null);
    const [selectedWarrantyId, setSelectedWarrantyId] = useState<string>('');
    const [warrantySearchQuery, setWarrantySearchQuery] = useState<string>('');
    const [isSearchingWarranty, setIsSearchingWarranty] = useState<boolean>(false);
    const [hasSearchedWarranty, setHasSearchedWarranty] = useState<boolean>(false);
    const [isWarrantyDropdownOpen, setIsWarrantyDropdownOpen] = useState<boolean>(false);
    const [highlightedWarrantyIdx, setHighlightedWarrantyIdx] = useState<number>(-1);
    const warrantySearchSeqRef = useRef<number>(0);
    const warrantyPickerRef = useRef<HTMLDivElement>(null);
    const warrantyInputRef = useRef<HTMLInputElement>(null);
    const [issueDescription, setIssueDescription] = useState<string>('');
    const [intakeAccessories, setIntakeAccessories] = useState<string>('Thân máy, vỏ hộp, adapter');
    const [deviceCondition, setDeviceCondition] = useState<string>('Tem ốc nguyên vẹn, trầy nhẹ không đáng kể');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const formatWarrantyOptionLabel = useCallback((w: ProductWarrantyItem) => {
        const product = w.productName || 'Thiết bị';
        const customer = w.customerName ? ` (Khách: ${w.customerName})` : '';
        return `[${w.serialNumber}] - ${product}${customer}`;
    }, []);

    // Copy helper
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const handleCopy = (code: string) => {
        navigator.clipboard.writeText(code);
        setCopiedCode(code);
        setTimeout(() => setCopiedCode(null), 2000);
        addToast({ type: 'info', title: 'Đã sao chép', message: code });
    };

    // Fetch requests
    const fetchRequests = useCallback(async () => {
        setLoading(true);
        try {
            const res = await adminWarrantyService.getAllRequests({
                keyword: searchQuery || undefined,
                status: filters.status ? (filters.status as WarrantyRequestStatus) : undefined,
                page: page - 1,
                size: pageSize,
            });

            setRequests(res.content || []);
            const total = res.totalElements || res.content?.length || 0;
            setTotalElements(total);
            setTotalPages(Math.max(1, res.totalPages || Math.ceil(total / pageSize)));
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Lỗi tải dữ liệu',
                message: error.message || 'Không thể tải danh sách phiếu bảo hành',
            });
        } finally {
            setLoading(false);
        }
    }, [searchQuery, filters.status, page, pageSize, addToast]);

    const [tabCounts, setTabCounts] = useState({
        total: 0,
        pending: 0,
        inProgress: 0,
        completed: 0,
        rejected: 0,
    });

    const fetchTabCounts = useCallback(async () => {
        try {
            const [allRes, pendingRes, inProgressRes, completedRes, rejectedRes] = await Promise.all([
                adminWarrantyService.getAllRequests({ page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'PENDING', page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'IN_PROGRESS', page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'COMPLETED', page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'REJECTED', page: 0, size: 1 }),
            ]);
            setTabCounts({
                total: Number(allRes.totalElements ?? 0),
                pending: Number(pendingRes.totalElements ?? 0),
                inProgress: Number(inProgressRes.totalElements ?? 0),
                completed: Number(completedRes.totalElements ?? 0),
                rejected: Number(rejectedRes.totalElements ?? 0),
            });
        } catch {
            // Giữ nguyên số lượng cũ nếu lỗi mạng tạm thời
        }
    }, []);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    useEffect(() => {
        fetchTabCounts();
    }, [fetchTabCounts]);

    // Open create modal without pre-fetching all warranties
    const handleOpenCreate = () => {
        warrantySearchSeqRef.current += 1;
        setWarrantyCandidates([]);
        setSelectedWarranty(null);
        setSelectedWarrantyId('');
        setWarrantySearchQuery('');
        setIsSearchingWarranty(false);
        setHasSearchedWarranty(false);
        setIsWarrantyDropdownOpen(false);
        setHighlightedWarrantyIdx(-1);
        setIssueDescription('');
        setIntakeAccessories('Thân máy, vỏ hộp, phụ kiện theo máy');
        setDeviceCondition('Ngoại quan đẹp, tem bảo hành niêm phong nguyên vẹn');
        createValidation.resetErrors();
        setIsCreateOpen(true);
    };

    // Debounced remote search for warranty devices (only queries when user enters a keyword)
    useEffect(() => {
        if (!isCreateOpen) return;

        const trimmed = warrantySearchQuery.trim();
        if (!trimmed) {
            warrantySearchSeqRef.current += 1;
            setWarrantyCandidates([]);
            setIsSearchingWarranty(false);
            setHasSearchedWarranty(false);
            setHighlightedWarrantyIdx(-1);
            return;
        }

        // Skip querying again if the input text matches the already-selected warranty
        if (selectedWarranty && trimmed === formatWarrantyOptionLabel(selectedWarranty)) {
            setIsSearchingWarranty(false);
            return;
        }

        const seq = ++warrantySearchSeqRef.current;
        setIsSearchingWarranty(true);

        const timer = window.setTimeout(async () => {
            try {
                const res = await adminWarrantyService.getAllWarranties({
                    keyword: trimmed,
                    page: 0,
                    size: 20,
                });
                if (seq !== warrantySearchSeqRef.current) return;
                const items = res.content || [];
                setWarrantyCandidates(items);
                setHasSearchedWarranty(true);
                setHighlightedWarrantyIdx(items.length > 0 ? 0 : -1);
            } catch (err: any) {
                if (seq !== warrantySearchSeqRef.current) return;
                setWarrantyCandidates([]);
                setHasSearchedWarranty(true);
                setHighlightedWarrantyIdx(-1);
                addToast({
                    type: 'error',
                    title: 'Lỗi tìm kiếm thiết bị',
                    message: err?.response?.data?.message || err?.message || 'Không thể tìm kiếm thiết bị bảo hành.',
                });
            } finally {
                if (seq === warrantySearchSeqRef.current) {
                    setIsSearchingWarranty(false);
                }
            }
        }, 350);

        return () => window.clearTimeout(timer);
    }, [warrantySearchQuery, isCreateOpen, selectedWarranty, formatWarrantyOptionLabel, addToast]);

    // Close warranty search dropdown on outside click
    useEffect(() => {
        if (!isWarrantyDropdownOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (warrantyPickerRef.current && !warrantyPickerRef.current.contains(event.target as Node)) {
                setIsWarrantyDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isWarrantyDropdownOpen]);

    const handleSelectWarrantyCandidate = (item: ProductWarrantyItem) => {
        setSelectedWarranty(item);
        setSelectedWarrantyId(String(item.id));
        setWarrantySearchQuery(formatWarrantyOptionLabel(item));
        setIsWarrantyDropdownOpen(false);
        setHighlightedWarrantyIdx(-1);
        createValidation.clearFieldError('selectedWarrantyId');
    };

    const handleClearWarrantySelection = () => {
        warrantySearchSeqRef.current += 1;
        setSelectedWarranty(null);
        setSelectedWarrantyId('');
        setWarrantySearchQuery('');
        setWarrantyCandidates([]);
        setHasSearchedWarranty(false);
        setIsSearchingWarranty(false);
        setHighlightedWarrantyIdx(-1);
        setIsWarrantyDropdownOpen(true);
        warrantyInputRef.current?.focus();
    };

    const createFormRef = useRef<HTMLFormElement>(null);
    const createValidation = useFormValidation<{
        selectedWarrantyId: string;
        issueDescription: string;
    }>({
        containerRef: createFormRef,
        rules: {
            selectedWarrantyId: (val) => (isBlank(val) ? 'Vui lòng chọn thiết bị được bảo hành' : undefined),
            issueDescription: (val) => (isBlank(val) ? 'Vui lòng nhập mô tả hiện tượng lỗi' : undefined),
        },
    });

    // Submit Create
    const handleSubmitCreate = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!createValidation.validateAll({ selectedWarrantyId, issueDescription })) return;

        setIsSubmitting(true);
        try {
            const chosen = selectedWarranty || warrantyCandidates.find((w) => String(w.id) === selectedWarrantyId);
            const input: WarrantyRequestCreateInput = {
                warrantyId: Number(selectedWarrantyId),
                customerId: chosen?.customerId || 1,
                issueDescription: issueDescription.trim(),
                intakeAccessories: intakeAccessories.trim(),
                deviceCondition: deviceCondition.trim(),
            };

            const created = await adminWarrantyService.createRequest(input);
            addToast({
                type: 'success',
                title: 'Tạo phiếu thành công',
                message: `Đã lập phiếu tiếp nhận bảo hành ${created.requestCode}`,
            });
            setIsCreateOpen(false);
            fetchRequests();
            fetchTabCounts();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Tạo phiếu thất bại',
                message: error.message || 'Không thể tạo phiếu tiếp nhận bảo hành',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    // KPI Metrics (tổng thực tế từ Backend, độc lập với tab & phân trang)
    const stats = tabCounts;

    // Format Date
    // Print Receipt
    const handlePrint = () => {
        window.print();
    };

    // Export CSV
    const handleExport = () => {
        if (requests.length === 0) {
            addToast({ type: 'warning', title: 'Chưa có dữ liệu', message: 'Không có phiếu bảo hành nào để xuất CSV.' });
            return;
        }

        const headers = ['Mã phiếu', 'Ngày nhận', 'Khách hàng', 'SĐT', 'Serial máy lỗi', 'Tên sản phẩm', 'Hiện tượng lỗi', 'Kỹ thuật viên', 'Trạng thái'];
        const csvRows = requests.map((r) => [
            `"${r.requestCode}"`,
            formatDateTime(r.createdDate),
            `"${r.customerName}"`,
            `"${r.customerPhone}"`,
            `"${r.serialNumber}"`,
            `"${r.productName.replace(/"/g, '""')}"`,
            `"${(r.issueDescription || '').replace(/"/g, '""')}"`,
            `"${r.technicianName || 'Chưa phân công'}"`,
            r.status === 'PENDING' || r.status === 0
                ? 'Chờ tiếp nhận'
                : r.status === 'IN_PROGRESS' || r.status === 1
                    ? 'Đang xử lý'
                    : r.status === 'COMPLETED' || r.status === 3
                        ? 'Hoàn tất'
                        : 'Từ chối',
        ]);

        const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `phieu-tiep-nhan-bao-hanh-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        addToast({ type: 'success', title: 'Đã xuất file CSV', message: `Đã xuất ${requests.length} phiếu bảo hành ra file CSV.` });
    };

    // Restrained 6px status dot indicator (no colorful rounded-full pills)
    const renderStatusIndicator = (status: WarrantyRequestItem['status']) => {
        if (status === 'PENDING' || status === 0) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>Chờ tiếp nhận</span>
                </span>
            );
        }
        if (status === 'IN_PROGRESS' || status === 1) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                    <span>Đang xử lý</span>
                </span>
            );
        }
        if (status === 'COMPLETED' || status === 3) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                    <span>Hoàn tất</span>
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <span>Từ chối</span>
            </span>
        );
    };

    // Table Columns
    const columns: Column<WarrantyRequestItem>[] = [
        {
            key: 'requestCode',
            header: 'Phiếu & Serial',
            render: (item) => (
                <div className="space-y-0.5 min-w-[150px]">
                    <div className="flex items-center gap-1 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        <span>{item.requestCode}</span>
                        <button
                            type="button"
                            onClick={() => handleCopy(item.requestCode)}
                            className="p-0.5 hover:bg-slate-100 rounded-md text-slate-400 hover:text-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            title="Sao chép mã phiếu"
                        >
                            {copiedCode === item.requestCode ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                                <Copy className="w-3 h-3" />
                            )}
                        </button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        SN: {item.serialNumber}
                    </div>
                </div>
            ),
        },
        {
            key: 'productName',
            header: 'Sản phẩm',
            render: (item) => (
                <div className="max-w-[220px] text-xs font-medium text-slate-900 line-clamp-2" title={item.productName}>
                    {item.productName}
                </div>
            ),
        },
        {
            key: 'customerName',
            header: 'Khách hàng',
            render: (item) => (
                <div className="space-y-0.5 max-w-[170px]">
                    <div className="text-xs font-medium text-slate-900 truncate">{item.customerName}</div>
                    <div className="text-xs font-mono text-slate-500 tabular-nums">{item.customerPhone}</div>
                </div>
            ),
        },
        {
            key: 'issueDescription',
            header: 'Mô tả lỗi',
            render: (item) => (
                <div className="max-w-[220px] text-xs text-slate-600 line-clamp-2" title={item.issueDescription}>
                    {item.issueDescription}
                </div>
            ),
        },
        {
            key: 'technicianName',
            header: 'Kỹ thuật viên',
            render: (item) => (
                <div className="text-xs whitespace-nowrap">
                    {item.technicianName ? (
                        <span className="font-medium text-slate-800">{item.technicianName}</span>
                    ) : (
                        <span className="text-slate-400">Chưa phân công</span>
                    )}
                </div>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            render: (item) => renderStatusIndicator(item.status),
        },
        {
            key: 'createdDate',
            header: 'Ngày tiếp nhận',
            align: 'right',
            render: (item) => (
                <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatDateTime(item.createdDate)}
                </span>
            ),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (item) => (
                <AdminActionDropdown
                    onView={async () => {
                        setSelectedRequest(item);
                        setDetailTab('overview');
                        setIsDetailOpen(true);
                        try {
                            const fresh = await adminWarrantyService.getRequestById(item.id);
                            setSelectedRequest((prev) =>
                                prev && prev.id === fresh.id ? { ...prev, ...fresh } : prev
                            );
                        } catch {
                            // Keep optimistic row data if detail fetch fails
                        }
                    }}
                    viewLabel="Xem chi tiết phiếu"
                    actions={[
                        {
                            key: 'technical',
                            label: 'Chuyển sang xử lý kỹ thuật',
                            description: 'Mở trang kỹ thuật viên chẩn đoán & sửa chữa',
                            icon: Wrench,
                            variant: 'warning',
                            onClick: () => navigate('/admin/warranty/technical-handling'),
                        },
                        {
                            key: 'print',
                            label: 'In phiếu tiếp nhận',
                            description: 'Xuất bản in biên nhận bảo hành',
                            icon: Printer,
                            variant: 'primary',
                            onClick: () => {
                                setSelectedRequest(item);
                                setIsPrintOpen(true);
                            },
                        },
                    ]}
                />
            ),
        },
    ];

    // Filter fields
    const filterFields: FilterField[] = [
        {
            name: 'status',
            label: 'Trạng thái xử lý',
            type: 'select',
            placeholder: 'Tất cả trạng thái',
            options: [
                { label: 'Tất cả trạng thái', value: '' },
                { label: 'Chờ tiếp nhận', value: 'PENDING' },
                { label: 'Đang xử lý kỹ thuật', value: 'IN_PROGRESS' },
                { label: 'Đã hoàn tất', value: 'COMPLETED' },
                { label: 'Từ chối bảo hành', value: 'REJECTED' },
            ],
        },
    ];

    const quickTabs = [
        { key: 'ALL', label: 'Tất cả phiếu', count: stats.total },
        { key: 'PENDING', label: 'Chờ tiếp nhận', count: stats.pending },
        { key: 'IN_PROGRESS', label: 'Đang xử lý', count: stats.inProgress },
        { key: 'COMPLETED', label: 'Đã hoàn tất', count: stats.completed },
        { key: 'REJECTED', label: 'Từ chối', count: stats.rejected },
    ];

    const handleTabChange = (key: string) => {
        setQuickStatusTab(key);
        setFilters((prev) => ({
            ...prev,
            status: key === 'ALL' ? '' : key,
        }));
        setPage(1);
    };

    const detailTabs: ModalTab[] = [
        { id: 'overview', label: 'Thông tin phiếu nhận', icon: ClipboardList },
        { id: 'technical', label: 'Tiến độ & Linh kiện', icon: Wrench },
    ];

    const activeCandidate = selectedWarranty;

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý yêu cầu bảo hành
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                        {stats.total} phiếu · {stats.pending} chờ tiếp nhận · {stats.inProgress} đang xử lý
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <AdminButton
                        variant="secondary"
                        icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />}
                        onClick={fetchRequests}
                    >
                        Làm mới
                    </AdminButton>
                    <AdminButton variant="secondary" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
                        Xuất file
                    </AdminButton>
                </div>
            </div>

            {/* Quick Status Tabs */}
            <div className="flex items-center gap-5 overflow-x-auto overflow-y-hidden no-scrollbar border-b border-slate-200">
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
                    searchPlaceholder="Tìm kiếm theo mã phiếu WR, số serial, khách hàng, SĐT..."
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
                    actions={
                        <button
                            type="button"
                            onClick={handleOpenCreate}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-md border border-blue-600 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                        >
                            <Plus className="w-3.5 h-3.5 text-white" />
                            <span>Lập phiếu tiếp nhận</span>
                        </button>
                    }
                />

                <AdminTable
                    columns={columns}
                    data={requests}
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
                    emptyText="Chưa có phiếu yêu cầu bảo hành nào"
                />
            </div>

            {/* Modal Create Request */}
            <AdminModal
                isOpen={isCreateOpen}
                onClose={() => setIsCreateOpen(false)}
                title="Lập phiếu tiếp nhận thiết bị bảo hành"
                size="lg"
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsCreateOpen(false)}
                        cancelText="Hủy"
                        onSubmit={handleSubmitCreate}
                        isSubmitting={isSubmitting}
                        submitText="Thêm"
                    />
                }
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-12" ref={warrantyPickerRef}>
                            <AdminLabel required>Chọn thiết bị / Số serial cần bảo hành</AdminLabel>
                            <div className="relative">
                                <div
                                    className={`flex items-center rounded-md border bg-white transition-colors ${
                                        createValidation.errors.selectedWarrantyId
                                            ? 'border-red-500 ring-1 ring-red-500'
                                            : isWarrantyDropdownOpen
                                              ? 'border-blue-600 ring-1 ring-blue-600'
                                              : 'border-slate-300 hover:border-slate-400'
                                    }`}
                                >
                                    <span className="inline-flex items-center pl-3 text-slate-400 shrink-0">
                                        <Search className="w-4 h-4" />
                                    </span>
                                    <input
                                        ref={warrantyInputRef}
                                        type="text"
                                        value={warrantySearchQuery}
                                        placeholder="Nhập số serial, tên sản phẩm, tên hoặc SĐT khách hàng để tìm..."
                                        aria-invalid={Boolean(createValidation.errors.selectedWarrantyId)}
                                        aria-expanded={isWarrantyDropdownOpen}
                                        aria-autocomplete="list"
                                        onFocus={() => setIsWarrantyDropdownOpen(true)}
                                        onBlur={() => {
                                            // Defer blur validation so clicking an option completes first
                                            window.setTimeout(() => {
                                                if (
                                                    warrantyPickerRef.current &&
                                                    !warrantyPickerRef.current.contains(document.activeElement)
                                                ) {
                                                    createValidation.handleBlur('selectedWarrantyId', {
                                                        selectedWarrantyId,
                                                        issueDescription,
                                                    });
                                                }
                                            }, 120);
                                        }}
                                        onChange={(e) => {
                                            const nextVal = e.target.value;
                                            setWarrantySearchQuery(nextVal);
                                            setIsWarrantyDropdownOpen(true);
                                            if (selectedWarranty) {
                                                setSelectedWarranty(null);
                                                setSelectedWarrantyId('');
                                            }
                                            if (createValidation.errors.selectedWarrantyId) {
                                                createValidation.clearFieldError('selectedWarrantyId');
                                            }
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'ArrowDown') {
                                                e.preventDefault();
                                                if (!isWarrantyDropdownOpen) {
                                                    setIsWarrantyDropdownOpen(true);
                                                } else if (warrantyCandidates.length > 0) {
                                                    setHighlightedWarrantyIdx((prev) =>
                                                        (prev + 1) % warrantyCandidates.length
                                                    );
                                                }
                                            } else if (e.key === 'ArrowUp') {
                                                e.preventDefault();
                                                if (warrantyCandidates.length > 0) {
                                                    setHighlightedWarrantyIdx((prev) =>
                                                        (prev - 1 + warrantyCandidates.length) %
                                                        warrantyCandidates.length
                                                    );
                                                }
                                            } else if (e.key === 'Enter' && isWarrantyDropdownOpen) {
                                                const target = warrantyCandidates[highlightedWarrantyIdx];
                                                if (target) {
                                                    e.preventDefault();
                                                    handleSelectWarrantyCandidate(target);
                                                }
                                            } else if (e.key === 'Escape' && isWarrantyDropdownOpen) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setIsWarrantyDropdownOpen(false);
                                            }
                                        }}
                                        className="w-full px-2.5 py-2 font-sans text-sm text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400"
                                    />
                                    <div className="flex items-center pr-2.5 gap-1 shrink-0">
                                        {isSearchingWarranty && (
                                            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                                        )}
                                        {(warrantySearchQuery || selectedWarranty) && (
                                            <button
                                                type="button"
                                                onClick={handleClearWarrantySelection}
                                                className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                                                title="Xóa tìm kiếm / chọn lại"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {isWarrantyDropdownOpen && (
                                    <div
                                        role="listbox"
                                        className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-md shadow-lg max-h-64 overflow-y-auto p-1.5 space-y-0.5"
                                    >
                                        {isSearchingWarranty ? (
                                            <div className="py-6 px-3 flex items-center justify-center gap-2 text-xs text-slate-500">
                                                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                                <span>Đang tìm kiếm thiết bị bảo hành...</span>
                                            </div>
                                        ) : !warrantySearchQuery.trim() ? (
                                            <div className="py-5 px-3 text-center text-xs text-slate-400">
                                                Nhập số serial, tên sản phẩm, tên hoặc SĐT khách hàng để tìm thiết bị
                                            </div>
                                        ) : hasSearchedWarranty && warrantyCandidates.length === 0 ? (
                                            <div className="py-6 px-3 text-center text-xs text-slate-500">
                                                Không tìm thấy thiết bị bảo hành phù hợp với từ khóa &ldquo;{warrantySearchQuery.trim()}&rdquo;
                                            </div>
                                        ) : (
                                            warrantyCandidates.map((w, idx) => {
                                                const isSelected = String(w.id) === selectedWarrantyId;
                                                const isHighlighted = idx === highlightedWarrantyIdx;
                                                return (
                                                    <button
                                                        key={w.id}
                                                        type="button"
                                                        role="option"
                                                        aria-selected={isSelected}
                                                        onMouseEnter={() => setHighlightedWarrantyIdx(idx)}
                                                        onMouseDown={(e) => {
                                                            e.preventDefault();
                                                            handleSelectWarrantyCandidate(w);
                                                        }}
                                                        className={`w-full text-left px-3 py-2 rounded-md transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-blue-50 text-blue-700'
                                                                : isHighlighted
                                                                  ? 'bg-slate-100 text-slate-900'
                                                                  : 'text-slate-900 hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 text-xs">
                                                                <span className="font-mono font-semibold text-slate-900 shrink-0 tabular-nums">
                                                                    [{w.serialNumber}]
                                                                </span>
                                                                <span className="truncate font-medium">
                                                                    {w.productName || 'Thiết bị'}
                                                                </span>
                                                            </div>
                                                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 truncate">
                                                                <span className="truncate">
                                                                    Khách: {w.customerName || '—'}
                                                                </span>
                                                                {w.customerPhone && (
                                                                    <span className="font-mono tabular-nums shrink-0">
                                                                        · {w.customerPhone}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <span
                                                                className={`text-[11px] font-medium tabular-nums ${
                                                                    w.remainingDays > 0
                                                                        ? 'text-emerald-700'
                                                                        : 'text-rose-600'
                                                                }`}
                                                            >
                                                                {w.remainingDays > 0
                                                                    ? `Còn ${w.remainingDays} ngày`
                                                                    : 'Hết hạn'}
                                                            </span>
                                                            {isSelected && (
                                                                <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                                            )}
                                                        </div>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                            {createValidation.errors.selectedWarrantyId && (
                                <p className="mt-1 text-xs text-red-600">
                                    {createValidation.errors.selectedWarrantyId}
                                </p>
                            )}
                        </div>
                    </div>

                    {activeCandidate && (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-slate-50/60 border border-slate-200 rounded-md text-xs">
                            <div>
                                <div className="text-slate-500">Khách hàng</div>
                                <div className="font-semibold text-slate-900 mt-0.5 truncate">
                                    {activeCandidate.customerName}
                                </div>
                                <div className="font-mono text-slate-500 tabular-nums">
                                    {activeCandidate.customerPhone}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500">Số Serial</div>
                                <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 truncate">
                                    {activeCandidate.serialNumber}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500">Thời hạn còn lại</div>
                                <div className="font-semibold text-emerald-700 mt-0.5 tabular-nums">
                                    {activeCandidate.remainingDays} ngày
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                    Hết hạn: {activeCandidate.endDate ? activeCandidate.endDate.slice(0, 10) : '—'}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500">Gói chính sách</div>
                                <div className="font-medium text-slate-900 mt-0.5 line-clamp-2">
                                    {activeCandidate.policyName}
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-12">
                            <AdminTextarea
                                label="Mô tả hiện tượng lỗi khách hàng phản ánh"
                                required
                                rows={3}
                                placeholder="Mô tả chi tiết: máy không lên hình, sập nguồn ngẫu nhiên, cổng mạng không nhận..."
                                value={issueDescription}
                                error={createValidation.errors.issueDescription}
                                onBlur={() => createValidation.handleBlur('issueDescription', { selectedWarrantyId, issueDescription })}
                                onChange={(e) => {
                                    createValidation.clearFieldError('issueDescription');
                                    setIssueDescription(e.target.value);
                                }}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminLabel>Phụ kiện bàn giao kèm máy</AdminLabel>
                            <AdminInput
                                placeholder="Dây nguồn, củ sạc, vỏ hộp, adapter..."
                                value={intakeAccessories}
                                onChange={(e) => setIntakeAccessories(e.target.value)}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminLabel>Tình trạng ngoại quan</AdminLabel>
                            <AdminInput
                                placeholder="Trầy nhẹ mặt A, tem ốc niêm phong nguyên vẹn..."
                                value={deviceCondition}
                                onChange={(e) => setDeviceCondition(e.target.value)}
                            />
                        </div>
                    </div>
                </div>
            </AdminModal>

            {/* Modal Detail Request */}
            <AdminModal
                isOpen={isDetailOpen}
                onClose={() => setIsDetailOpen(false)}
                title={`Chi tiết phiếu bảo hành ${selectedRequest?.requestCode}`}
                size="lg"
                tabs={detailTabs}
                activeTab={detailTab}
                onTabChange={setDetailTab}
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsDetailOpen(false)}
                        cancelText="Đóng"
                        onSubmit={() => {
                            setIsDetailOpen(false);
                            setIsPrintOpen(true);
                        }}
                        submitText="In phiếu tiếp nhận"
                        submitIcon={Printer}
                    />
                }
            >
                {selectedRequest && (
                    <div className="space-y-4">
                        {detailTab === 'overview' && (
                            <div className="space-y-4">
                                {/* Crisp 4-column metadata summary grid */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 rounded-md border border-slate-200 text-xs">
                                    <div>
                                        <div className="text-slate-500">Mã phiếu</div>
                                        <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                            {selectedRequest.requestCode}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Trạng thái</div>
                                        <div className="mt-1">{renderStatusIndicator(selectedRequest.status)}</div>
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Số Serial</div>
                                        <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 truncate">
                                            {selectedRequest.serialNumber}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Ngày tiếp nhận</div>
                                        <div className="font-mono text-slate-700 tabular-nums mt-0.5">
                                            {formatDateTime(selectedRequest.createdDate)}
                                        </div>
                                    </div>
                                </div>

                                {/* Flat 2-column detail grid (no card-in-card) */}
                                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs pt-1">
                                    <div className="border-b border-slate-100 pb-2">
                                        <dt className="text-slate-500">Khách hàng</dt>
                                        <dd className="mt-0.5 font-medium text-slate-900">
                                            {selectedRequest.customerName}
                                        </dd>
                                        <dd className="font-mono text-slate-500 tabular-nums">
                                            {selectedRequest.customerPhone}
                                        </dd>
                                    </div>

                                    <div className="border-b border-slate-100 pb-2">
                                        <dt className="text-slate-500">Thiết bị bảo hành</dt>
                                        <dd className="mt-0.5 font-medium text-slate-900 line-clamp-2">
                                            {selectedRequest.productName}
                                        </dd>
                                    </div>

                                    <div className="border-b border-slate-100 pb-2">
                                        <dt className="text-slate-500">Phụ kiện nhận kèm</dt>
                                        <dd className="mt-0.5 font-medium text-slate-800">
                                            {selectedRequest.intakeAccessories || 'Không có'}
                                        </dd>
                                    </div>

                                    <div className="border-b border-slate-100 pb-2">
                                        <dt className="text-slate-500">Tình trạng ngoại quan</dt>
                                        <dd className="mt-0.5 font-medium text-slate-800">
                                            {selectedRequest.deviceCondition || 'Bình thường'}
                                        </dd>
                                    </div>
                                </dl>

                                <div className="p-3.5 bg-white rounded-md border border-slate-200 space-y-1">
                                    <div className="text-xs font-medium text-slate-500">Hiện tượng lỗi tiếp nhận</div>
                                    <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                                        {selectedRequest.issueDescription}
                                    </p>
                                </div>
                            </div>
                        )}

                        {detailTab === 'technical' && (
                            <div className="space-y-4 text-xs">
                                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
                                    <div className="px-4 py-3 flex items-center justify-between gap-4">
                                        <span className="text-slate-500">Kỹ thuật viên phụ trách</span>
                                        <span className="font-semibold text-slate-900">
                                            {selectedRequest.technicianName || 'Chưa chỉ định kỹ thuật viên'}
                                        </span>
                                    </div>
                                    <div className="px-4 py-3 space-y-1">
                                        <div className="text-slate-500 font-medium">Biên bản chẩn đoán kỹ thuật</div>
                                        <p className="text-slate-800 leading-relaxed">
                                            {selectedRequest.inspectionNotes || 'Chưa có kết luận chẩn đoán'}
                                        </p>
                                    </div>
                                    <div className="px-4 py-3 space-y-1">
                                        <div className="text-slate-500 font-medium">Giải pháp xử lý</div>
                                        <p className="text-slate-800 leading-relaxed">
                                            {selectedRequest.solution || 'Chưa ghi nhận giải pháp'}
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider tabular-nums">
                                        Linh kiện thay thế ({selectedRequest.parts?.length || 0})
                                    </div>
                                    {selectedRequest.parts && selectedRequest.parts.length > 0 ? (
                                        <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                                            <table className="w-full text-left text-sm">
                                                <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                                                    <tr>
                                                        <th className="px-3 py-2 font-medium">Linh kiện</th>
                                                        <th className="px-3 py-2 font-medium">Mã SKU</th>
                                                        <th className="px-3 py-2 font-medium text-right">SL</th>
                                                        <th className="px-3 py-2 font-medium text-right">Trạng thái</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-200">
                                                    {selectedRequest.parts.map((part) => (
                                                        <tr key={part.id} className="hover:bg-slate-50/70">
                                                            <td className="px-3 py-2 font-medium text-slate-900">{part.productName}</td>
                                                            <td className="px-3 py-2 font-mono text-xs text-slate-600 tabular-nums">{part.productCode}</td>
                                                            <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 tabular-nums">{part.quantity}</td>
                                                            <td className="px-3 py-2 text-right">
                                                                <span className="inline-flex px-2 py-0.5 rounded-md text-xs font-medium bg-slate-50 text-slate-700 border border-slate-200">
                                                                    {part.status}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div className="p-3.5 text-center text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-md">
                                            Không có linh kiện thay thế nào cho ca sửa này
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </AdminModal>

            {/* Modal Print Receipt */}
            <AdminModal
                isOpen={isPrintOpen}
                onClose={() => setIsPrintOpen(false)}
                title="Phiếu tiếp nhận bảo hành & sửa chữa"
                size="lg"
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsPrintOpen(false)}
                        cancelText="Đóng"
                        onSubmit={handlePrint}
                        submitText="In biên bản tiếp nhận"
                        submitIcon={Printer}
                    />
                }
            >
                {selectedRequest && (
                    <div className="p-6 bg-white border border-slate-200 rounded-md space-y-5 print:border-none print:p-0">
                        {/* Print Header */}
                        <div className="flex justify-between items-start border-b border-slate-200 pb-4">
                            <div>
                                <h2 className="text-base font-semibold text-slate-900 uppercase">
                                    HỆ THỐNG MÁY TÍNH &amp; LINH KIỆN PCSTORE
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Trung Tâm Dịch Vụ Khách Hàng &amp; Bảo Hành Kỹ Thuật
                                </p>
                                <p className="text-xs text-slate-500 tabular-nums">Hotline kỹ thuật: 1900 8888 - 0988 888 999</p>
                            </div>
                            <div className="text-right tabular-nums">
                                <div className="text-xs text-slate-500">Mã biên nhận</div>
                                <div className="text-base font-mono font-semibold text-slate-900">
                                    {selectedRequest.requestCode}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                    {formatDateTime(selectedRequest.createdDate)}
                                </div>
                            </div>
                        </div>

                        {/* Title */}
                        <div className="text-center">
                            <h3 className="text-base font-semibold text-slate-900 uppercase tracking-tight">
                                BIÊN BẢN TIẾP NHẬN THIẾT BỊ BẢO HÀNH
                            </h3>
                            <p className="text-xs text-slate-500 italic mt-0.5">
                                (Khách hàng vui lòng mang theo phiếu này khi đến nhận lại thiết bị)
                            </p>
                        </div>

                        {/* Info tables */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border border-slate-200 p-3.5 rounded-md bg-slate-50">
                            <div className="space-y-1">
                                <div>
                                    <span className="text-slate-500">Khách hàng:</span>{' '}
                                    <strong className="text-slate-900">{selectedRequest.customerName}</strong>
                                </div>
                                <div>
                                    <span className="text-slate-500">Điện thoại:</span>{' '}
                                    <span className="font-mono text-slate-900 tabular-nums">{selectedRequest.customerPhone}</span>
                                </div>
                                <div>
                                    <span className="text-slate-500">Đơn mua hàng:</span>{' '}
                                    <span className="font-mono text-slate-900 tabular-nums">{selectedRequest.orderCode || 'Bảo hành lẻ'}</span>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <div>
                                    <span className="text-slate-500">Thiết bị:</span>{' '}
                                    <strong className="text-slate-900">{selectedRequest.productName}</strong>
                                </div>
                                <div>
                                    <span className="text-slate-500">Số Serial:</span>{' '}
                                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                        {selectedRequest.serialNumber}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-slate-500">Phụ kiện kèm:</span>{' '}
                                    <span className="text-slate-900">{selectedRequest.intakeAccessories || 'Thân máy'}</span>
                                </div>
                            </div>
                        </div>

                        {/* Issue description */}
                        <div className="border border-slate-200 p-3.5 rounded-md text-xs space-y-1">
                            <div className="font-medium text-slate-700">Tình trạng lỗi do khách hàng mô tả</div>
                            <div className="text-slate-900">{selectedRequest.issueDescription}</div>
                            <div className="text-slate-500 text-[11px] pt-1">
                                Tình trạng máy khi nhận:{' '}
                                <span className="font-medium text-slate-700">{selectedRequest.deviceCondition}</span>
                            </div>
                        </div>

                        {/* Terms */}
                        <div className="text-[11px] text-slate-500 space-y-1 border-t border-slate-200 pt-3">
                            <p className="font-semibold text-slate-700">Quy định bảo hành:</p>
                            <p>- Thời gian xử lý kiểm tra và sửa chữa tiêu chuẩn từ 3 - 7 ngày làm việc.</p>
                            <p>- Công ty không chịu trách nhiệm về dữ liệu cá nhân lưu trữ trong ổ đĩa của khách hàng.</p>
                            <p>- Quá 30 ngày kể từ khi thông báo hoàn tất nếu khách hàng không đến nhận, thiết bị sẽ chuyển về kho lưu giữ.</p>
                        </div>

                        {/* Signatures */}
                        <div className="grid grid-cols-2 text-center text-xs pt-4 border-t border-slate-200">
                            <div>
                                <div className="font-semibold text-slate-800">KHÁCH HÀNG KÝ NHẬN</div>
                                <div className="text-[11px] text-slate-400 italic mt-0.5">(Ký và ghi rõ họ tên)</div>
                                <div className="h-14"></div>
                                <div className="font-medium text-slate-900">{selectedRequest.customerName}</div>
                            </div>
                            <div>
                                <div className="font-semibold text-slate-800">ĐẠI DIỆN TIẾP NHẬN BẢO HÀNH</div>
                                <div className="text-[11px] text-slate-400 italic mt-0.5">(Ký tên đóng dấu)</div>
                                <div className="h-14"></div>
                                <div className="font-medium text-slate-900">
                                    {selectedRequest.technicianName || 'Nhân viên tiếp nhận'}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </AdminModal>
        </div>
    );
}
