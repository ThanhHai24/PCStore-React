import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    UserCheck,
    CheckCircle2,
    XCircle,
    ArrowLeftRight,
    AlertTriangle,
    Search,
    Loader2,
    Barcode,
    Check,
    PackageCheck,
    ShieldAlert,
    Clock,
    Send,
    ExternalLink,
} from 'lucide-react';
import {
    AdminModal,
    AdminModalFooter,
    AdminInput,
    AdminSelect,
    AdminButton,
    AdminLabel,
    AdminTextarea,
} from '../../../../components/admin/common/modal';
import { useFormValidation, isBlank } from '../../../../hooks/useFormValidation';
import { useToast } from '../../../../components/admin/common/toast';
import { usePermission } from '../../../../hooks/usePermission';
import { useAuth } from '../../../../context/AuthContext';
import { PERMISSIONS } from '../../../../config/rbac';
import { adminWarrantyService } from '../../../../services/adminWarrantyService';
import { adminGoodsReceiptService } from '../../../../services/adminGoodsReceiptService';
import type {
    WarrantyRequestItem,
    WarrantyFaultType,
    WarrantyResolutionType,
} from '../../../../types/adminWarranty';
import type { ProductSerialResponse } from '../../../../types/adminGoodsReceipt';
import { formatVND } from '../../../../utils/format';

export interface ExchangePartState {
    isExchangeRequested: boolean;
    assignedSerial: string | null;
    assignedSerialId?: number;
    isWaitingWarehouse: boolean;
    isReadyToComplete: boolean;
}

export function getExchangePartState(request: WarrantyRequestItem | null): ExchangePartState {
    if (!request) {
        return {
            isExchangeRequested: false,
            assignedSerial: null,
            assignedSerialId: undefined,
            isWaitingWarehouse: false,
            isReadyToComplete: false,
        };
    }

    const isResolutionExchange =
        request.resolutionType === 'EXCHANGE_1_1' || request.resolutionType === 'NEW_EXCHANGE';
    const activeParts = (request.parts || []).filter(
        (p) => p.status !== 'CANCELLED' && p.status !== 4 && p.status !== 'RETURNED' && p.status !== 3
    );

    const matchedPart =
        activeParts.find(
            (p) =>
                (request.productId && p.productId === request.productId) ||
                (isResolutionExchange && p.type === 'WARRANTY')
        ) || (isResolutionExchange ? activeParts[0] : undefined);

    const assignedSerial =
        request.replacementSerialNumber?.trim() ||
        matchedPart?.serialNumbers?.find((sn) => Boolean(sn && sn.trim()))?.trim() ||
        null;
    const assignedSerialId = request.replacementSerialId ?? matchedPart?.productSerialIds?.[0];
    const isExchangeRequested = isResolutionExchange || Boolean(request.replacementSerialNumber);

    return {
        isExchangeRequested,
        assignedSerial,
        assignedSerialId,
        isWaitingWarehouse: isExchangeRequested && !assignedSerial,
        isReadyToComplete: isExchangeRequested && Boolean(assignedSerial),
    };
}

export interface TechnicianOption {
    id: number;
    name: string;
    phone?: string;
}

interface BaseStageModalProps {
    isOpen: boolean;
    request: WarrantyRequestItem | null;
    technicians: TechnicianOption[];
    onClose: () => void;
    onSuccess: (updated: WarrantyRequestItem) => void;
}

function RequestSummaryHeader({ request }: { request: WarrantyRequestItem }) {
    return (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-slate-50/70 rounded-md border border-slate-200 text-xs">
            <div>
                <div className="text-slate-500">Mã phiếu</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {request.requestCode}
                </div>
            </div>
            <div>
                <div className="text-slate-500">Số Serial</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 truncate" title={request.serialNumber}>
                    {request.serialNumber}
                </div>
            </div>
            <div>
                <div className="text-slate-500">Thiết bị</div>
                <div className="font-medium text-slate-900 mt-0.5 line-clamp-2" title={request.productName}>
                    {request.productName}
                </div>
            </div>
            <div>
                <div className="text-slate-500">Khách hàng &amp; Lỗi ban đầu</div>
                <div className="font-medium text-slate-900 mt-0.5 truncate">{request.customerName}</div>
                <div className="text-slate-600 line-clamp-1" title={request.issueDescription}>
                    {request.issueDescription}
                </div>
            </div>
        </div>
    );
}

