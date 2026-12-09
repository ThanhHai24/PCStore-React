import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormValidation } from '../../../hooks/useFormValidation';
import {
    Wrench,
    CheckCircle2,
    Clock,
    XCircle,
    AlertTriangle,
    Search,
    RefreshCw,
    Download,
    Eye,
    Edit,
    User,
    UserCheck,
    Cpu,
    Component,
    FileText,
    Barcode,
    Sparkles,
    ShieldCheck,
    Plus,
    Trash2,
    Printer,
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
    AdminSelect,
    AdminButton,
    AdminLabel,
    AdminTextarea,
    type ModalTab,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { adminWarrantyService } from '../../../services/adminWarrantyService';
import { adminProductService } from '../../../services/adminProductService';
import { adminUserService } from '../../../services/adminUserService';
import { adminInvoiceService } from '../../../services/adminInvoiceService';
import type {
    WarrantyRequestItem,
    WarrantyRequestStatus,
    WarrantyResolutionType,
    TechnicalHandlingUpdateInput,
} from '../../../types/adminWarranty';

const normalizeFaultTypeValue = (raw?: string | null): 'MANUFACTURER' | 'USER' | 'OTHER' => {
    const upper = String(raw || '').trim().toUpperCase();
    if (upper === 'USER' || upper === 'USER_DAMAGE') return 'USER';
    if (upper === 'OTHER' || upper === 'SOFTWARE') return 'OTHER';
    return 'MANUFACTURER';
};

const normalizeResolutionTypeValue = (raw?: string | null): 'REPAIR' | 'PART_REPLACEMENT' | 'EXCHANGE_1_1' => {
    const upper = String(raw || '').trim().toUpperCase();
    if (upper === 'EXCHANGE_1_1' || upper === 'NEW_EXCHANGE') return 'EXCHANGE_1_1';
    if (upper === 'PART_REPLACEMENT' || upper === 'PARTS_REPLACED') return 'PART_REPLACEMENT';
    return 'REPAIR';
};

const DEFAULT_TECHNICIANS = [
    { id: 12, name: 'Trịnh Quốc Bảo (Kỹ thuật trưởng)', phone: '0981122334' },
    { id: 14, name: 'Đặng Tuấn Anh (Kỹ thuật viên phần cứng)', phone: '0977223344' },
    { id: 15, name: 'Lê Hoàng Long (Kỹ thuật viên VGA & Main)', phone: '0966334455' },
    { id: 16, name: 'Nguyễn Văn Minh (Kỹ thuật viên hệ thống)', phone: '0933445566' },
];

export default function TechnicalHandlingList() {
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
    const [isHandlingOpen, setIsHandlingOpen] = useState<boolean>(false);
    const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
    const [detailTab, setDetailTab] = useState<string>('diagnostic');

    // Handling Form State
    const [techId, setTechId] = useState<string>('');
    const [faultType, setFaultType] = useState<string>('MANUFACTURER');
    const [resolutionType, setResolutionType] = useState<'REPAIR' | 'PART_REPLACEMENT' | 'EXCHANGE_1_1'>('REPAIR');
    const [inspectionNotes, setInspectionNotes] = useState<string>('');
    const [solution, setSolution] = useState<string>('');
    const [status, setStatus] = useState<string>('IN_PROGRESS');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // Quick 1:1 exchange state
    const [exchangeSerialInput, setExchangeSerialInput] = useState<string>('');
    const [inStockSerials, setInStockSerials] = useState<Array<{ id: number; serialNumber: string }>>([]);
    const [loadingExchangeSerials, setLoadingExchangeSerials] = useState<boolean>(false);
    const [isExchanging, setIsExchanging] = useState<boolean>(false);

    // Technicians & Spare parts state
    const [technicians, setTechnicians] = useState<Array<{ id: number; name: string; phone?: string }>>(DEFAULT_TECHNICIANS);
    const [sparePartProductId, setSparePartProductId] = useState<string>('');
    const [sparePartQty, setSparePartQty] = useState<number>(1);
    const [sparePartCost, setSparePartCost] = useState<number>(0);
    const [isAddingPart, setIsAddingPart] = useState<boolean>(false);
    const [catalogProducts, setCatalogProducts] = useState<Array<{ id: number; name: string; code?: string; price?: number }>>([]);

    // Load catalog products & real technicians
    useEffect(() => {
        adminProductService.getAllProducts({ size: 100 })
            .then((res: any) => {
                if (res?.content) {
                    setCatalogProducts(
                        res.content.map((p: any) => ({
                            id: p.id,
                            name: p.name,
                            code: p.code,
                            price: Number(p.price) || 0,
                        }))
                    );
                }
            })
            .catch(() => { });

        adminUserService.getAllUsers({ size: 100 })
            .then((res: any) => {
                if (res?.content && Array.isArray(res.content)) {
                    const staff = res.content
                        .filter((u: any) => {
                            const role = String(u.role || '').toUpperCase();
                            return role !== 'CUSTOMER' && role !== 'USER';
                        })
                        .map((u: any) => ({
                            id: Number(u.id),
                            name: u.fullName || u.username || `Nhân viên #${u.id}`,
                            phone: u.phone || undefined,
                        }));
                    if (staff.length > 0) {
                        setTechnicians(staff);
                    }
                }
            })
            .catch(() => { });
    }, []);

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
                message: error.message || 'Không thể tải danh sách ca kỹ thuật',
            });
        } finally {
            setLoading(false);
        }
    }, [searchQuery, filters.status, page, pageSize, addToast]);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    // KPI Metrics
    const stats = useMemo(() => {
        const total = totalElements || requests.length;
        const pending = requests.filter((r) => r.status === 'PENDING' || r.status === 0).length;
        const inProgress = requests.filter((r) => r.status === 'IN_PROGRESS' || r.status === 1).length;
        const completed = requests.filter((r) => r.status === 'COMPLETED' || r.status === 3).length;
        return { total, pending, inProgress, completed };
    }, [requests, totalElements]);

    // Load available IN_STOCK serials when selecting EXCHANGE_1_1
    useEffect(() => {
        if (!isHandlingOpen || resolutionType !== 'EXCHANGE_1_1' || !selectedRequest?.productId) {
            setInStockSerials([]);
            return;
        }
        let cancelled = false;
        setLoadingExchangeSerials(true);
        adminWarrantyService
            .getAvailableInStockSerials(selectedRequest.productId)
            .then((list) => {
                if (!cancelled) {
                    setInStockSerials(list.map((s) => ({ id: s.id, serialNumber: s.serialNumber })));
                }
            })
            .catch(() => {
                if (!cancelled) setInStockSerials([]);
            })
            .finally(() => {
                if (!cancelled) setLoadingExchangeSerials(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isHandlingOpen, resolutionType, selectedRequest?.productId]);

    // Open Handling Modal
    const handleOpenHandling = (r: WarrantyRequestItem) => {
        setSelectedRequest(r);
        setTechId(r.technicianId ? String(r.technicianId) : '');
        setFaultType(normalizeFaultTypeValue(r.faultType));
        setResolutionType(normalizeResolutionTypeValue(r.resolutionType));
        setInspectionNotes(r.inspectionNotes || '');
        setSolution(r.solution || '');
        setStatus(String(r.status));
        setExchangeSerialInput(r.replacementSerialNumber || '');
        setSparePartProductId('');
        setSparePartQty(1);
        setSparePartCost(0);
        handlingValidation.resetErrors();
        partValidation.resetErrors();
        setIsHandlingOpen(true);
    };

    const handlingFormRef = useRef<HTMLDivElement>(null);
    const handlingValidation = useFormValidation<{ techId: string }>({
        containerRef: handlingFormRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên phụ trách' : undefined),
        },
    });

    // Submit Handling Update
    const handleSubmitHandling = async () => {
        if (!selectedRequest) return;
        if (!handlingValidation.validateAll({ techId })) return;
        if (resolutionType === 'EXCHANGE_1_1' && status !== 'REJECTED' && faultType !== 'MANUFACTURER') {
            addToast({
                type: 'error',
                title: 'Không đủ điều kiện đổi 1:1',
                message: 'Chỉ lỗi từ nhà sản xuất (MANUFACTURER) mới được phép áp dụng đổi mới 1:1.',
            });
            return;
        }
        setIsSubmitting(true);
        try {
            const tech = technicians.find((t) => String(t.id) === techId);
            const input: TechnicalHandlingUpdateInput = {
                requestId: selectedRequest.id,
                technicianId: tech ? tech.id : (techId ? Number(techId) : undefined),
                technicianName: tech ? tech.name : undefined,
                faultType,
                resolutionType: resolutionType as WarrantyResolutionType,
                autoCreateExchangePart: resolutionType === 'EXCHANGE_1_1',
                inspectionNotes: inspectionNotes.trim(),
                solution: solution.trim(),
                status: status as any,
            };

            const updated = await adminWarrantyService.updateTechnicalHandling(input);
            addToast({
                type: 'success',
                title: 'Cập nhật thành công',
                message: updated.invoiceCode
                    ? `Đã lưu biên bản ca ${selectedRequest.requestCode} và xuất hóa đơn ${updated.invoiceCode}`
                    : `Đã lưu biên bản xử lý kỹ thuật cho ca ${selectedRequest.requestCode}`,
            });
            setIsHandlingOpen(false);
            fetchRequests();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Cập nhật thất bại',
                message: error.message || 'Lỗi lưu thông tin kỹ thuật',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    // Quick 1-step 1:1 Exchange at counter
    const handleQuickExchangeOneToOne = async () => {
        if (!selectedRequest) return;
        if (faultType !== 'MANUFACTURER') {
            addToast({
                type: 'error',
                title: 'Không đủ điều kiện đổi 1:1',
                message: 'Chỉ lỗi từ nhà sản xuất (MANUFACTURER) mới được phép đổi mới 1:1.',
            });
            return;
        }
        const cleanSerial = exchangeSerialInput.trim();
        if (!cleanSerial) {
            addToast({
                type: 'warning',
                title: 'Thiếu mã Serial mới',
                message: 'Vui lòng chọn hoặc nhập mã Serial tồn kho thay thế để đổi mới 1:1.',
            });
            return;
        }
        setIsExchanging(true);
        try {
            const updated = await adminWarrantyService.exchangeOneToOne(selectedRequest.id, {
                technicianId: techId ? Number(techId) : undefined,
                faultType: 'MANUFACTURER',
                replacementSerialNumber: cleanSerial,
                inspectionNotes: inspectionNotes.trim() || undefined,
                solution: solution.trim() || 'Đổi mới 1:1 nguyên sản phẩm cùng model cho khách hàng',
            });
            addToast({
                type: 'success',
                title: 'Đổi mới 1:1 thành công',
                message: `Đã thu hồi ${updated.defectiveSerialNumber || selectedRequest.serialNumber} (DEFECTIVE) và cấp mới ${updated.replacementSerialNumber || cleanSerial}.`,
            });
            setIsHandlingOpen(false);
            fetchRequests();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Đổi mới 1:1 thất bại',
                message: error.message || 'Không thể thực hiện đổi mới 1:1',
            });
        } finally {
            setIsExchanging(false);
        }
    };

    const partSectionRef = useRef<HTMLDivElement>(null);
    const partValidation = useFormValidation<{
        sparePartProductId: string;
        sparePartQty: number;
    }>({
        containerRef: partSectionRef,
        rules: {
            sparePartProductId: (val) =>
                !val || Number.isNaN(Number(val)) || Number(val) <= 0
                    ? 'Vui lòng chọn linh kiện thay thế'
                    : undefined,
            sparePartQty: (val) =>
                !val || Number(val) < 1 ? 'Số lượng phải lớn hơn hoặc bằng 1' : undefined,
        },
    });

    // Add Spare Part to Request
    const handleAddPart = async () => {
        if (!selectedRequest) return;
        if (!partValidation.validateAll({ sparePartProductId, sparePartQty })) return;
        const parsedProductId = Number(sparePartProductId);

        setIsAddingPart(true);
        try {
            const updated = await adminWarrantyService.addPartToRequest(selectedRequest.id, {
                productId: parsedProductId,
                quantity: Number(sparePartQty),
                unitCost: Math.max(0, Number(sparePartCost) || 0),
            });

            setSelectedRequest({ ...updated });
            setSparePartProductId('');
            setSparePartQty(1);
            setSparePartCost(0);
            addToast({ type: 'success', title: 'Đã thêm linh kiện', message: 'Linh kiện đã được xuất cho ca này' });
            fetchRequests();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Thêm linh kiện thất bại',
                message: error?.response?.data?.message || error?.message || 'Không thể thêm linh kiện thay thế.',
            });
        } finally {
            setIsAddingPart(false);
        }
    };

    // Export CSV
    const handleExport = () => {
        if (requests.length === 0) {
            addToast({ type: 'warning', title: 'Chưa có dữ liệu', message: 'Không có báo cáo kỹ thuật nào để xuất CSV.' });
            return;
        }

        const headers = ['Mã phiếu', 'Serial máy', 'Sản phẩm', 'Khách hàng', 'Kỹ thuật viên', 'Phân loại lỗi', 'Chẩn đoán', 'Biện pháp giải quyết', 'Trạng thái'];
        const csvRows = requests.map((r) => [
            `"${r.requestCode}"`,
            `"${r.serialNumber}"`,
            `"${r.productName.replace(/"/g, '""')}"`,
            `"${r.customerName}"`,
            `"${r.technicianName || 'Chưa phân công'}"`,
            r.faultType === 'MANUFACTURER'
                ? 'Lỗi nhà sản xuất'
                : r.faultType === 'USER' || r.faultType === 'USER_DAMAGE'
                    ? 'Lỗi người dùng / Ngoại lực'
                    : r.faultType === 'OTHER' || r.faultType === 'SOFTWARE'
                        ? 'Nguyên nhân khác / Phần mềm'
                        : 'Chưa kết luận',
            `"${(r.inspectionNotes || '').replace(/"/g, '""')}"`,
            `"${(r.solution || '').replace(/"/g, '""')}"`,
            r.status === 'COMPLETED' || r.status === 3 ? 'Hoàn tất' : 'Đang xử lý',
        ]);

        const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `xu-ly-ky-thuat-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        addToast({ type: 'success', title: 'Đã xuất file CSV', message: `Đã xuất ${requests.length} hồ sơ xử lý kỹ thuật ra file CSV.` });
    };

    const formatVND = (amount?: number | null) => {
        if (!amount || isNaN(amount)) return '0 ₫';
        return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
    };

    const handlePrintWarrantyInvoice = async (item: WarrantyRequestItem) => {
        try {
            const fresh = await adminWarrantyService.getRequestById(item.id);
            adminInvoiceService.printWarrantyInvoice(fresh);
        } catch {
            adminInvoiceService.printWarrantyInvoice(item);
        }
    };

    // Restrained 6px status dot indicator (no colorful rounded-full pills)
    const renderStatusIndicator = (st: WarrantyRequestItem['status']) => {
        if (st === 'PENDING' || st === 0) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>Chờ nhận ca</span>
                </span>
            );
        }
        if (st === 'IN_PROGRESS' || st === 1) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                    <span>Đang xử lý</span>
                </span>
            );
        }
        if (st === 'COMPLETED' || st === 3) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                    <span>Đã xử lý xong</span>
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <span>Từ chối BH</span>
            </span>
        );
    };

    // Table Columns
    const columns: Column<WarrantyRequestItem>[] = [
        {
            key: 'requestCode',
            header: 'Phiếu & Serial',
            render: (item) => (
                <div className="space-y-0.5 min-w-[145px]">
                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {item.requestCode}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        SN: {item.serialNumber}
                    </div>
                    {item.resolutionType === 'EXCHANGE_1_1' && (
                        <div className="text-[11px] font-medium text-blue-700 whitespace-nowrap">
                            Đổi 1:1
                            {item.replacementSerialNumber ? ` → ${item.replacementSerialNumber}` : ''}
                        </div>
                    )}
                    {item.invoiceCode && (
                        <div className="font-mono text-[11px] text-emerald-700 tabular-nums whitespace-nowrap">
                            HĐ: {item.invoiceCode}
                        </div>
                    )}
                </div>
            ),
        },
        {
            key: 'productName',
            header: 'Sản phẩm & Chẩn đoán',
            render: (item) => (
                <div className="max-w-[280px] space-y-0.5">
                    <div className="text-xs font-medium text-slate-900 truncate" title={item.productName}>
                        {item.productName}
                    </div>
                    <div
                        className="text-xs text-slate-500 line-clamp-2"
                        title={item.inspectionNotes || item.issueDescription}
                    >
                        {item.inspectionNotes || `Lỗi: ${item.issueDescription}`}
                    </div>
                    {item.solution && (
                        <div className="text-[11px] text-slate-600 truncate" title={item.solution}>
                            Giải pháp: {item.solution}
                        </div>
                    )}
                </div>
            ),
        },
        {
            key: 'technicianName',
            header: 'Kỹ thuật viên & Phân loại',
            render: (item) => {
                const faultBadge =
                    item.faultType === 'MANUFACTURER'
                        ? { label: 'Lỗi NSX (Miễn phí)', cls: 'bg-slate-50 text-slate-700 border-slate-200' }
                        : item.faultType === 'USER' || item.faultType === 'USER_DAMAGE'
                        ? { label: 'Lỗi người dùng', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                        : item.faultType === 'OTHER' || item.faultType === 'SOFTWARE'
                        ? { label: 'Khác / Phần mềm', cls: 'bg-slate-50 text-slate-700 border-slate-200' }
                        : { label: 'Chưa kết luận', cls: 'bg-slate-50 text-slate-500 border-slate-200' };

                return (
                    <div className="space-y-1">
                        <div className="text-xs">
                            {item.technicianName ? (
                                <span className="font-medium text-slate-900">{item.technicianName}</span>
                            ) : (
                                <span className="text-amber-700 font-medium">Chờ phân công</span>
                            )}
                        </div>
                        <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium border ${faultBadge.cls}`}
                        >
                            {faultBadge.label}
                        </span>
                    </div>
                );
            },
        },
        {
            key: 'partsSummary',
            header: 'Linh kiện / Chi phí',
            align: 'right',
            render: (item) => {
                const parts = item.parts || [];
                const totalCost =
                    parts.length > 0
                        ? parts.reduce(
                              (sum, p) => sum + (Number(p.unitCost) || 0) * (Number(p.quantity) || 1),
                              0
                          )
                        : Number(item.totalCost) || 0;
                return (
                    <div className="space-y-0.5 text-right tabular-nums whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                            {formatVND(totalCost)}
                        </div>
                        <div className="text-[11px] text-slate-500">{parts.length} linh kiện</div>
                    </div>
                );
            },
        },
        {
            key: 'status',
            header: 'Tiến độ',
            render: (item) => renderStatusIndicator(item.status),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (item) => {
                const canPrintInvoice =
                    item.status === 'COMPLETED' || item.status === 3 || Boolean(item.invoiceCode);
                return (
                    <AdminActionDropdown
                        onView={async () => {
                            setSelectedRequest(item);
                            setDetailTab('diagnostic');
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
                        viewLabel="Xem chi tiết"
                        onEdit={() => handleOpenHandling(item)}
                        editLabel="Cập nhật xử lý kỹ thuật"
                        moreActions={
                            canPrintInvoice
                                ? [
                                      {
                                          key: 'print-invoice',
                                          label: 'In hóa đơn bảo hành',
                                          description: item.invoiceCode
                                              ? `Mã hóa đơn: ${item.invoiceCode}`
                                              : 'Xuất bản in hóa đơn A4',
                                          icon: Printer,
                                          variant: 'primary',
                                          onClick: () => handlePrintWarrantyInvoice(item),
                                      },
                                  ]
                                : []
                        }
                    />
                );
            },
        },
    ];

    // Filter fields
    const filterFields: FilterField[] = [
        {
            name: 'status',
            label: 'Tiến độ xử lý',
            type: 'select',
            placeholder: 'Tất cả trạng thái',
            options: [
                { label: 'Tất cả tiến độ', value: '' },
                { label: 'Chờ nhận ca', value: 'PENDING' },
                { label: 'Đang xử lý kỹ thuật', value: 'IN_PROGRESS' },
                { label: 'Đã hoàn tất', value: 'COMPLETED' },
                { label: 'Từ chối bảo hành', value: 'REJECTED' },
            ],
        },
    ];

    const quickTabs = [
        { key: 'ALL', label: 'Tất cả ca xử lý', count: stats.total },
        { key: 'PENDING', label: 'Chờ nhận ca', count: stats.pending },
        { key: 'IN_PROGRESS', label: 'Đang xử lý', count: stats.inProgress },
        { key: 'COMPLETED', label: 'Đã hoàn tất', count: stats.completed },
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
        { id: 'diagnostic', label: 'Kết quả chẩn đoán', icon: Wrench },
        { id: 'parts', label: 'Linh kiện thay thế', icon: Component },
    ];

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý thông tin xử lý kỹ thuật
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                        {stats.total} ca · {stats.pending} chờ nhận ca · {stats.inProgress} đang xử lý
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
                        Xuất báo cáo
                    </AdminButton>
                    <AdminButton
                        variant="primary"
                        icon={<Component className="w-4 h-4" />}
                        onClick={() => navigate('/admin/warranty/spare-parts')}
                    >
                        Kho linh kiện bảo hành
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
                    searchPlaceholder="Tìm theo mã phiếu WR, số serial, tên thiết bị, kỹ thuật..."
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
                    emptyText="Chưa có ca xử lý kỹ thuật nào"
                />
            </div>

            {/* Modal Handling Update */}
            <AdminModal
                isOpen={isHandlingOpen}
                onClose={() => setIsHandlingOpen(false)}
                title={`Cập nhật thông tin xử lý kỹ thuật: ${selectedRequest?.requestCode}`}
                size="lg"
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsHandlingOpen(false)}
                        cancelText="Hủy"
                        onSubmit={handleSubmitHandling}
                        isSubmitting={isSubmitting}
                        submitText="Lưu"
                    />
                }
            >
                <div ref={handlingFormRef} className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-slate-50/60 rounded-md border border-slate-200 text-xs">
                        <div>
                            <div className="text-slate-500">Mã phiếu</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                {selectedRequest?.requestCode}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Số Serial</div>
                            <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 truncate">
                                {selectedRequest?.serialNumber}
                            </div>
                        </div>
                        <div>
                            <div className="text-slate-500">Thiết bị</div>
                            <div className="font-medium text-slate-900 mt-0.5 line-clamp-2">{selectedRequest?.productName}</div>
                        </div>
                        <div>
                            <div className="text-slate-500">Khách hàng &amp; Lỗi ban đầu</div>
                            <div className="font-medium text-slate-900 mt-0.5 truncate">{selectedRequest?.customerName}</div>
                            <div className="text-slate-600 line-clamp-1">{selectedRequest?.issueDescription}</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-3">
                            <AdminLabel required>Phân loại lỗi</AdminLabel>
                            <AdminSelect
                                value={faultType}
                                onChange={(e) => setFaultType(e.target.value)}
                                options={[
                                    { label: 'Lỗi nhà sản xuất (MANUFACTURER)', value: 'MANUFACTURER' },
                                    { label: 'Lỗi người dùng (USER)', value: 'USER' },
                                    { label: 'Nguyên nhân khác (OTHER)', value: 'OTHER' },
                                ]}
                            />
                        </div>

                        <div className="md:col-span-3">
                            <AdminLabel required>Phương án xử lý</AdminLabel>
                            <AdminSelect
                                value={resolutionType}
                                onChange={(e) => {
                                    const next = e.target.value as 'REPAIR' | 'PART_REPLACEMENT' | 'EXCHANGE_1_1';
                                    setResolutionType(next);
                                    if (next === 'EXCHANGE_1_1') {
                                        setFaultType('MANUFACTURER');
                                        if (!solution.trim()) {
                                            setSolution('Đổi mới 1:1 nguyên sản phẩm cùng model cho khách hàng');
                                        }
                                    }
                                }}
                                options={[
                                    { label: 'Sửa chữa / Khắc phục (REPAIR)', value: 'REPAIR' },
                                    { label: 'Thay thế linh kiện (PART_REPLACEMENT)', value: 'PART_REPLACEMENT' },
                                    { label: 'Đổi mới 1:1 (EXCHANGE_1_1)', value: 'EXCHANGE_1_1' },
                                ]}
                            />
                        </div>

                        <div className="md:col-span-3">
                            <AdminLabel required>Trạng thái ca</AdminLabel>
                            <AdminSelect
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                                options={[
                                    { label: 'Chờ phân công (PENDING)', value: 'PENDING' },
                                    { label: 'Đang xử lý (IN_PROGRESS)', value: 'IN_PROGRESS' },
                                    { label: 'Hoàn tất (COMPLETED)', value: 'COMPLETED' },
                                    { label: 'Từ chối BH (REJECTED)', value: 'REJECTED' },
                                ]}
                            />
                        </div>

                        <div className="md:col-span-3">
                            <AdminSelect
                                label="Kỹ thuật viên"
                                placeholder="Chọn KTV..."
                                required
                                value={techId}
                                error={handlingValidation.errors.techId}
                                onBlur={() => handlingValidation.handleBlur('techId', { techId })}
                                onChange={(e) => {
                                    handlingValidation.clearFieldError('techId');
                                    setTechId(e.target.value);
                                }}
                                options={technicians.map((t) => ({ label: t.name, value: String(t.id) }))}
                            />
                        </div>

                        {resolutionType === 'EXCHANGE_1_1' && (
                            <div className="md:col-span-12 p-3.5 rounded-md border border-blue-200 bg-blue-50/60 space-y-3 text-xs">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <div className="font-semibold text-blue-950">
                                            Quy trình Đổi mới 1:1 (Thu hồi serial cũ → DEFECTIVE, Cấp mới serial kho → SOLD)
                                        </div>
                                        <p className="text-blue-800 mt-0.5">
                                            Có thể nhấn <strong>Lưu</strong> ở trạng thái <em>Đang xử lý</em> để tạo yêu cầu xuất kho cho Thủ kho gán serial, hoặc chọn serial kho bên dưới để chốt <strong>Đổi mới 1:1 ngay tại quầy</strong>.
                                        </p>
                                    </div>
                                </div>

                                {faultType !== 'MANUFACTURER' && (
                                    <div className="px-3 py-2 rounded border border-rose-200 bg-rose-50 text-rose-800 font-medium">
                                        Lưu ý: Chỉ lỗi từ nhà sản xuất (MANUFACTURER) mới đủ điều kiện đổi mới 1:1.
                                    </div>
                                )}

                                {selectedRequest?.status !== 'COMPLETED' && selectedRequest?.status !== 'REJECTED' && (
                                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                                        <div className="md:col-span-5">
                                            <AdminLabel>Chọn serial kho cùng model ({selectedRequest?.productCode || 'SP'})</AdminLabel>
                                            <AdminSelect
                                                placeholder={
                                                    loadingExchangeSerials
                                                        ? 'Đang tải serial tồn kho...'
                                                        : inStockSerials.length > 0
                                                          ? 'Chọn nhanh serial IN_STOCK...'
                                                          : 'Không có sẵn hoặc nhập tay bên cạnh'
                                                }
                                                value={
                                                    inStockSerials.some((s) => s.serialNumber === exchangeSerialInput)
                                                        ? exchangeSerialInput
                                                        : ''
                                                }
                                                onChange={(e) => setExchangeSerialInput(e.target.value)}
                                                options={inStockSerials.map((s) => ({
                                                    label: s.serialNumber,
                                                    value: s.serialNumber,
                                                }))}
                                            />
                                        </div>
                                        <div className="md:col-span-4">
                                            <AdminLabel>Hoặc quét/nhập mã Serial thay thế</AdminLabel>
                                            <AdminInput
                                                placeholder="VD: SN-NEW-0099"
                                                value={exchangeSerialInput}
                                                onChange={(e) => setExchangeSerialInput(e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                        </div>
                                        <div className="md:col-span-3">
                                            <AdminButton
                                                variant="primary"
                                                onClick={handleQuickExchangeOneToOne}
                                                isLoading={isExchanging}
                                                disabled={faultType !== 'MANUFACTURER'}
                                                className="w-full"
                                            >
                                                Chốt đổi 1:1 ngay
                                            </AdminButton>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="md:col-span-6">
                            <AdminLabel required>Biên bản kiểm tra &amp; Giám định kỹ thuật</AdminLabel>
                            <AdminTextarea
                                rows={3}
                                placeholder="Mô tả nguyên nhân chẩn đoán: Đo xung clock bị mất, tụ đường nguồn chập, cháy chip IO..."
                                value={inspectionNotes}
                                onChange={(e) => setInspectionNotes(e.target.value)}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminLabel required>Biện pháp xử lý &amp; Kết quả kiểm thử</AdminLabel>
                            <AdminTextarea
                                rows={3}
                                placeholder="Đã thay thế linh kiện gì, chạy thử nghiệm bằng phần mềm test tải bao nhiêu lâu..."
                                value={solution}
                                onChange={(e) => setSolution(e.target.value)}
                            />
                        </div>
                    </div>

                    {/* Section Add Spare Part quickly */}
                    <div ref={partSectionRef} className="border-t border-slate-200 pt-4">
                        <div className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-3 flex items-center justify-between">
                            <span>Linh kiện xuất dùng cho ca này</span>
                            <span className="text-slate-500 font-normal normal-case tabular-nums">
                                Đã có: {selectedRequest?.parts?.length || 0} món
                            </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                            <div className="md:col-span-6">
                                <AdminSelect
                                    label="Chọn linh kiện từ kho"
                                    placeholder="Chọn sản phẩm / linh kiện..."
                                    required
                                    value={sparePartProductId}
                                    error={partValidation.errors.sparePartProductId}
                                    onBlur={() =>
                                        partValidation.handleBlur('sparePartProductId', {
                                            sparePartProductId,
                                            sparePartQty,
                                        })
                                    }
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        partValidation.clearFieldError('sparePartProductId');
                                        setSparePartProductId(val);
                                        const matched = catalogProducts.find((p) => String(p.id) === val);
                                        if (matched && matched.price !== undefined) {
                                            setSparePartCost(matched.price);
                                        }
                                    }}
                                    options={catalogProducts.map((p) => ({
                                        label: `${p.code ? `[${p.code}] ` : ''}${p.name}`,
                                        value: String(p.id),
                                    }))}
                                />
                            </div>
                            <div className="md:col-span-2">
                                <AdminInput
                                    label="SL"
                                    type="number"
                                    min={1}
                                    value={sparePartQty}
                                    error={partValidation.errors.sparePartQty}
                                    onBlur={() => partValidation.handleBlur('sparePartQty', { sparePartProductId, sparePartQty })}
                                    onChange={(e) => {
                                        partValidation.clearFieldError('sparePartQty');
                                        setSparePartQty(Math.max(1, Number(e.target.value) || 1));
                                    }}
                                    className="font-mono tabular-nums"
                                />
                            </div>
                            <div className="md:col-span-2">
                                <AdminLabel>Đơn giá (₫)</AdminLabel>
                                <AdminInput
                                    type="number"
                                    min={0}
                                    value={sparePartCost}
                                    onChange={(e) => setSparePartCost(Math.max(0, Number(e.target.value) || 0))}
                                    className="font-mono tabular-nums"
                                />
                            </div>
                            <div className="md:col-span-2">
                                <AdminButton
                                    variant="secondary"
                                    icon={<Plus className="w-3.5 h-3.5" />}
                                    onClick={handleAddPart}
                                    isLoading={isAddingPart}
                                    className="w-full"
                                >
                                    Thêm
                                </AdminButton>
                            </div>
                        </div>

                        {selectedRequest?.parts && selectedRequest.parts.length > 0 && (
                            <div className="mt-3 border border-slate-200 rounded-md overflow-hidden bg-white">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                                        <tr>
                                            <th className="px-3 py-2 font-medium">Linh kiện</th>
                                            <th className="px-3 py-2 font-medium text-right">SL</th>
                                            <th className="px-3 py-2 font-medium text-right">Serial</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                        {selectedRequest.parts.map((p) => (
                                            <tr key={p.id}>
                                                <td className="px-3 py-2 font-medium text-slate-900">{p.productName}</td>
                                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">{p.quantity}</td>
                                                <td className="px-3 py-2 text-right font-mono text-xs text-slate-600 tabular-nums">
                                                    {p.serialNumbers?.join(', ') || 'Chưa gắn serial'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </AdminModal>

            {/* Modal Detail */}
            <AdminModal
                isOpen={isDetailOpen}
                onClose={() => setIsDetailOpen(false)}
                title="Hồ sơ kỹ thuật thiết bị bảo hành"
                size="md"
                tabs={detailTabs}
                activeTab={detailTab}
                onTabChange={setDetailTab}
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsDetailOpen(false)}
                        cancelText="Đóng"
                        onSubmit={
                            selectedRequest &&
                            (selectedRequest.status === 'COMPLETED' ||
                                selectedRequest.status === 3 ||
                                Boolean(selectedRequest.invoiceCode))
                                ? () => handlePrintWarrantyInvoice(selectedRequest)
                                : undefined
                        }
                        submitText="In hóa đơn bảo hành"
                        submitIcon={Printer}
                    />
                }
            >
                {selectedRequest && (
                    <div className="space-y-4">
                        {detailTab === 'diagnostic' && (
                            <div className="space-y-4 text-xs">
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 rounded-md border border-slate-200">
                                    <div>
                                        <div className="text-slate-500">Mã phiếu</div>
                                        <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                                            {selectedRequest.requestCode}
                                        </div>
                                        {selectedRequest.invoiceCode && (
                                            <div className="font-mono text-[11px] text-emerald-700 mt-0.5">
                                                HĐ: {selectedRequest.invoiceCode}
                                            </div>
                                        )}
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Tiến độ</div>
                                        <div className="mt-1">{renderStatusIndicator(selectedRequest.status)}</div>
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Số Serial</div>
                                        <div className="font-mono font-medium text-slate-900 tabular-nums mt-0.5 truncate">
                                            {selectedRequest.serialNumber}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-slate-500">Kỹ thuật viên</div>
                                        <div className="font-medium text-slate-900 mt-0.5 truncate">
                                            {selectedRequest.technicianName || 'Chưa phân công'}
                                        </div>
                                    </div>
                                </div>

                                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
                                    {selectedRequest.resolutionType === 'EXCHANGE_1_1' && (
                                        <div className="px-4 py-3 bg-blue-50/50 space-y-1">
                                            <div className="text-blue-900 font-semibold">Thông tin Đổi mới 1:1</div>
                                            <div className="text-slate-700 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                                                <span>
                                                    Serial thu hồi (DEFECTIVE):{' '}
                                                    <strong className="font-mono text-rose-700">
                                                        {selectedRequest.defectiveSerialNumber || selectedRequest.serialNumber}
                                                    </strong>
                                                </span>
                                                <span>
                                                    Serial mới cấp cho khách:{' '}
                                                    <strong className="font-mono text-emerald-700">
                                                        {selectedRequest.replacementSerialNumber || 'Chờ xuất kho'}
                                                    </strong>
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                    <div className="px-4 py-3 space-y-1">
                                        <div className="text-slate-500 font-medium">Kết quả giám định</div>
                                        <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                                            {selectedRequest.inspectionNotes || 'Chưa ghi nhận kết quả giám định'}
                                        </p>
                                    </div>
                                    <div className="px-4 py-3 space-y-1">
                                        <div className="text-slate-500 font-medium">Giải pháp xử lý</div>
                                        <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                                            {selectedRequest.solution || 'Chưa ghi nhận giải pháp'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {detailTab === 'parts' && (
                            <div>
                                {selectedRequest.parts && selectedRequest.parts.length > 0 ? (
                                    <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                                        <table className="w-full text-left text-sm">
                                            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                                                <tr>
                                                    <th className="px-3 py-2 font-medium">Linh kiện</th>
                                                    <th className="px-3 py-2 font-medium text-right">SL</th>
                                                    <th className="px-3 py-2 font-medium text-right">Serial linh kiện</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200">
                                                {selectedRequest.parts.map((part) => (
                                                    <tr key={part.id} className="hover:bg-slate-50/70">
                                                        <td className="px-3 py-2 font-medium text-slate-900">{part.productName}</td>
                                                        <td className="px-3 py-2 text-right font-mono text-slate-700 tabular-nums">{part.quantity}</td>
                                                        <td className="px-3 py-2 text-right font-mono text-xs text-slate-500 tabular-nums">
                                                            {part.serialNumbers?.join(', ') || 'N/A'}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-md">
                                        Không có linh kiện thay thế cho ca này
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </AdminModal>
        </div>
    );
}
