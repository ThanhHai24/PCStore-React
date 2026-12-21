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
    Check,
    Loader2,
    X,
    ArrowLeftRight,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import {
    AdminTable,
    AdminActionDropdown,
    type Column,
    type AdminActionItem,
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
import { useAuth } from '../../../context/AuthContext';
import { adminWarrantyService } from '../../../services/adminWarrantyService';
import { adminProductService } from '../../../services/adminProductService';
import { adminUserService } from '../../../services/adminUserService';
import type {
    WarrantyRequestItem,
    WarrantyRequestStatus,
    TechnicalHandlingUpdateInput,
} from '../../../types/adminWarranty';
import { formatVND } from '../../../utils/format';
import { formatDateTime } from '../../../utils/date';
import {
    AssignTechnicianModal,
    CompleteWarrantyModal,
    ExchangeOneToOneModal,
    RejectWarrantyModal,
    getExchangePartState,
} from './components/WarrantyStageModals';

type NormalizedRequestStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

function normalizeRequestStatus(st: WarrantyRequestItem['status']): NormalizedRequestStatus {
    if (st === 'PENDING' || st === 0 || String(st) === '0') return 'PENDING';
    if (st === 'IN_PROGRESS' || st === 1 || String(st) === '1') return 'IN_PROGRESS';
    if (st === 'COMPLETED' || st === 3 || String(st) === '3') return 'COMPLETED';
    return 'REJECTED';
}

function isExchangedRequest(item: WarrantyRequestItem): boolean {
    return Boolean(
        item.replacementSerialNumber ||
            item.resolutionType === 'EXCHANGE_1_1' ||
            item.resolutionType === 'NEW_EXCHANGE'
    );
}

const DEFAULT_TECHNICIANS = [
    { id: 12, name: 'Trịnh Quốc Bảo (Kỹ thuật trưởng)', phone: '0981122334' },
    { id: 14, name: 'Đặng Tuấn Anh (Kỹ thuật viên phần cứng)', phone: '0977223344' },
    { id: 15, name: 'Lê Hoàng Long (Kỹ thuật viên VGA & Main)', phone: '0966334455' },
    { id: 16, name: 'Nguyễn Văn Minh (Kỹ thuật viên hệ thống)', phone: '0933445566' },
];

interface CatalogProductOption {
    id: number;
    name: string;
    code?: string;
    price: number;
}

interface DraftSparePart {
    tempId: string;
    productId: number;
    productName: string;
    productCode?: string;
    quantity: number;
    unitCost: number;
}

export default function TechnicalHandlingList() {
    const navigate = useNavigate();
    const { addToast } = useToast();
    const { user } = useAuth();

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
    const [isAssignOpen, setIsAssignOpen] = useState<boolean>(false);
    const [isHandlingOpen, setIsHandlingOpen] = useState<boolean>(false);
    const [isCompleteOpen, setIsCompleteOpen] = useState<boolean>(false);
    const [isExchangeOpen, setIsExchangeOpen] = useState<boolean>(false);
    const [isRejectOpen, setIsRejectOpen] = useState<boolean>(false);
    const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
    const [detailTab, setDetailTab] = useState<string>('diagnostic');

    // Handling Form State
    const [techId, setTechId] = useState<string>('');
    const [faultType, setFaultType] = useState<string>('MANUFACTURER');
    const [inspectionNotes, setInspectionNotes] = useState<string>('');
    const [solution, setSolution] = useState<string>('');
    const [submittingAction, setSubmittingAction] = useState<'SAVE' | 'COMPLETED' | 'REJECTED' | null>(null);
    const isSubmitting = submittingAction !== null;

    // Technicians & Spare parts state
    const [technicians, setTechnicians] = useState<Array<{ id: number; name: string; phone?: string }>>(DEFAULT_TECHNICIANS);
    const technicianOptions = useMemo(() => {
        if (!user) return technicians;
        const rawId = user.id != null ? String(user.id).trim() : '';
        if (!rawId || !/^\d+$/.test(rawId)) return technicians;
        const parsedId = Number(rawId);
        if (technicians.some((t) => t.id === parsedId)) {
            return technicians;
        }
        return [
            {
                id: parsedId,
                name: user.fullName || user.username || `Nhân viên #${parsedId}`,
                phone: user.phone || undefined,
            },
            ...technicians,
        ];
    }, [technicians, user]);
    const [sparePartProductId, setSparePartProductId] = useState<string>('');
    const [selectedPartProduct, setSelectedPartProduct] = useState<CatalogProductOption | null>(null);
    const [partSearchQuery, setPartSearchQuery] = useState<string>('');
    const [partSearchResults, setPartSearchResults] = useState<CatalogProductOption[]>([]);
    const [isSearchingPart, setIsSearchingPart] = useState<boolean>(false);
    const [hasSearchedPart, setHasSearchedPart] = useState<boolean>(false);
    const [isPartDropdownOpen, setIsPartDropdownOpen] = useState<boolean>(false);
    const [highlightedPartIdx, setHighlightedPartIdx] = useState<number>(-1);
    const partSearchSeqRef = useRef<number>(0);
    const partPickerRef = useRef<HTMLDivElement>(null);
    const partInputRef = useRef<HTMLInputElement>(null);
    const [sparePartQty, setSparePartQty] = useState<number>(1);
    const [sparePartCost, setSparePartCost] = useState<number>(0);
    const [pendingParts, setPendingParts] = useState<DraftSparePart[]>([]);

    const formatPartOptionLabel = useCallback((p: CatalogProductOption) => {
        return `${p.code ? `[${p.code}] ` : ''}${p.name}`;
    }, []);

    // Load real technicians (products are searched on-demand only when user types)
    useEffect(() => {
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

    // Debounced remote search for spare part products (only queries when user enters a keyword)
    useEffect(() => {
        if (!isHandlingOpen) return;

        const trimmed = partSearchQuery.trim();
        if (!trimmed) {
            partSearchSeqRef.current += 1;
            setPartSearchResults([]);
            setIsSearchingPart(false);
            setHasSearchedPart(false);
            setHighlightedPartIdx(-1);
            return;
        }

        if (selectedPartProduct && trimmed === formatPartOptionLabel(selectedPartProduct)) {
            setIsSearchingPart(false);
            return;
        }

        const seq = ++partSearchSeqRef.current;
        setIsSearchingPart(true);

        const timer = window.setTimeout(async () => {
            try {
                const res: any = await adminProductService.getAllProducts({
                    keyword: trimmed,
                    page: 0,
                    size: 20,
                });
                if (seq !== partSearchSeqRef.current) return;
                const items: CatalogProductOption[] = (res?.content || []).map((p: any) => ({
                    id: Number(p.id),
                    name: p.name,
                    code: p.code,
                    price: Number(p.price) || 0,
                }));
                setPartSearchResults(items);
                setHasSearchedPart(true);
                setHighlightedPartIdx(items.length > 0 ? 0 : -1);
            } catch (err: any) {
                if (seq !== partSearchSeqRef.current) return;
                setPartSearchResults([]);
                setHasSearchedPart(true);
                setHighlightedPartIdx(-1);
                addToast({
                    type: 'error',
                    title: 'Lỗi tìm kiếm linh kiện',
                    message: err?.message || 'Không thể tìm kiếm sản phẩm / linh kiện.',
                });
            } finally {
                if (seq === partSearchSeqRef.current) {
                    setIsSearchingPart(false);
                }
            }
        }, 350);

        return () => window.clearTimeout(timer);
    }, [partSearchQuery, isHandlingOpen, selectedPartProduct, formatPartOptionLabel, addToast]);

    // Close spare part search dropdown on outside click
    useEffect(() => {
        if (!isPartDropdownOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (partPickerRef.current && !partPickerRef.current.contains(event.target as Node)) {
                setIsPartDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isPartDropdownOpen]);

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

    const [tabCounts, setTabCounts] = useState({
        total: 0,
        pending: 0,
        inProgress: 0,
        completed: 0,
    });

    const fetchTabCounts = useCallback(async () => {
        try {
            const [allRes, pendingRes, inProgressRes, completedRes] = await Promise.all([
                adminWarrantyService.getAllRequests({ page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'PENDING', page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'IN_PROGRESS', page: 0, size: 1 }),
                adminWarrantyService.getAllRequests({ status: 'COMPLETED', page: 0, size: 1 }),
            ]);
            setTabCounts({
                total: Number(allRes.totalElements ?? 0),
                pending: Number(pendingRes.totalElements ?? 0),
                inProgress: Number(inProgressRes.totalElements ?? 0),
                completed: Number(completedRes.totalElements ?? 0),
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

    // KPI Metrics (tổng thực tế từ Backend, độc lập với tab & phân trang)
    const stats = tabCounts;

    // Open Stage Modals
    const handleOpenAssign = (r: WarrantyRequestItem) => {
        setSelectedRequest(r);
        setIsAssignOpen(true);
    };

    const handleOpenComplete = (r: WarrantyRequestItem) => {
        setSelectedRequest(r);
        setIsCompleteOpen(true);
    };

    const handleOpenExchange = (r: WarrantyRequestItem) => {
        setSelectedRequest(r);
        setIsExchangeOpen(true);
    };

    const handleOpenReject = (r: WarrantyRequestItem) => {
        setSelectedRequest(r);
        setIsRejectOpen(true);
    };

    const handleStageSuccess = () => {
        fetchRequests();
        fetchTabCounts();
    };

    // Open Handling Modal (Stage 2: Diagnosis & Spare Parts)
    const handleOpenHandling = (r: WarrantyRequestItem) => {
        partSearchSeqRef.current += 1;
        setSelectedRequest(r);
        setTechId(r.technicianId ? String(r.technicianId) : '');
        setFaultType(r.faultType || 'MANUFACTURER');
        setInspectionNotes(r.inspectionNotes || '');
        setSolution(r.solution || '');
        setSparePartProductId('');
        setSelectedPartProduct(null);
        setPartSearchQuery('');
        setPartSearchResults([]);
        setIsSearchingPart(false);
        setHasSearchedPart(false);
        setIsPartDropdownOpen(false);
        setHighlightedPartIdx(-1);
        setSparePartQty(1);
        setSparePartCost(0);
        setPendingParts([]);
        handlingValidation.resetErrors();
        partValidation.resetErrors();
        setIsHandlingOpen(true);
    };

    const handleSelectPartProduct = (product: CatalogProductOption) => {
        setSelectedPartProduct(product);
        setSparePartProductId(String(product.id));
        setPartSearchQuery(formatPartOptionLabel(product));
        setSparePartCost(product.price);
        setIsPartDropdownOpen(false);
        setHighlightedPartIdx(-1);
        partValidation.clearFieldError('sparePartProductId');
    };

    const handleClearPartProduct = () => {
        partSearchSeqRef.current += 1;
        setSelectedPartProduct(null);
        setSparePartProductId('');
        setPartSearchQuery('');
        setPartSearchResults([]);
        setHasSearchedPart(false);
        setIsSearchingPart(false);
        setHighlightedPartIdx(-1);
        setSparePartCost(0);
        setIsPartDropdownOpen(true);
        partInputRef.current?.focus();
    };

    const handlingFormRef = useRef<HTMLDivElement>(null);
    const handlingValidation = useFormValidation<{
        techId: string;
        inspectionNotes: string;
        solution: string;
    }>({
        containerRef: handlingFormRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên phụ trách' : undefined),
            inspectionNotes: () => undefined,
            solution: () => undefined,
        },
    });

    // Submit Handling Update (save draft, complete, or reject)
    const handleSubmitHandling = async (targetStatus?: 'COMPLETED' | 'REJECTED') => {
        if (!selectedRequest) return;
        const baseOk = handlingValidation.validateAll({ techId, inspectionNotes, solution });
        if (!baseOk) return;

        if (targetStatus === 'COMPLETED') {
            let hasError = false;
            if (!inspectionNotes.trim()) {
                handlingValidation.setFieldError('inspectionNotes', 'Vui lòng nhập biên bản giám định trước khi hoàn thành');
                hasError = true;
            }
            if (!solution.trim()) {
                handlingValidation.setFieldError('solution', 'Vui lòng nhập biện pháp xử lý & kết quả kiểm thử trước khi hoàn thành');
                hasError = true;
            }
            if (hasError) return;
        } else if (targetStatus === 'REJECTED') {
            if (!inspectionNotes.trim()) {
                handlingValidation.setFieldError('inspectionNotes', 'Vui lòng nhập lý do từ chối bảo hành trong biên bản giám định');
                return;
            }
        }

        const nextStatus: NormalizedRequestStatus =
            targetStatus ?? normalizeRequestStatus(selectedRequest.status);

        setSubmittingAction(targetStatus ?? 'SAVE');
        try {
            const tech = technicianOptions.find((t) => String(t.id) === techId);
            const hasParts = (selectedRequest.parts?.length || 0) + (targetStatus === 'REJECTED' ? 0 : pendingParts.length) > 0;
            const input: TechnicalHandlingUpdateInput = {
                requestId: selectedRequest.id,
                technicianId: tech ? tech.id : (techId ? Number(techId) : undefined),
                technicianName: tech ? tech.name : undefined,
                faultType: faultType as any,
                inspectionNotes: inspectionNotes.trim(),
                solution: solution.trim(),
                status: nextStatus,
                ...(targetStatus === 'COMPLETED'
                    ? { resolutionType: hasParts ? 'PART_REPLACEMENT' : 'REPAIR' }
                    : {}),
            };

            let latestRequest: WarrantyRequestItem = selectedRequest;

            // Commit draft spare parts BEFORE updating status (skip if rejecting)
            if (targetStatus !== 'REJECTED' && pendingParts.length > 0) {
                const remainingDrafts = [...pendingParts];
                while (remainingDrafts.length > 0) {
                    const part = remainingDrafts[0];
                    latestRequest = await adminWarrantyService.addPartToRequest(selectedRequest.id, {
                        productId: part.productId,
                        productName: part.productName,
                        quantity: part.quantity,
                        unitCost: part.unitCost,
                    });
                    remainingDrafts.shift();
                    setSelectedRequest({ ...latestRequest });
                    setPendingParts([...remainingDrafts]);
                }
            }

            latestRequest = await adminWarrantyService.updateTechnicalHandling(input);

            const toastMeta =
                targetStatus === 'COMPLETED'
                    ? {
                          type: 'success' as const,
                          title: 'Hoàn thành bảo hành',
                          message: `Phiếu ${selectedRequest.requestCode} đã chuyển sang Hoàn tất.`,
                      }
                    : targetStatus === 'REJECTED'
                      ? {
                            type: 'warning' as const,
                            title: 'Đã từ chối bảo hành',
                            message: `Phiếu ${selectedRequest.requestCode} đã chuyển sang Từ chối bảo hành.`,
                        }
                      : {
                            type: 'success' as const,
                            title: 'Cập nhật thành công',
                            message: `Đã lưu biên bản xử lý kỹ thuật cho ca ${selectedRequest.requestCode}`,
                        };

            addToast(toastMeta);
            setPendingParts([]);
            setIsHandlingOpen(false);
            fetchRequests();
            fetchTabCounts();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Cập nhật thất bại',
                message: error?.response?.data?.message || error?.message || 'Lỗi lưu thông tin kỹ thuật',
            });
        } finally {
            setSubmittingAction(null);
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

    // Add Spare Part to local draft list (committed when user clicks Lưu)
    const handleAddPart = () => {
        if (!selectedRequest) return;
        if (!partValidation.validateAll({ sparePartProductId, sparePartQty })) return;
        const parsedProductId = Number(sparePartProductId);
        const product = selectedPartProduct || partSearchResults.find((p) => p.id === parsedProductId);
        if (!product) {
            partValidation.setFieldError('sparePartProductId', 'Vui lòng chọn linh kiện thay thế từ danh sách tìm kiếm');
            return;
        }

        const newDraft: DraftSparePart = {
            tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            productId: product.id,
            productName: product.name,
            productCode: product.code,
            quantity: Math.max(1, Number(sparePartQty) || 1),
            unitCost: Math.max(0, Number(sparePartCost) || 0),
        };

        setPendingParts((prev) => [...prev, newDraft]);
        partSearchSeqRef.current += 1;
        setSelectedPartProduct(null);
        setSparePartProductId('');
        setPartSearchQuery('');
        setPartSearchResults([]);
        setHasSearchedPart(false);
        setIsSearchingPart(false);
        setIsPartDropdownOpen(false);
        setHighlightedPartIdx(-1);
        setSparePartQty(1);
        setSparePartCost(0);
        partValidation.resetErrors();
    };

    // Remove unsaved draft spare part before saving
    const handleRemovePendingPart = (tempId: string) => {
        setPendingParts((prev) => prev.filter((item) => item.tempId !== tempId));
    };

    // Export CSV
    const handleExport = () => {
        if (requests.length === 0) {
            addToast({ type: 'warning', title: 'Chưa có dữ liệu', message: 'Không có báo cáo kỹ thuật nào để xuất CSV.' });
            return;
        }

        const headers = ['Mã phiếu', 'Serial máy', 'Serial đổi mới', 'Sản phẩm', 'Khách hàng', 'Kỹ thuật viên', 'Phân loại lỗi', 'Chẩn đoán', 'Biện pháp giải quyết', 'Trạng thái'];
        const csvRows = requests.map((r) => {
            const st = normalizeRequestStatus(r.status);
            const statusLabel =
                st === 'PENDING'
                    ? 'Chờ nhận ca'
                    : st === 'IN_PROGRESS'
                      ? 'Đang xử lý'
                      : st === 'COMPLETED'
                        ? isExchangedRequest(r)
                            ? 'Hoàn tất (Đổi mới 1:1)'
                            : 'Hoàn tất'
                        : 'Từ chối bảo hành';
            return [
                `"${r.requestCode}"`,
                `"${r.serialNumber}"`,
                `"${r.replacementSerialNumber || ''}"`,
                `"${r.productName.replace(/"/g, '""')}"`,
                `"${r.customerName}"`,
                `"${r.technicianName || 'Chưa phân công'}"`,
                r.faultType === 'MANUFACTURER'
                    ? 'Lỗi nhà sản xuất'
                    : r.faultType === 'USER_DAMAGE'
                        ? 'Lỗi người dùng / Ngoại lực'
                        : r.faultType === 'SOFTWARE'
                            ? 'Lỗi phần mềm / BIOS'
                            : 'Khác',
                `"${(r.inspectionNotes || '').replace(/"/g, '""')}"`,
                `"${(r.solution || '').replace(/"/g, '""')}"`,
                `"${statusLabel}"`,
            ];
        });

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
            render: (item) => {
                const st = normalizeRequestStatus(item.status);
                const exState = getExchangePartState(item);
                return (
                    <div className="space-y-0.5 min-w-[155px]">
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {item.requestCode}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                            SN: {item.serialNumber}
                        </div>
                        {exState.isExchangeRequested && (
                            <div
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap ${
                                    exState.isWaitingWarehouse && st !== 'COMPLETED'
                                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                                        : exState.isReadyToComplete && st !== 'COMPLETED'
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                          : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                            >
                                <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                    {exState.isWaitingWarehouse && st !== 'COMPLETED'
                                        ? 'Chờ kho gán SN đổi 1:1'
                                        : exState.assignedSerial
                                          ? `${st === 'COMPLETED' ? 'Đổi 1:1' : 'Sẵn sàng đổi 1:1'}: ${exState.assignedSerial}`
                                          : 'Đổi mới 1:1'}
                                </span>
                            </div>
                        )}
                    </div>
                );
            },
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
                        : item.faultType === 'USER_DAMAGE'
                        ? { label: 'Lỗi ngoại lực', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                        : item.faultType === 'SOFTWARE'
                        ? { label: 'Lỗi phần mềm / BIOS', cls: 'bg-slate-50 text-slate-700 border-slate-200' }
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
                const totalCost = parts.reduce(
                    (sum, p) => sum + (Number(p.unitCost) || 0) * (Number(p.quantity) || 1),
                    0
                );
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
                const st = normalizeRequestStatus(item.status);
                const handleViewDetail = async () => {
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
                };

                const actions: AdminActionItem[] = [
                    {
                        key: 'view',
                        label: 'Xem chi tiết',
                        icon: Eye,
                        onClick: handleViewDetail,
                    },
                ];
                const moreActions: AdminActionItem[] = [];

                if (st === 'PENDING') {
                    actions.push({
                        key: 'assign',
                        label: 'Nhận ca & Phân công',
                        description: 'Giao KTV và chuyển sang Đang xử lý',
                        icon: UserCheck,
                        variant: 'primary',
                        highlight: true,
                        onClick: () => handleOpenAssign(item),
                    });
                    moreActions.push(
                        {
                            key: 'diagnose',
                            label: 'Giám định & Xuất linh kiện',
                            description: 'Cập nhật chẩn đoán và kê linh kiện',
                            icon: Wrench,
                            variant: 'primary',
                            onClick: () => handleOpenHandling(item),
                        },
                        {
                            key: 'exchange',
                            label: 'Đổi mới 1:1 tại quầy',
                            description: 'Thu hồi serial lỗi & xuất serial mới',
                            icon: ArrowLeftRight,
                            variant: 'warning',
                            onClick: () => handleOpenExchange(item),
                        },
                        {
                            key: 'complete',
                            label: 'Hoàn tất & Nghiệm thu',
                            description: 'Chốt hoàn tất trả thiết bị cho khách',
                            icon: CheckCircle2,
                            variant: 'success',
                            onClick: () => handleOpenComplete(item),
                        },
                        {
                            key: 'reject',
                            label: 'Từ chối bảo hành',
                            description: 'Đóng phiếu do không đủ điều kiện BH',
                            icon: XCircle,
                            variant: 'danger',
                            dividerBefore: true,
                            onClick: () => handleOpenReject(item),
                        }
                    );
                } else if (st === 'IN_PROGRESS') {
                    const exState = getExchangePartState(item);
                    actions.push({
                        key: 'diagnose',
                        label: 'Giám định & Linh kiện',
                        description: 'Cập nhật chẩn đoán và xuất linh kiện',
                        icon: Wrench,
                        variant: 'primary',
                        highlight: true,
                        onClick: () => handleOpenHandling(item),
                    });
                    moreActions.push(
                        {
                            key: 'complete',
                            label: 'Hoàn tất & Nghiệm thu',
                            description: 'Chốt hoàn tất trả thiết bị cho khách',
                            icon: CheckCircle2,
                            variant: 'success',
                            onClick: () => handleOpenComplete(item),
                        },
                        {
                            key: 'exchange',
                            label: exState.isReadyToComplete
                                ? 'Hoàn tất đổi mới 1:1'
                                : exState.isWaitingWarehouse
                                  ? 'Đổi mới 1:1 (Chờ kho gán SN)'
                                  : 'Đổi mới 1:1',
                            description: exState.isReadyToComplete
                                ? `Thủ kho đã gán SN ${exState.assignedSerial}`
                                : exState.isWaitingWarehouse
                                  ? 'Đang chờ Thủ kho gán Serial tại Kho linh kiện'
                                  : 'Yêu cầu kho xuất máy hoặc đổi 1:1 tại quầy',
                            icon: ArrowLeftRight,
                            variant: exState.isReadyToComplete ? 'success' : 'warning',
                            onClick: () => handleOpenExchange(item),
                        },
                        {
                            key: 'reject',
                            label: 'Từ chối bảo hành',
                            description: 'Đóng phiếu do không đủ điều kiện BH',
                            icon: XCircle,
                            variant: 'danger',
                            dividerBefore: true,
                            onClick: () => handleOpenReject(item),
                        }
                    );
                } else {
                    moreActions.push({
                        key: 'edit-notes',
                        label: 'Cập nhật hồ sơ kỹ thuật',
                        description: 'Điều chỉnh ghi chú giám định / giải pháp',
                        icon: Edit,
                        onClick: () => handleOpenHandling(item),
                    });
                }

                return (
                    <AdminActionDropdown
                        actions={actions}
                        moreActions={moreActions}
                        maxInline={2}
                        minMenuWidth={240}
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

            {/* Modal Handling Update (Giai đoạn 2: Giám định & Linh kiện) */}
            <AdminModal
                isOpen={isHandlingOpen}
                onClose={() => !isSubmitting && setIsHandlingOpen(false)}
                title={`Giám định kỹ thuật & Linh kiện: ${selectedRequest?.requestCode || ''}`}
                size="lg"
                footer={(() => {
                    const currentSt = selectedRequest ? normalizeRequestStatus(selectedRequest.status) : null;
                    const canTransition = currentSt === 'PENDING' || currentSt === 'IN_PROGRESS';
                    return (
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <AdminButton
                                type="button"
                                variant="cancel"
                                onClick={() => setIsHandlingOpen(false)}
                                disabled={isSubmitting}
                            >
                                Hủy
                            </AdminButton>
                            <div className="flex flex-wrap items-center gap-2">
                                {canTransition && (
                                    <AdminButton
                                        type="button"
                                        variant="danger"
                                        icon={<XCircle className="w-4 h-4" />}
                                        isLoading={submittingAction === 'REJECTED'}
                                        disabled={isSubmitting}
                                        onClick={() => handleSubmitHandling('REJECTED')}
                                    >
                                        Từ chối
                                    </AdminButton>
                                )}
                                <AdminButton
                                    type="button"
                                    variant={canTransition ? 'secondary' : 'primary'}
                                    isLoading={submittingAction === 'SAVE'}
                                    disabled={isSubmitting}
                                    onClick={() => handleSubmitHandling()}
                                >
                                    Lưu biên bản
                                </AdminButton>
                                {canTransition && (
                                    <AdminButton
                                        type="button"
                                        variant="primary"
                                        icon={<CheckCircle2 className="w-4 h-4" />}
                                        isLoading={submittingAction === 'COMPLETED'}
                                        disabled={isSubmitting}
                                        onClick={() => handleSubmitHandling('COMPLETED')}
                                    >
                                        Hoàn thành
                                    </AdminButton>
                                )}
                            </div>
                        </div>
                    );
                })()}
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

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-6">
                            <AdminSelect
                                label="Kỹ thuật viên phụ trách"
                                placeholder="Chọn kỹ thuật viên..."
                                required
                                value={techId}
                                error={handlingValidation.errors.techId}
                                onBlur={() => handlingValidation.handleBlur('techId', { techId, inspectionNotes, solution })}
                                onChange={(e) => {
                                    handlingValidation.clearFieldError('techId');
                                    setTechId(e.target.value);
                                }}
                                options={technicianOptions.map((t) => ({ label: t.name, value: String(t.id) }))}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminLabel required>Phân loại nguồn gốc lỗi</AdminLabel>
                            <AdminSelect
                                value={faultType}
                                onChange={(e) => setFaultType(e.target.value)}
                                options={[
                                    { label: 'Lỗi nhà sản xuất (Bảo hành miễn phí)', value: 'MANUFACTURER' },
                                    { label: 'Lỗi do người dùng / Rơi vỡ / Sét đánh (Sửa tính phí)', value: 'USER_DAMAGE' },
                                    { label: 'Lỗi phần mềm / Xung đột driver / BIOS', value: 'SOFTWARE' },
                                    { label: 'Khác', value: 'OTHER' },
                                ]}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminTextarea
                                label="Biên bản kiểm tra & Giám định kỹ thuật"
                                required
                                rows={3}
                                placeholder="Mô tả nguyên nhân chẩn đoán: Đo xung clock bị mất, tụ đường nguồn chập, cháy chip IO..."
                                value={inspectionNotes}
                                error={handlingValidation.errors.inspectionNotes}
                                onChange={(e) => {
                                    handlingValidation.clearFieldError('inspectionNotes');
                                    setInspectionNotes(e.target.value);
                                }}
                            />
                        </div>

                        <div className="md:col-span-6">
                            <AdminTextarea
                                label="Biện pháp xử lý & Kết quả kiểm thử"
                                required
                                rows={3}
                                placeholder="Đã thay thế linh kiện gì, chạy thử nghiệm bằng phần mềm test tải bao nhiêu lâu..."
                                value={solution}
                                error={handlingValidation.errors.solution}
                                onChange={(e) => {
                                    handlingValidation.clearFieldError('solution');
                                    setSolution(e.target.value);
                                }}
                            />
                        </div>
                    </div>

                    {/* Section Add Spare Part quickly */}
                    <div ref={partSectionRef} className="border-t border-slate-200 pt-4">
                        <div className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-3 flex items-center justify-between">
                            <span>Linh kiện xuất dùng cho ca này</span>
                            <span className="text-slate-500 font-normal normal-case tabular-nums">
                                Đã lưu: {selectedRequest?.parts?.length || 0} món
                                {pendingParts.length > 0 && (
                                    <span className="ml-1.5 text-blue-600 font-medium">
                                        · Chờ lưu: +{pendingParts.length} món
                                    </span>
                                )}
                            </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                            <div className="md:col-span-6" ref={partPickerRef}>
                                <AdminLabel required>Chọn linh kiện từ kho</AdminLabel>
                                <div className="relative">
                                    <div
                                        className={`flex items-center rounded-md border bg-white transition-colors ${
                                            partValidation.errors.sparePartProductId
                                                ? 'border-red-500 ring-1 ring-red-500'
                                                : isPartDropdownOpen
                                                  ? 'border-blue-600 ring-1 ring-blue-600'
                                                  : 'border-slate-300 hover:border-slate-400'
                                        }`}
                                    >
                                        <span className="inline-flex items-center pl-3 text-slate-400 shrink-0">
                                            <Search className="w-4 h-4" />
                                        </span>
                                        <input
                                            ref={partInputRef}
                                            type="text"
                                            value={partSearchQuery}
                                            placeholder="Nhập tên hoặc mã linh kiện để tìm kiếm..."
                                            aria-invalid={Boolean(partValidation.errors.sparePartProductId)}
                                            aria-expanded={isPartDropdownOpen}
                                            aria-autocomplete="list"
                                            onFocus={() => setIsPartDropdownOpen(true)}
                                            onBlur={() => {
                                                window.setTimeout(() => {
                                                    if (
                                                        partPickerRef.current &&
                                                        !partPickerRef.current.contains(document.activeElement)
                                                    ) {
                                                        partValidation.handleBlur('sparePartProductId', {
                                                            sparePartProductId,
                                                            sparePartQty,
                                                        });
                                                    }
                                                }, 120);
                                            }}
                                            onChange={(e) => {
                                                const nextVal = e.target.value;
                                                setPartSearchQuery(nextVal);
                                                setIsPartDropdownOpen(true);
                                                if (selectedPartProduct) {
                                                    setSelectedPartProduct(null);
                                                    setSparePartProductId('');
                                                }
                                                if (partValidation.errors.sparePartProductId) {
                                                    partValidation.clearFieldError('sparePartProductId');
                                                }
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'ArrowDown') {
                                                    e.preventDefault();
                                                    if (!isPartDropdownOpen) {
                                                        setIsPartDropdownOpen(true);
                                                    } else if (partSearchResults.length > 0) {
                                                        setHighlightedPartIdx((prev) =>
                                                            (prev + 1) % partSearchResults.length
                                                        );
                                                    }
                                                } else if (e.key === 'ArrowUp') {
                                                    e.preventDefault();
                                                    if (partSearchResults.length > 0) {
                                                        setHighlightedPartIdx((prev) =>
                                                            (prev - 1 + partSearchResults.length) %
                                                            partSearchResults.length
                                                        );
                                                    }
                                                } else if (e.key === 'Enter' && isPartDropdownOpen) {
                                                    const target = partSearchResults[highlightedPartIdx];
                                                    if (target) {
                                                        e.preventDefault();
                                                        handleSelectPartProduct(target);
                                                    }
                                                } else if (e.key === 'Escape' && isPartDropdownOpen) {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    setIsPartDropdownOpen(false);
                                                }
                                            }}
                                            className="w-full px-2.5 py-2 font-sans text-sm text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400"
                                        />
                                        <div className="flex items-center pr-2.5 gap-1 shrink-0">
                                            {isSearchingPart && (
                                                <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                                            )}
                                            {(partSearchQuery || selectedPartProduct) && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearPartProduct}
                                                    className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                                                    title="Xóa tìm kiếm / chọn lại"
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {isPartDropdownOpen && (
                                        <div
                                            role="listbox"
                                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-md shadow-lg max-h-60 overflow-y-auto p-1.5 space-y-0.5"
                                        >
                                            {isSearchingPart ? (
                                                <div className="py-5 px-3 flex items-center justify-center gap-2 text-xs text-slate-500">
                                                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                                    <span>Đang tìm kiếm linh kiện...</span>
                                                </div>
                                            ) : !partSearchQuery.trim() ? (
                                                <div className="py-5 px-3 text-center text-xs text-slate-400">
                                                    Nhập tên hoặc mã SKU sản phẩm để tìm kiếm linh kiện trong kho
                                                </div>
                                            ) : hasSearchedPart && partSearchResults.length === 0 ? (
                                                <div className="py-5 px-3 text-center text-xs text-slate-500">
                                                    Không tìm thấy linh kiện phù hợp với từ khóa &ldquo;{partSearchQuery.trim()}&rdquo;
                                                </div>
                                            ) : (
                                                partSearchResults.map((p, idx) => {
                                                    const isSelected = String(p.id) === sparePartProductId;
                                                    const isHighlighted = idx === highlightedPartIdx;
                                                    return (
                                                        <button
                                                            key={p.id}
                                                            type="button"
                                                            role="option"
                                                            aria-selected={isSelected}
                                                            onMouseEnter={() => setHighlightedPartIdx(idx)}
                                                            onMouseDown={(e) => {
                                                                e.preventDefault();
                                                                handleSelectPartProduct(p);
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
                                                                    {p.code && (
                                                                        <span className="font-mono font-semibold text-slate-600 shrink-0 tabular-nums">
                                                                            [{p.code}]
                                                                        </span>
                                                                    )}
                                                                    <span className="truncate font-medium">
                                                                        {p.name}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2 shrink-0">
                                                                <span className="font-mono text-xs text-slate-600 tabular-nums">
                                                                    {formatVND(p.price)}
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
                                {partValidation.errors.sparePartProductId && (
                                    <p className="mt-1 text-xs text-red-600">
                                        {partValidation.errors.sparePartProductId}
                                    </p>
                                )}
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
                            <div className="md:col-span-2 md:pt-[26px]">
                                <AdminButton
                                    variant="secondary"
                                    icon={<Plus className="w-3.5 h-3.5" />}
                                    onClick={handleAddPart}
                                    disabled={isSubmitting}
                                    className="w-full"
                                >
                                    Thêm
                                </AdminButton>
                            </div>
                        </div>

                        {((selectedRequest?.parts && selectedRequest.parts.length > 0) || pendingParts.length > 0) && (
                            <div className="mt-3 border border-slate-200 rounded-md overflow-hidden bg-white">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                                        <tr>
                                            <th className="px-3 py-2 font-medium">Linh kiện</th>
                                            <th className="px-3 py-2 font-medium text-right">SL</th>
                                            <th className="px-3 py-2 font-medium text-right">Đơn giá</th>
                                            <th className="px-3 py-2 font-medium text-right">Serial / Trạng thái</th>
                                            <th className="px-3 py-2 font-medium text-right w-14">Xóa</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                        {selectedRequest?.parts?.map((p) => (
                                            <tr key={`saved-${p.id}`}>
                                                <td className="px-3 py-2 font-medium text-slate-900">
                                                    <div>{p.productName}</div>
                                                    {p.productCode && (
                                                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                                            {p.productCode}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                                                    {p.quantity}
                                                </td>
                                                <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-700">
                                                    {formatVND(p.unitCost)}
                                                </td>
                                                <td className="px-3 py-2 text-right font-mono text-xs text-slate-600 tabular-nums">
                                                    {p.serialNumbers?.join(', ') || 'Chưa gắn serial'}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <span className="text-[11px] text-slate-400">—</span>
                                                </td>
                                            </tr>
                                        ))}
                                        {pendingParts.map((p) => (
                                            <tr key={p.tempId} className="bg-blue-50/40">
                                                <td className="px-3 py-2 font-medium text-slate-900">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span>{p.productName}</span>
                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700">
                                                            Chưa lưu
                                                        </span>
                                                    </div>
                                                    {p.productCode && (
                                                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                                            {p.productCode}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                                                    {p.quantity}
                                                </td>
                                                <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-700">
                                                    {formatVND(p.unitCost)}
                                                </td>
                                                <td className="px-3 py-2 text-right text-xs text-blue-600">
                                                    Chờ lưu phiếu
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemovePendingPart(p.tempId)}
                                                        disabled={isSubmitting}
                                                        className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                                                        title="Xóa linh kiện chưa lưu"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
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

                                {isExchangedRequest(selectedRequest) && (
                                    <div className="p-3.5 rounded-md border border-amber-200 bg-amber-50/60 space-y-2">
                                        <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                                            <ArrowLeftRight className="w-3.5 h-3.5 text-amber-700" />
                                            <span>Thông tin đổi mới 1:1</span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                                            <div>
                                                <div className="text-amber-800/80">Serial lỗi thu hồi</div>
                                                <div className="font-mono font-semibold text-rose-700 tabular-nums mt-0.5">
                                                    {selectedRequest.defectiveSerialNumber || selectedRequest.serialNumber}
                                                </div>
                                            </div>
                                            <div>
                                                <div className="text-amber-800/80">Serial mới xuất đổi</div>
                                                <div className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
                                                    {selectedRequest.replacementSerialNumber || '—'}
                                                </div>
                                            </div>
                                            <div>
                                                <div className="text-amber-800/80">Thời điểm đổi mới</div>
                                                <div className="font-medium text-slate-800 mt-0.5 tabular-nums">
                                                    {selectedRequest.exchangedAt
                                                        ? formatDateTime(selectedRequest.exchangedAt)
                                                        : selectedRequest.completedAt
                                                          ? formatDateTime(selectedRequest.completedAt)
                                                          : '—'}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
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

            {/* Giai đoạn 1: Tiếp nhận & Phân công kỹ thuật */}
            <AssignTechnicianModal
                isOpen={isAssignOpen}
                request={selectedRequest}
                technicians={technicianOptions}
                onClose={() => setIsAssignOpen(false)}
                onSuccess={handleStageSuccess}
            />

            {/* Giai đoạn 3A: Hoàn tất & Nghiệm thu bảo hành */}
            <CompleteWarrantyModal
                isOpen={isCompleteOpen}
                request={selectedRequest}
                technicians={technicianOptions}
                onClose={() => setIsCompleteOpen(false)}
                onSuccess={handleStageSuccess}
            />

            {/* Giai đoạn 3B: Đổi mới 1:1 tại quầy */}
            <ExchangeOneToOneModal
                isOpen={isExchangeOpen}
                request={selectedRequest}
                technicians={technicianOptions}
                onClose={() => setIsExchangeOpen(false)}
                onSuccess={handleStageSuccess}
            />

            {/* Giai đoạn 3C: Từ chối bảo hành */}
            <RejectWarrantyModal
                isOpen={isRejectOpen}
                request={selectedRequest}
                technicians={technicianOptions}
                onClose={() => setIsRejectOpen(false)}
                onSuccess={handleStageSuccess}
            />
        </div>
    );
}