// ============================================================================
// 1. GIAI ĐOẠN 1: TIẾP NHẬN & PHÂN CÔNG KỸ THUẬT (PENDING -> IN_PROGRESS)
// ============================================================================
export const AssignTechnicianModal: React.FC<BaseStageModalProps> = ({
    isOpen,
    request,
    technicians,
    onClose,
    onSuccess,
}) => {
    const { addToast } = useToast();
    const { user } = useAuth();
    const [techId, setTechId] = useState<string>('');
    const [initialNotes, setInitialNotes] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const availableTechnicians = useMemo(() => {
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

    const currentTechId = useMemo(() => {
        if (!user) return '';
        const rawId = user.id != null ? String(user.id).trim() : '';
        if (rawId && /^\d+$/.test(rawId)) {
            return rawId;
        }
        const normalizedFullName = (user.fullName || '').trim().toLowerCase();
        const normalizedUsername = (user.username || '').trim().toLowerCase();
        const matched = availableTechnicians.find((t) => {
            const name = t.name.trim().toLowerCase();
            return (
                (normalizedFullName && name === normalizedFullName) ||
                (normalizedUsername && name === normalizedUsername)
            );
        });
        return matched ? String(matched.id) : '';
    }, [user, availableTechnicians]);

    const formRef = useRef<HTMLDivElement>(null);
    const validation = useFormValidation<{ techId: string }>({
        containerRef: formRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên phụ trách' : undefined),
        },
    });

    useEffect(() => {
        if (isOpen && request) {
            setTechId(request.technicianId ? String(request.technicianId) : currentTechId);
            setInitialNotes(request.inspectionNotes || '');
            validation.resetErrors();
        }
    }, [isOpen, request]);

    useEffect(() => {
        if (isOpen && request && !request.technicianId && currentTechId) {
            setTechId((prev) => prev || currentTechId);
        }
    }, [isOpen, request, currentTechId]);

    const handleSubmit = async () => {
        if (!request) return;
        if (!validation.validateAll({ techId })) return;

        setIsSubmitting(true);
        try {
            const tech = availableTechnicians.find((t) => String(t.id) === techId);
            const updated = await adminWarrantyService.updateTechnicalHandling({
                requestId: request.id,
                technicianId: tech ? tech.id : Number(techId),
                technicianName: tech?.name,
                inspectionNotes: initialNotes.trim() || undefined,
                faultType: request.faultType || 'MANUFACTURER',
                solution: request.solution || undefined,
                status: 'IN_PROGRESS',
            });
            addToast({
                type: 'success',
                title: 'Đã phân công kỹ thuật viên',
                message: `Ca ${request.requestCode} đã chuyển sang trạng thái Đang xử lý.`,
            });
            onSuccess(updated);
            onClose();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Phân công thất bại',
                message: error?.message || 'Không thể tiếp nhận và phân công ca kỹ thuật.',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={`Tiếp nhận & Phân công kỹ thuật: ${request?.requestCode || ''}`}
            size="md"
            footer={
                <AdminModalFooter
                    onCancel={onClose}
                    cancelText="Hủy"
                    onSubmit={handleSubmit}
                    isSubmitting={isSubmitting}
                    submitText="Xác nhận nhận ca"
                />
            }
        >
            {request && (
                <div ref={formRef} className="space-y-4">
                    <RequestSummaryHeader request={request} />

                    <div className="flex items-start gap-2.5 p-3 rounded-md bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900">
                        <UserCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <div>
                            Phiếu bảo hành sẽ được chuyển từ <strong>Chờ nhận ca</strong> sang{' '}
                            <strong>Đang xử lý kỹ thuật</strong> ngay sau khi phân công kỹ thuật viên.
                        </div>
                    </div>

                    <div>
                        <AdminSelect
                            label="Kỹ thuật viên phụ trách"
                            placeholder="Chọn kỹ thuật viên..."
                            required
                            value={techId}
                            error={validation.errors.techId}
                            onBlur={() => validation.handleBlur('techId', { techId })}
                            onChange={(e) => {
                                validation.clearFieldError('techId');
                                setTechId(e.target.value);
                            }}
                            options={availableTechnicians.map((t) => ({ label: t.name, value: String(t.id) }))}
                        />
                    </div>

                    <div>
                        <AdminLabel>Ghi chú tiếp nhận / Kiểm tra sơ bộ</AdminLabel>
                        <AdminTextarea
                            rows={3}
                            placeholder="Ghi nhận tình trạng ban đầu khi nhận máy tại bàn kỹ thuật (tem niêm phong, dấu hiệu vật lý, lỗi sơ bộ...)"
                            value={initialNotes}
                            onChange={(e) => setInitialNotes(e.target.value)}
                        />
                    </div>
                </div>
            )}
        </AdminModal>
    );
};

// ============================================================================
// 2. GIAI ĐOẠN 3A: HOÀN TẤT & NGHIỆM THU BẢO HÀNH (IN_PROGRESS -> COMPLETED)
// ============================================================================
export const CompleteWarrantyModal: React.FC<BaseStageModalProps> = ({
    isOpen,
    request,
    technicians,
    onClose,
    onSuccess,
}) => {
    const { addToast } = useToast();
    const [techId, setTechId] = useState<string>('');
    const [faultType, setFaultType] = useState<WarrantyFaultType>('MANUFACTURER');
    const [resolutionType, setResolutionType] = useState<WarrantyResolutionType>('REPAIR');
    const [inspectionNotes, setInspectionNotes] = useState<string>('');
    const [solution, setSolution] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const formRef = useRef<HTMLDivElement>(null);
    const validation = useFormValidation<{
        techId: string;
        inspectionNotes: string;
        solution: string;
    }>({
        containerRef: formRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên thực hiện' : undefined),
            inspectionNotes: (val) => (isBlank(val) ? 'Vui lòng nhập kết quả giám định kỹ thuật' : undefined),
            solution: (val) => (isBlank(val) ? 'Vui lòng nhập biện pháp xử lý & kết quả kiểm thử' : undefined),
        },
    });

    useEffect(() => {
        if (isOpen && request) {
            setTechId(request.technicianId ? String(request.technicianId) : '');
            setFaultType(request.faultType || 'MANUFACTURER');
            const defaultRes: WarrantyResolutionType =
                request.resolutionType && request.resolutionType !== 'EXCHANGE_1_1' && request.resolutionType !== 'NEW_EXCHANGE'
                    ? request.resolutionType
                    : request.parts && request.parts.length > 0
                      ? 'PART_REPLACEMENT'
                      : 'REPAIR';
            setResolutionType(defaultRes);
            setInspectionNotes(request.inspectionNotes || '');
            setSolution(request.solution || '');
            validation.resetErrors();
        }
    }, [isOpen, request]);

    const partsStats = useMemo(() => {
        const parts = request?.parts || [];
        const totalCost = parts.reduce(
            (sum, p) => sum + (Number(p.unitCost) || 0) * (Number(p.quantity) || 1),
            0
        );
        const unassignedCount = parts.filter(
            (p) => p.productId && (!p.serialNumbers || p.serialNumbers.length < p.quantity)
        ).length;
        return { count: parts.length, totalCost, unassignedCount };
    }, [request]);

    const handleSubmit = async () => {
        if (!request) return;
        if (!validation.validateAll({ techId, inspectionNotes, solution })) return;

        setIsSubmitting(true);
        try {
            const tech = technicians.find((t) => String(t.id) === techId);
            const updated = await adminWarrantyService.updateTechnicalHandling({
                requestId: request.id,
                technicianId: tech ? tech.id : Number(techId),
                technicianName: tech?.name,
                faultType,
                resolutionType,
                inspectionNotes: inspectionNotes.trim(),
                solution: solution.trim(),
                status: 'COMPLETED',
            });
            addToast({
                type: 'success',
                title: 'Hoàn tất bảo hành',
                message: `Phiếu ${request.requestCode} đã được chốt hoàn tất và sẵn sàng trả khách.`,
            });
            onSuccess(updated);
            onClose();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Không thể hoàn tất phiếu',
                message: error?.message || 'Lỗi khi chốt hoàn tất ca bảo hành.',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={`Hoàn tất & Nghiệm thu bảo hành: ${request?.requestCode || ''}`}
            size="lg"
            footer={
                <AdminModalFooter
                    onCancel={onClose}
                    cancelText="Hủy"
                    onSubmit={handleSubmit}
                    isSubmitting={isSubmitting}
                    submitText="Xác nhận hoàn tất"
                />
            }
        >
            {request && (
                <div ref={formRef} className="space-y-4">
                    <RequestSummaryHeader request={request} />

                    <div className="flex items-start gap-2.5 p-3 rounded-md bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                            <div>
                                Xác nhận thiết bị đã được sửa chữa/thay thế hoàn chỉnh và vượt qua kiểm thử. Sau khi hoàn tất, phiếu sẽ đóng lại.
                            </div>
                            {partsStats.count > 0 && (
                                <div className="text-emerald-800 font-medium tabular-nums">
                                    Linh kiện đã kê: {partsStats.count} hạng mục · Tổng chi phí: {formatVND(partsStats.totalCost)}
                                </div>
                            )}
                        </div>
                    </div>

                    {partsStats.unassignedCount > 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                                Lưu ý: Có <strong>{partsStats.unassignedCount}</strong> linh kiện chưa được thủ kho gán đủ số Serial xuất kho. Hãy kiểm tra ở mục <strong>Kho linh kiện bảo hành</strong> trước khi chốt nếu cần xuất serial.
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <AdminSelect
                            label="Kỹ thuật viên nghiệm thu"
                            placeholder="Chọn kỹ thuật viên..."
                            required
                            value={techId}
                            error={validation.errors.techId}
                            onBlur={() => validation.handleBlur('techId', { techId, inspectionNotes, solution })}
                            onChange={(e) => {
                                validation.clearFieldError('techId');
                                setTechId(e.target.value);
                            }}
                            options={technicians.map((t) => ({ label: t.name, value: String(t.id) }))}
                        />

                        <div>
                            <AdminLabel required>Phân loại lỗi</AdminLabel>
                            <AdminSelect
                                value={faultType}
                                onChange={(e) => setFaultType(e.target.value as WarrantyFaultType)}
                                options={[
                                    { label: 'Lỗi nhà sản xuất (Miễn phí)', value: 'MANUFACTURER' },
                                    { label: 'Lỗi người dùng / Ngoại lực', value: 'USER_DAMAGE' },
                                    { label: 'Lỗi phần mềm / BIOS', value: 'SOFTWARE' },
                                    { label: 'Khác', value: 'OTHER' },
                                ]}
                            />
                        </div>

                        <div>
                            <AdminLabel required>Hình thức xử lý</AdminLabel>
                            <AdminSelect
                                value={resolutionType}
                                onChange={(e) => setResolutionType(e.target.value as WarrantyResolutionType)}
                                options={[
                                    { label: 'Sửa chữa / Khắc phục (REPAIR)', value: 'REPAIR' },
                                    { label: 'Thay thế linh kiện (PART_REPLACEMENT)', value: 'PART_REPLACEMENT' },
                                ]}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <AdminTextarea
                                label="Kết quả giám định cuối cùng"
                                required
                                rows={3}
                                placeholder="Ghi rõ nguyên nhân lỗi đã xác định..."
                                value={inspectionNotes}
                                error={validation.errors.inspectionNotes}
                                onBlur={() => validation.handleBlur('inspectionNotes', { techId, inspectionNotes, solution })}
                                onChange={(e) => {
                                    validation.clearFieldError('inspectionNotes');
                                    setInspectionNotes(e.target.value);
                                }}
                            />
                        </div>
                        <div>
                            <AdminTextarea
                                label="Biện pháp xử lý & Kết quả kiểm thử"
                                required
                                rows={3}
                                placeholder="Mô tả chi tiết đã sửa/thay gì, kết quả stress test ổn định..."
                                value={solution}
                                error={validation.errors.solution}
                                onBlur={() => validation.handleBlur('solution', { techId, inspectionNotes, solution })}
                                onChange={(e) => {
                                    validation.clearFieldError('solution');
                                    setSolution(e.target.value);
                                }}
                            />
                        </div>
                    </div>
                </div>
            )}
        </AdminModal>
    );
};

// ============================================================================
// 3. GIAI ĐOẠN 3B: ĐỔI MỚI 1:1 (LUỒNG QUA THỦ KHO & ĐỔI TRỰC TIẾP TẠI QUẦY)
// ============================================================================
export const ExchangeOneToOneModal: React.FC<BaseStageModalProps> = ({
    isOpen,
    request,
    technicians,
    onClose,
    onSuccess,
}) => {
    const navigate = useNavigate();
    const { addToast } = useToast();
    const { hasPermission } = usePermission();
    const canViewWarehouseSerials = hasPermission(PERMISSIONS.SERIALS_VIEW);

    const [freshRequest, setFreshRequest] = useState<WarrantyRequestItem | null>(null);
    const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
    const activeRequest = freshRequest || request;

    const [exchangeMode, setExchangeMode] = useState<'WAREHOUSE' | 'DIRECT'>('WAREHOUSE');
    const [techId, setTechId] = useState<string>('');
    const [faultType, setFaultType] = useState<WarrantyFaultType>('MANUFACTURER');
    const [replacementSerialNumber, setReplacementSerialNumber] = useState<string>('');
    const [replacementSerialId, setReplacementSerialId] = useState<number | undefined>(undefined);
    const [inspectionNotes, setInspectionNotes] = useState<string>('');
    const [solution, setSolution] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // Available IN_STOCK serials for the same product (only loaded when user has SERIALS_VIEW)
    const [availableSerials, setAvailableSerials] = useState<ProductSerialResponse[]>([]);
    const [loadingSerials, setLoadingSerials] = useState<boolean>(false);
    const [serialFilter, setSerialFilter] = useState<string>('');

    const exchangeState = useMemo(() => getExchangePartState(activeRequest), [activeRequest]);
    const isDirectMode = canViewWarehouseSerials && !exchangeState.isReadyToComplete && exchangeMode === 'DIRECT';

    const formRef = useRef<HTMLDivElement>(null);
    const validation = useFormValidation<{
        techId: string;
        replacementSerialNumber: string;
        inspectionNotes: string;
    }>({
        containerRef: formRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên xác nhận đổi mới' : undefined),
            replacementSerialNumber: (val) => {
                if (!isDirectMode) return undefined;
                if (isBlank(val)) return 'Vui lòng chọn hoặc nhập số Serial sản phẩm mới xuất đổi';
                if (activeRequest && val.trim().toLowerCase() === activeRequest.serialNumber.trim().toLowerCase()) {
                    return 'Serial đổi mới không được trùng với Serial lỗi đang thu hồi';
                }
                return undefined;
            },
            inspectionNotes: (val) => (isBlank(val) ? 'Vui lòng nhập biên bản giám định đủ điều kiện đổi mới 1:1' : undefined),
        },
    });

    useEffect(() => {
        if (!isOpen || !request) return;

        setFreshRequest(request);
        setTechId(request.technicianId ? String(request.technicianId) : '');
        setFaultType(request.faultType || 'MANUFACTURER');
        setSerialFilter('');
        setInspectionNotes(request.inspectionNotes || '');
        setSolution(
            request.solution ||
                'Xác nhận lỗi phần cứng từ nhà sản xuất, thực hiện đổi mới 1:1 sản phẩm cùng model theo chính sách bảo hành.'
        );
        validation.resetErrors();

        const initialState = getExchangePartState(request);
        setReplacementSerialNumber(initialState.assignedSerial || '');
        setReplacementSerialId(initialState.assignedSerialId);
        setExchangeMode(
            canViewWarehouseSerials && !initialState.isExchangeRequested ? 'DIRECT' : 'WAREHOUSE'
        );

        let cancelled = false;
        setLoadingDetail(true);
        adminWarrantyService
            .getRequestById(request.id)
            .then((latest) => {
                if (cancelled) return;
                setFreshRequest(latest);
                const latestState = getExchangePartState(latest);
                if (latestState.assignedSerial) {
                    setReplacementSerialNumber(latestState.assignedSerial);
                    setReplacementSerialId(latestState.assignedSerialId);
                }
                if (latestState.isExchangeRequested) {
                    setExchangeMode('WAREHOUSE');
                }
            })
            .catch(() => {
                // Keep optimistic row data
            })
            .finally(() => {
                if (!cancelled) setLoadingDetail(false);
            });

        if (canViewWarehouseSerials && request.productId) {
            setLoadingSerials(true);
            adminGoodsReceiptService
                .getActiveSerialsByProduct(request.productId, {
                    status: 'IN_STOCK',
                    page: 0,
                    size: 200,
                })
                .then((res) => {
                    if (cancelled) return;
                    const list = (res.content || []).filter(
                        (s) =>
                            !s.terminated &&
                            !s.isTerminated &&
                            s.serialNumber.toLowerCase() !== request.serialNumber.toLowerCase()
                    );
                    setAvailableSerials(list);
                })
                .catch(() => {
                    if (!cancelled) setAvailableSerials([]);
                })
                .finally(() => {
                    if (!cancelled) setLoadingSerials(false);
                });
        } else {
            setAvailableSerials([]);
            setLoadingSerials(false);
        }

        return () => {
            cancelled = true;
        };
    }, [isOpen, request, canViewWarehouseSerials]);

    const filteredSerials = useMemo(() => {
        const kw = serialFilter.trim().toLowerCase();
        if (!kw) return availableSerials;
        return availableSerials.filter((s) => s.serialNumber.toLowerCase().includes(kw));
    }, [availableSerials, serialFilter]);

    const handlePickSerial = (serial: ProductSerialResponse) => {
        setReplacementSerialNumber(serial.serialNumber);
        setReplacementSerialId(serial.id);
        validation.clearFieldError('replacementSerialNumber');
    };

    const handleManualSerialChange = (val: string) => {
        setReplacementSerialNumber(val);
        const matched = availableSerials.find(
            (s) => s.serialNumber.toLowerCase() === val.trim().toLowerCase()
        );
        setReplacementSerialId(matched?.id);
        validation.clearFieldError('replacementSerialNumber');
    };

    const handleSubmit = async () => {
        if (!activeRequest) return;
        if (!validation.validateAll({ techId, replacementSerialNumber, inspectionNotes })) return;

        setIsSubmitting(true);
        try {
            const tech = technicians.find((t) => String(t.id) === techId);

            // Trường hợp 1: Thủ kho đã gán Serial -> KTV/Admin xác nhận hoàn tất đổi 1:1
            if (exchangeState.isReadyToComplete) {
                const updated = await adminWarrantyService.updateTechnicalHandling({
                    requestId: activeRequest.id,
                    technicianId: tech ? tech.id : Number(techId),
                    technicianName: tech?.name,
                    faultType,
                    resolutionType: 'EXCHANGE_1_1',
                    inspectionNotes: inspectionNotes.trim(),
                    solution: solution.trim() || undefined,
                    status: 'COMPLETED',
                });
                addToast({
                    type: 'success',
                    title: 'Hoàn tất đổi mới 1:1',
                    message: `Đã thu hồi serial ${activeRequest.serialNumber} và bàn giao serial ${exchangeState.assignedSerial} cho phiếu ${activeRequest.requestCode}.`,
                });
                onSuccess(updated);
                onClose();
                return;
            }

            // Trường hợp 2: Admin có quyền kho chọn đổi trực tiếp 1 bước tại quầy
            if (isDirectMode) {
                const updated = await adminWarrantyService.exchangeWarrantyRequest(activeRequest.id, {
                    technicianId: tech ? tech.id : Number(techId),
                    faultType,
                    replacementSerialNumber: replacementSerialNumber.trim(),
                    replacementSerialId,
                    inspectionNotes: inspectionNotes.trim(),
                    solution: solution.trim() || undefined,
                });
                addToast({
                    type: 'success',
                    title: 'Đổi mới 1:1 thành công',
                    message: `Đã thu hồi serial ${activeRequest.serialNumber} và xuất đổi serial ${replacementSerialNumber.trim()} cho phiếu ${activeRequest.requestCode}.`,
                });
                onSuccess(updated);
                onClose();
                return;
            }

            // Trường hợp 3: Gửi yêu cầu xuất máy đổi 1:1 sang Thủ kho (hoặc cập nhật ghi chú khi đang chờ kho)
            const updated = await adminWarrantyService.updateTechnicalHandling({
                requestId: activeRequest.id,
                technicianId: tech ? tech.id : Number(techId),
                technicianName: tech?.name,
                faultType,
                resolutionType: 'EXCHANGE_1_1',
                autoCreateExchangePart: !exchangeState.isWaitingWarehouse,
                inspectionNotes: inspectionNotes.trim(),
                solution: solution.trim() || undefined,
                status: 'IN_PROGRESS',
            });
            addToast({
                type: 'success',
                title: exchangeState.isWaitingWarehouse
                    ? 'Đã cập nhật hồ sơ đổi 1:1'
                    : 'Đã gửi yêu cầu xuất máy đổi 1:1 sang kho',
                message: exchangeState.isWaitingWarehouse
                    ? `Hồ sơ đổi 1:1 của phiếu ${activeRequest.requestCode} đã được cập nhật. Đang chờ Thủ kho gán Serial.`
                    : `Đã tạo yêu cầu xuất máy đổi 1:1 cho phiếu ${activeRequest.requestCode}. Thủ kho sẽ gán Serial tại Kho linh kiện bảo hành.`,
            });
            onSuccess(updated);
            onClose();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Đổi mới 1:1 thất bại',
                message: error?.message || 'Không thể thực hiện đổi mới 1:1 cho phiếu bảo hành này.',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const submitLabel = exchangeState.isReadyToComplete
        ? 'Xác nhận hoàn tất đổi 1:1'
        : isDirectMode
          ? 'Xác nhận đổi mới 1:1'
          : exchangeState.isWaitingWarehouse
            ? 'Cập nhật ghi chú'
            : 'Gửi yêu cầu kho xuất máy đổi 1:1';

    const displayNewSerial = exchangeState.assignedSerial || (isDirectMode ? replacementSerialNumber.trim() : '');

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={`Đổi mới 1:1 sản phẩm bảo hành: ${activeRequest?.requestCode || ''}`}
            size="lg"
            footer={
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <AdminButton
                        type="button"
                        variant="cancel"
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        Hủy
                    </AdminButton>
                    <div className="flex flex-wrap items-center gap-2">
                        {exchangeState.isWaitingWarehouse && (
                            <AdminButton
                                type="button"
                                variant="secondary"
                                icon={<ExternalLink className="w-4 h-4" />}
                                disabled={isSubmitting}
                                onClick={() => {
                                    onClose();
                                    navigate('/admin/warranty/spare-parts');
                                }}
                            >
                                Mở Kho linh kiện
                            </AdminButton>
                        )}
                        <AdminButton
                            type="button"
                            variant="primary"
                            icon={
                                exchangeState.isReadyToComplete || isDirectMode ? (
                                    <CheckCircle2 className="w-4 h-4" />
                                ) : (
                                    <Send className="w-4 h-4" />
                                )
                            }
                            isLoading={isSubmitting}
                            disabled={isSubmitting || loadingDetail}
                            onClick={handleSubmit}
                        >
                            {submitLabel}
                        </AdminButton>
                    </div>
                </div>
            }
        >
            {activeRequest && (
                <div ref={formRef} className="space-y-4">
                    {/* Visual Exchange Pair Banner */}
                    <div className="grid grid-cols-1 md:grid-cols-11 gap-2 items-center p-3.5 rounded-md border border-amber-200 bg-amber-50/50 text-xs">
                        <div className="md:col-span-5 p-2.5 rounded bg-white border border-slate-200">
                            <div className="text-[11px] text-slate-500 uppercase tracking-wider font-medium">
                                Serial lỗi thu hồi
                            </div>
                            <div className="font-mono font-semibold text-rose-700 text-sm mt-0.5 tabular-nums truncate">
                                {activeRequest.serialNumber}
                            </div>
                            <div className="text-slate-600 mt-0.5 truncate" title={activeRequest.productName}>
                                {activeRequest.productName}
                            </div>
                        </div>

                        <div className="md:col-span-1 flex items-center justify-center">
                            <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                                <ArrowLeftRight className="w-4 h-4" />
                            </div>
                        </div>

                        <div className="md:col-span-5 p-2.5 rounded bg-white border border-emerald-200">
                            <div className="text-[11px] text-slate-500 uppercase tracking-wider font-medium">
                                Serial mới xuất đổi
                            </div>
                            <div className="font-mono font-semibold text-emerald-700 text-sm mt-0.5 tabular-nums truncate">
                                {displayNewSerial ||
                                    (exchangeState.isWaitingWarehouse
                                        ? 'Đang chờ Thủ kho gán Serial'
                                        : isDirectMode
                                          ? 'Chưa chọn serial mới'
                                          : 'Thủ kho sẽ gán Serial IN_STOCK')}
                            </div>
                            <div className="text-slate-500 mt-0.5 truncate">
                                Bảo hành kế thừa thời hạn còn lại của đơn gốc
                            </div>
                        </div>
                    </div>

                    {/* Workflow Status Banner */}
                    {exchangeState.isReadyToComplete ? (
                        <div className="flex items-start gap-2.5 p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <div>
                                Thủ kho đã xuất và gán Serial đổi mới{' '}
                                <strong className="font-mono">{exchangeState.assignedSerial}</strong> cho phiếu này.
                                Vui lòng kiểm tra lại biên bản và bấm <strong>Xác nhận hoàn tất đổi 1:1</strong> để bàn giao máy cho khách.
                            </div>
                        </div>
                    ) : exchangeState.isWaitingWarehouse ? (
                        <div className="flex items-start gap-2.5 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                                Phiếu đã gửi yêu cầu xuất máy đổi 1:1 sang kho và đang <strong>chờ Thủ kho gán Serial</strong> tại mục{' '}
                                <strong>Kho linh kiện bảo hành</strong>. Sau khi Thủ kho gán Serial, bạn mở lại modal này để xác nhận hoàn tất.
                            </div>
                        </div>
                    ) : canViewWarehouseSerials ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md bg-slate-50 border border-slate-200 text-xs">
                            <span className="font-medium text-slate-700">Phương thức xuất Serial đổi mới:</span>
                            <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                                <button
                                    type="button"
                                    onClick={() => setExchangeMode('DIRECT')}
                                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                                        exchangeMode === 'DIRECT'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    Đổi trực tiếp (1 bước)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setExchangeMode('WAREHOUSE');
                                        validation.clearFieldError('replacementSerialNumber');
                                    }}
                                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                                        exchangeMode === 'WAREHOUSE'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    Yêu cầu Thủ kho xuất máy
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-start gap-2.5 p-3 rounded-md bg-blue-50/80 border border-blue-200 text-xs text-blue-900">
                            <PackageCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                            <div className="space-y-0.5">
                                <div className="font-semibold">Quy trình đổi mới 1:1 phối hợp Kỹ thuật ↔ Thủ kho</div>
                                <div>
                                    1. KTV gửi yêu cầu xuất máy đổi 1:1 → 2. Thủ kho gán Serial <code className="font-mono">IN_STOCK</code> tại <strong>Kho linh kiện bảo hành</strong> → 3. KTV quay lại xác nhận hoàn tất đổi mới.
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <AdminSelect
                            label="Kỹ thuật viên xác nhận"
                            placeholder="Chọn kỹ thuật viên..."
                            required
                            value={techId}
                            error={validation.errors.techId}
                            onBlur={() =>
                                validation.handleBlur('techId', {
                                    techId,
                                    replacementSerialNumber,
                                    inspectionNotes,
                                })
                            }
                            onChange={(e) => {
                                validation.clearFieldError('techId');
                                setTechId(e.target.value);
                            }}
                            options={technicians.map((t) => ({ label: t.name, value: String(t.id) }))}
                        />

                        <div>
                            <AdminLabel required>Phân loại lỗi</AdminLabel>
                            <AdminSelect
                                value={faultType}
                                onChange={(e) => setFaultType(e.target.value as WarrantyFaultType)}
                                options={[
                                    { label: 'Lỗi nhà sản xuất (Đủ điều kiện đổi 1:1)', value: 'MANUFACTURER' },
                                    { label: 'Lỗi khác', value: 'OTHER' },
                                ]}
                            />
                        </div>
                    </div>

                    {/* Replacement Serial Picker (only in Direct mode for users with SERIALS_VIEW) */}
                    {isDirectMode && (
                        <div className="space-y-2.5 border border-slate-200 rounded-md p-3.5 bg-slate-50/40">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                    <Barcode className="w-4 h-4 text-blue-600" />
                                    <span>Chọn hoặc quét Serial sản phẩm mới trong kho (IN_STOCK)</span>
                                </div>
                                <span className="text-xs text-slate-500 tabular-nums">
                                    {loadingSerials
                                        ? 'Đang tải tồn kho...'
                                        : `${availableSerials.length} serial sẵn sàng`}
                                </span>
                            </div>

                            <AdminInput
                                label="Số Serial xuất đổi mới"
                                required
                                placeholder="Quét mã vạch hoặc nhập trực tiếp số Serial mới..."
                                value={replacementSerialNumber}
                                error={validation.errors.replacementSerialNumber}
                                onBlur={() =>
                                    validation.handleBlur('replacementSerialNumber', {
                                        techId,
                                        replacementSerialNumber,
                                        inspectionNotes,
                                    })
                                }
                                onChange={(e) => handleManualSerialChange(e.target.value)}
                                className="font-mono tabular-nums"
                            />

                            {activeRequest.productId && (
                                <div className="space-y-2">
                                    <div className="relative">
                                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="text"
                                            value={serialFilter}
                                            onChange={(e) => setSerialFilter(e.target.value)}
                                            placeholder="Lọc nhanh trong danh sách serial tồn kho..."
                                            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                                        />
                                    </div>

                                    <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-md bg-white divide-y divide-slate-100">
                                        {loadingSerials ? (
                                            <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                                                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                                <span>Đang tải danh sách serial IN_STOCK...</span>
                                            </div>
                                        ) : filteredSerials.length === 0 ? (
                                            <div className="py-4 px-3 text-center text-xs text-slate-400">
                                                {availableSerials.length === 0
                                                    ? 'Không tìm thấy serial IN_STOCK nào cho sản phẩm này. Bạn vẫn có thể nhập/quét trực tiếp ở ô phía trên.'
                                                    : 'Không có serial nào khớp từ khóa lọc.'}
                                            </div>
                                        ) : (
                                            filteredSerials.map((s) => {
                                                const isSelected =
                                                    s.serialNumber.toLowerCase() ===
                                                    replacementSerialNumber.trim().toLowerCase();
                                                return (
                                                    <button
                                                        key={s.id}
                                                        type="button"
                                                        onClick={() => handlePickSerial(s)}
                                                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-emerald-50 text-emerald-800 font-semibold'
                                                                : 'hover:bg-slate-50 text-slate-700'
                                                        }`}
                                                    >
                                                        <span className="font-mono tabular-nums flex items-center gap-2">
                                                            <PackageCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                            <span>{s.serialNumber}</span>
                                                        </span>
                                                        <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                                            <span>IN_STOCK</span>
                                                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <AdminTextarea
                            label="Biên bản giám định lỗi"
                            required
                            rows={3}
                            placeholder="Mô tả lỗi phần cứng xác nhận đủ điều kiện đổi mới 1:1..."
                            value={inspectionNotes}
                            error={validation.errors.inspectionNotes}
                            onBlur={() =>
                                validation.handleBlur('inspectionNotes', {
                                    techId,
                                    replacementSerialNumber,
                                    inspectionNotes,
                                })
                            }
                            onChange={(e) => {
                                validation.clearFieldError('inspectionNotes');
                                setInspectionNotes(e.target.value);
                            }}
                        />

                        <AdminTextarea
                            label="Ghi chú bàn giao đổi mới"
                            rows={3}
                            placeholder="Ghi chú tình trạng thiết bị đổi mới, phụ kiện bàn giao..."
                            value={solution}
                            onChange={(e) => setSolution(e.target.value)}
                        />
                    </div>
                </div>
            )}
        </AdminModal>
    );
};

// ============================================================================
// 4. GIAI ĐOẠN 3C: TỪ CHỐI BẢO HÀNH (PENDING / IN_PROGRESS -> REJECTED)
// ============================================================================
export const RejectWarrantyModal: React.FC<BaseStageModalProps> = ({
    isOpen,
    request,
    technicians,
    onClose,
    onSuccess,
}) => {
    const { addToast } = useToast();
    const [techId, setTechId] = useState<string>('');
    const [faultType, setFaultType] = useState<WarrantyFaultType>('USER_DAMAGE');
    const [rejectNotes, setRejectNotes] = useState<string>('');
    const [rejectSolution, setRejectSolution] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const formRef = useRef<HTMLDivElement>(null);
    const validation = useFormValidation<{
        techId: string;
        rejectNotes: string;
    }>({
        containerRef: formRef,
        rules: {
            techId: (val) => (!val ? 'Vui lòng chọn kỹ thuật viên giám định' : undefined),
            rejectNotes: (val) => (isBlank(val) ? 'Vui lòng nhập lý do từ chối bảo hành' : undefined),
        },
    });

    useEffect(() => {
        if (isOpen && request) {
            setTechId(request.technicianId ? String(request.technicianId) : '');
            setFaultType(
                request.faultType && request.faultType !== 'MANUFACTURER'
                    ? request.faultType
                    : 'USER_DAMAGE'
            );
            setRejectNotes(request.inspectionNotes || '');
            setRejectSolution(
                request.solution ||
                    'Từ chối bảo hành miễn phí theo quy định. Đề xuất báo giá sửa chữa dịch vụ hoặc hoàn trả thiết bị cho khách.'
            );
            validation.resetErrors();
        }
    }, [isOpen, request]);

    const handleSubmit = async () => {
        if (!request) return;
        if (!validation.validateAll({ techId, rejectNotes })) return;

        setIsSubmitting(true);
        try {
            const tech = technicians.find((t) => String(t.id) === techId);
            const updated = await adminWarrantyService.updateTechnicalHandling({
                requestId: request.id,
                technicianId: tech ? tech.id : Number(techId),
                technicianName: tech?.name,
                faultType,
                inspectionNotes: rejectNotes.trim(),
                solution: rejectSolution.trim() || undefined,
                status: 'REJECTED',
            });
            addToast({
                type: 'warning',
                title: 'Đã từ chối bảo hành',
                message: `Phiếu ${request.requestCode} đã chuyển sang trạng thái Từ chối bảo hành.`,
            });
            onSuccess(updated);
            onClose();
        } catch (error: any) {
            addToast({
                type: 'error',
                title: 'Thao tác thất bại',
                message: error?.message || 'Không thể cập nhật trạng thái từ chối bảo hành.',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={`Từ chối bảo hành: ${request?.requestCode || ''}`}
            size="md"
            footer={
                <AdminModalFooter
                    onCancel={onClose}
                    cancelText="Hủy"
                    onSubmit={handleSubmit}
                    isSubmitting={isSubmitting}
                    submitText="Xác nhận từ chối"
                />
            }
        >
            {request && (
                <div ref={formRef} className="space-y-4">
                    <RequestSummaryHeader request={request} />

                    <div className="flex items-start gap-2.5 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-900">
                        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                            Hành động này sẽ đóng phiếu bảo hành với trạng thái <strong>Từ chối bảo hành (REJECTED)</strong>. Vui lòng ghi rõ nguyên nhân vi phạm điều kiện bảo hành để làm căn cứ trao đổi với khách hàng.
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <AdminSelect
                            label="Kỹ thuật viên giám định"
                            placeholder="Chọn kỹ thuật viên..."
                            required
                            value={techId}
                            error={validation.errors.techId}
                            onBlur={() => validation.handleBlur('techId', { techId, rejectNotes })}
                            onChange={(e) => {
                                validation.clearFieldError('techId');
                                setTechId(e.target.value);
                            }}
                            options={technicians.map((t) => ({ label: t.name, value: String(t.id) }))}
                        />

                        <div>
                            <AdminLabel required>Nguyên nhân từ chối</AdminLabel>
                            <AdminSelect
                                value={faultType}
                                onChange={(e) => setFaultType(e.target.value as WarrantyFaultType)}
                                options={[
                                    { label: 'Lỗi người dùng / Rơi vỡ / Vào nước / Cháy nổ', value: 'USER_DAMAGE' },
                                    { label: 'Lỗi phần mềm / Không thuộc phạm vi BH', value: 'SOFTWARE' },
                                    { label: 'Rách tem / Hết hạn / Khác', value: 'OTHER' },
                                ]}
                            />
                        </div>
                    </div>

                    <AdminTextarea
                        label="Lý do từ chối & Biên bản giám định"
                        required
                        rows={3}
                        placeholder="Ví dụ: Thiết bị có dấu hiệu vào nước gây oxi hóa mạch nguồn, rách tem niêm phong bảo hành..."
                        value={rejectNotes}
                        error={validation.errors.rejectNotes}
                        onBlur={() => validation.handleBlur('rejectNotes', { techId, rejectNotes })}
                        onChange={(e) => {
                            validation.clearFieldError('rejectNotes');
                            setRejectNotes(e.target.value);
                        }}
                    />

                    <AdminTextarea
                        label="Hướng xử lý đề xuất cho khách hàng"
                        rows={2}
                        placeholder="Ví dụ: Đề xuất sửa chữa tính phí hoặc hoàn trả thiết bị nguyên trạng..."
                        value={rejectSolution}
                        onChange={(e) => setRejectSolution(e.target.value)}
                    />
                </div>
            )}
        </AdminModal>
    );
};
