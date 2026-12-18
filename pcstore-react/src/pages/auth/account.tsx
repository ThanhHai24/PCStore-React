import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { FormField, getFieldBorderClass } from '../../components/common/FormField';
import { useFormValidation } from '../../hooks/useFormValidation';
import { isBlank } from '../../utils/validation';
import { formatVND as formatCurrencyVND } from '../../utils/format';
import { formatDateTime } from '../../utils/date';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
    User as UserIcon,
    Lock,
    Eye,
    EyeOff,
    LogOut,
    Shield,
    UserCheck,
    KeyRound,
    CheckCircle2,
    AlertCircle,
    Loader2,
    Building,
    Camera,
    Package,
    Truck,
    Calendar,
    RefreshCw,
    X,
    AlertTriangle,
    Star,
    ExternalLink,
    Heart,
    Trash2,
    ShoppingCart,
    Mail,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import {
    ROLE_LABELS,
    normalizeRole,
    isAdminPortalRole,
    getDefaultRouteForRole,
} from '../../config/rbac';
import { uploadImage, validateImageFile } from '../../services/imgbbService';
import { DragAndDropUpload } from '../../components/admin/common/dragAndDropUpload';
import { ConfirmModal, useConfirmModal } from '../../components/admin/common/confirmModal';
import { orderService } from '../../services/orderService';
import { authService } from '../../services/authService';
import { reviewCommentService } from '../../services/reviewCommentService';
import { getProductPath } from '../../services/productService';
import type { OrderResponse, OrderStatus } from '../../types/order';
import type { ReviewItem } from '../../types/review';

interface UserStatusMeta {
    label: string;
    dotClass: string;
    badgeClass: string;
    textClass: string;
}

const USER_STATUS_CONFIG: Record<string, UserStatusMeta> = {
    ACTIVE: {
        label: 'Đang hoạt động',
        dotClass: 'bg-emerald-500',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        textClass: 'text-emerald-700',
    },
    INACTIVE: {
        label: 'Ngưng hoạt động',
        dotClass: 'bg-amber-500',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        textClass: 'text-amber-700',
    },
    BANNED: {
        label: 'Đã bị khóa',
        dotClass: 'bg-red-500',
        badgeClass: 'bg-red-50 text-red-700 border-red-200',
        textClass: 'text-red-700',
    },
};

const getUserStatusMeta = (rawStatus?: string | null): UserStatusMeta => {
    const key = String(rawStatus || 'ACTIVE').trim().toUpperCase();
    return (
        USER_STATUS_CONFIG[key] || {
            label: 'Đang hoạt động',
            dotClass: 'bg-slate-400',
            badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
            textClass: 'text-slate-700',
        }
    );
};

const getRoleLabel = (rawRole?: string | null): string => {
    const normalized = normalizeRole(rawRole);
    if (normalized) return ROLE_LABELS[normalized];
    return 'Khách hàng';
};

const getPaymentStatusMeta = (
    status?: string | null
): { label: string; badgeClass: string } | null => {
    const key = String(status || '').trim().toUpperCase();
    switch (key) {
        case 'SUCCESS':
        case 'PAID':
            return {
                label: 'Đã thanh toán',
                badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            };
        case 'PENDING':
            return {
                label: 'Chờ thanh toán',
                badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
            };
        case 'FAILED':
            return {
                label: 'Thanh toán thất bại',
                badgeClass: 'bg-red-50 text-red-700 border-red-200',
            };
        case 'REFUNDED':
            return {
                label: 'Đã hoàn tiền',
                badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
            };
        default:
            return null;
    }
};

const getOrderTypeLabel = (type?: string | null): string => {
    const key = String(type || '').trim().toUpperCase();
    if (key === 'IN_STORE') return 'Mua tại cửa hàng';
    if (key === 'ONLINE') return 'Mua trực tuyến';
    return 'Chưa xác định';
};

export const Account: React.FC = () => {
    const { user, logout, updateProfile, changePassword, loading } = useAuth();
    const { wishlist, removeFromWishlist, clearWishlist } = useWishlist();
    const { addToCart } = useCart();
    const { confirm, confirmModalProps } = useConfirmModal();
    const navigate = useNavigate();
    const location = useLocation();

    // Redirect to /login if not logged in
    useEffect(() => {
        if (!loading && !user) {
            navigate('/login', { replace: true });
        }
    }, [user, loading, navigate]);

    // Profile View tabs: 'info' | 'orders' | 'wishlist' | 'edit' | 'password'
    const [activeTab, setActiveTab] = useState<'info' | 'orders' | 'wishlist' | 'edit' | 'password'>('info');

    const accountTabTitleMap: Record<typeof activeTab, string> = {
        info: 'Tài khoản',
        orders: 'Đơn hàng của tôi',
        wishlist: 'Sản phẩm yêu thích',
        edit: 'Cập nhật tài khoản',
        password: 'Đổi mật khẩu',
    };
    useDocumentTitle(accountTabTitleMap[activeTab]);

    const isStaffAccount = isAdminPortalRole(user?.role);

    // Auto-switch tab based on query param (?tab=orders | ?tab=wishlist)
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const tab = params.get('tab');
        if (tab === 'edit' || tab === 'password' || tab === 'info') {
            setActiveTab(tab);
        } else if (!isStaffAccount && (tab === 'orders' || tab === 'wishlist')) {
            setActiveTab(tab);
        } else if (isStaffAccount && (activeTab === 'orders' || activeTab === 'wishlist')) {
            setActiveTab('info');
        }
    }, [location.search, isStaffAccount, activeTab]);

    // Edit Profile state
    const [fullName, setFullName] = useState(user?.fullName || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [avatar, setAvatar] = useState(user?.avatar || '');
    const [previewUrl, setPreviewUrl] = useState(user?.avatar || '');
    const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

    // Avatar upload states
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
    const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [, setUploadSuccessMsg] = useState<string | null>(null);

    // Real account verification status from GET /api/auth/me
    const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
    const [showEmailVerifyForm, setShowEmailVerifyForm] = useState(false);
    const [emailVerifyOtp, setEmailVerifyOtp] = useState('');
    const [isSendingVerifyOtp, setIsSendingVerifyOtp] = useState(false);
    const [isConfirmingVerifyOtp, setIsConfirmingVerifyOtp] = useState(false);
    const [emailVerifyMsg, setEmailVerifyMsg] = useState<{
        type: 'success' | 'error';
        text: string;
    } | null>(null);

    useEffect(() => {
        if (!user) return;
        let active = true;
        authService
            .getMe()
            .then((me) => {
                if (active && typeof me?.emailVerified === 'boolean') {
                    setEmailVerified(me.emailVerified);
                }
            })
            .catch(() => {
                // Keep null if /me unavailable
            });
        return () => {
            active = false;
        };
    }, [user?.id]);

    const handleSendEmailVerificationOtp = async () => {
        setEmailVerifyMsg(null);
        setIsSendingVerifyOtp(true);
        try {
            await authService.requestEmailVerification();
            setShowEmailVerifyForm(true);
            setEmailVerifyMsg({
                type: 'success',
                text: 'Đã gửi mã OTP 6 chữ số tới email đã đăng ký của bạn. Vui lòng kiểm tra hộp thư.',
            });
        } catch (err: any) {
            setEmailVerifyMsg({
                type: 'error',
                text: err?.message || 'Không thể gửi mã OTP xác thực email.',
            });
        } finally {
            setIsSendingVerifyOtp(false);
        }
    };

    const handleConfirmEmailVerification = async (e: React.FormEvent) => {
        e.preventDefault();
        setEmailVerifyMsg(null);
        if (!/^\d{6}$/.test(emailVerifyOtp.trim())) {
            setEmailVerifyMsg({ type: 'error', text: 'Vui lòng nhập đúng mã OTP gồm 6 chữ số.' });
            return;
        }
        setIsConfirmingVerifyOtp(true);
        try {
            await authService.confirmEmailVerification(emailVerifyOtp.trim());
            setEmailVerified(true);
            setShowEmailVerifyForm(false);
            setEmailVerifyOtp('');
            setEmailVerifyMsg({
                type: 'success',
                text: 'Xác thực địa chỉ email thành công!',
            });
        } catch (err: any) {
            setEmailVerifyMsg({
                type: 'error',
                text: err?.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.',
            });
        } finally {
            setIsConfirmingVerifyOtp(false);
        }
    };

    // Orders state
    const [myOrders, setMyOrders] = useState<OrderResponse[]>([]);
    const [isLoadingOrders, setIsLoadingOrders] = useState<boolean>(false);
    const [ordersPage, setOrdersPage] = useState<number>(0);
    const [ordersPageSize, setOrdersPageSize] = useState<number>(5);
    const [ordersTotalElements, setOrdersTotalElements] = useState<number>(0);
    const [ordersTotalPages, setOrdersTotalPages] = useState<number>(0);
    const ordersSectionRef = useRef<HTMLDivElement>(null);
    const [selectedOrderDetail, setSelectedOrderDetail] = useState<OrderResponse | null>(null);
    const [cancelModalOrder, setCancelModalOrder] = useState<OrderResponse | null>(null);
    const [isCancellingOrder, setIsCancellingOrder] = useState<boolean>(false);
    const [orderActionMsg, setOrderActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    // Quick Product Review Modal state (for COMPLETED orders)
    const [reviewTargetProduct, setReviewTargetProduct] = useState<{
        productId: number;
        productName: string;
        orderCode: string;
    } | null>(null);
    const [existingOrderReview, setExistingOrderReview] = useState<ReviewItem | null>(null);
    const [loadingExistingReview, setLoadingExistingReview] = useState<boolean>(false);
    const [quickRating, setQuickRating] = useState<number>(5);
    const [quickComment, setQuickComment] = useState<string>('');
    const [quickReviewImages, setQuickReviewImages] = useState<string[]>([]);
    const [quickNewFiles, setQuickNewFiles] = useState<{ file: File; preview: string }[]>([]);
    const [submittingQuickReview, setSubmittingQuickReview] = useState<boolean>(false);
    const [quickReviewError, setQuickReviewError] = useState<string | null>(null);
    const quickReviewFileRef = useRef<HTMLInputElement>(null);

    const handleOpenQuickReview = async (productId: number, productName: string, orderCode: string) => {
        setReviewTargetProduct({ productId, productName, orderCode });
        setQuickRating(5);
        setQuickComment('');
        setQuickReviewImages([]);
        setQuickNewFiles([]);
        setQuickReviewError(null);
        setExistingOrderReview(null);
        setLoadingExistingReview(true);

        try {
            const { reviews } = await reviewCommentService.getProductReviews(productId, 0, 50);
            const mine = user ? reviews.find((r) => String(r.userId) === String(user.id)) : null;
            if (mine) {
                setExistingOrderReview(mine);
                setQuickRating(mine.rating);
                setQuickComment(mine.comment);
                setQuickReviewImages(mine.images || []);
            }
        } catch {
            // ignore
        } finally {
            setLoadingExistingReview(false);
        }
    };

    const handleSubmitQuickReview = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reviewTargetProduct || !user) return;
        if (!quickComment.trim()) {
            setQuickReviewError('Vui lòng nhập nhận xét của bạn về sản phẩm.');
            return;
        }

        setSubmittingQuickReview(true);
        setQuickReviewError(null);
        try {
            const uploadedUrls: string[] = [];
            for (const f of quickNewFiles) {
                const url = await uploadImage(f.file);
                uploadedUrls.push(url);
            }
            const finalImages = [...quickReviewImages, ...uploadedUrls];

            if (existingOrderReview) {
                await reviewCommentService.updateReview(
                    reviewTargetProduct.productId,
                    existingOrderReview.id,
                    {
                        rating: quickRating,
                        comment: quickComment.trim(),
                        images: finalImages,
                        author: {
                            id: user.id,
                            fullName: user.fullName,
                            avatar: user.avatar,
                            role: user.role,
                        },
                    }
                );
                setOrderActionMsg({
                    type: 'success',
                    text: `Đã cập nhật đánh giá cho sản phẩm "${reviewTargetProduct.productName}"!`,
                });
            } else {
                await reviewCommentService.createReview(reviewTargetProduct.productId, {
                    rating: quickRating,
                    comment: quickComment.trim(),
                    images: finalImages,
                    author: {
                        id: user.id,
                        fullName: user.fullName,
                        avatar: user.avatar,
                        role: user.role,
                    },
                });
                setOrderActionMsg({
                    type: 'success',
                    text: `Cảm ơn bạn đã đánh giá sản phẩm "${reviewTargetProduct.productName}"!`,
                });
            }

            quickNewFiles.forEach((f) => URL.revokeObjectURL(f.preview));
            setQuickNewFiles([]);
            setReviewTargetProduct(null);
        } catch (err: any) {
            setQuickReviewError(err.message || 'Không thể lưu đánh giá sản phẩm.');
        } finally {
            setSubmittingQuickReview(false);
        }
    };

    // Update edit state whenever user changes
    useEffect(() => {
        if (user) {
            setFullName(user.fullName || '');
            setPhone(user.phone || '');
            setAvatar(user.avatar || '');
            setPreviewUrl(user.avatar || '');
            setSelectedAvatarFile(null);
        }
    }, [user]);

    // Cleanup blob preview url on unmount
    useEffect(() => {
        return () => {
            if (previewUrl && previewUrl.startsWith('blob:')) {
                URL.revokeObjectURL(previewUrl);
            }
        };
    }, [previewUrl]);

    // Load customer orders when 'orders' tab is active
    const fetchCustomerOrders = async (
        targetPage: number = ordersPage,
        targetSize: number = ordersPageSize
    ) => {
        setIsLoadingOrders(true);
        setOrderActionMsg(null);
        try {
            const data = await orderService.getMyOrders({
                page: targetPage,
                size: targetSize,
                sort: ['createdDate,desc'],
            });
            const content = data.content || [];
            const totalElements = data.totalElements ?? content.length;
            const totalPages =
                data.totalPages ?? (totalElements > 0 ? Math.ceil(totalElements / targetSize) : 0);
            setMyOrders(content);
            setOrdersTotalElements(totalElements);
            setOrdersTotalPages(totalPages);
        } catch (err: any) {
            console.error('Lỗi khi tải danh sách đơn hàng:', err);
            setOrderActionMsg({
                type: 'error',
                text: err.message || 'Không thể tải danh sách đơn hàng. Vui lòng thử lại sau!',
            });
        } finally {
            setIsLoadingOrders(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'orders' && user) {
            fetchCustomerOrders(ordersPage, ordersPageSize);
        }
    }, [activeTab, user, ordersPage, ordersPageSize]);

    const handleOrdersPageChange = (nextPage: number) => {
        if (nextPage < 0 || nextPage >= ordersTotalPages || nextPage === ordersPage) return;
        setOrdersPage(nextPage);
        ordersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const getOrderPageNumbers = (): Array<number | 'ellipsis'> => {
        if (ordersTotalPages <= 7) {
            return Array.from({ length: ordersTotalPages }, (_, i) => i);
        }
        const pages: Array<number | 'ellipsis'> = [0];
        const start = Math.max(1, ordersPage - 1);
        const end = Math.min(ordersTotalPages - 2, ordersPage + 1);
        if (start > 1) pages.push('ellipsis');
        for (let i = start; i <= end; i++) {
            pages.push(i);
        }
        if (end < ordersTotalPages - 2) pages.push('ellipsis');
        pages.push(ordersTotalPages - 1);
        return pages;
    };

    const handleFileSelect = (file: File) => {
        const validation = validateImageFile(file, 32);
        if (!validation.valid) {
            setUploadError(validation.error || 'Tệp hình ảnh không hợp lệ');
            return;
        }

        if (previewUrl && previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(previewUrl);
        }

        const localPreview = URL.createObjectURL(file);
        setPreviewUrl(localPreview);
        setSelectedAvatarFile(file);
        setUploadError(null);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            handleFileSelect(file);
        }
    };

    const handleRemoveAvatar = () => {
        if (previewUrl && previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(previewUrl);
        }
        setSelectedAvatarFile(null);
        setAvatar('');
        setPreviewUrl('');
        setUploadError(null);
        setUploadSuccessMsg(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    // Change Password state
    const [passwordEmail, setPasswordEmail] = useState(user?.email || '');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [passwordOtp, setPasswordOtp] = useState('');
    const [isSendingPassOtp, setIsSendingPassOtp] = useState(false);
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [passMsg, setPassMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [isChangingPass, setIsChangingPass] = useState(false);

    useEffect(() => {
        if (user?.email) {
            setPasswordEmail((prev) => prev || user.email || '');
        }
    }, [user?.email]);

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setProfileMsg(null);
        setUploadError(null);

        if (!fullName.trim()) {
            setProfileMsg({ type: 'error', text: 'Họ và tên không được để trống' });
            return;
        }

        setIsUpdatingProfile(true);
        let finalAvatar = avatar;

        try {
            if (selectedAvatarFile) {
                setIsUploadingAvatar(true);
                try {
                    const uploadedUrl = await uploadImage(selectedAvatarFile);
                    finalAvatar = uploadedUrl;
                    setAvatar(uploadedUrl);

                    if (previewUrl && previewUrl.startsWith('blob:')) {
                        URL.revokeObjectURL(previewUrl);
                    }
                    setPreviewUrl(uploadedUrl);
                    setSelectedAvatarFile(null);
                    setUploadSuccessMsg('Đã tải ảnh lên ImgBB thành công!');
                } catch (imgErr: any) {
                    const errDetail = imgErr.message || 'Tải ảnh lên ImgBB thất bại';
                    setUploadError(errDetail);
                    setProfileMsg({
                        type: 'error',
                        text: `Không thể tải ảnh đại diện lên ImgBB: ${errDetail}`,
                    });
                    setIsUploadingAvatar(false);
                    setIsUpdatingProfile(false);
                    return;
                } finally {
                    setIsUploadingAvatar(false);
                }
            }

            await updateProfile({
                fullName: fullName.trim(),
                phone: phone.trim() || undefined,
                avatar: finalAvatar.trim() || undefined,
            });
            setProfileMsg({ type: 'success', text: 'Cập nhật thông tin thành công!' });
        } catch (err: any) {
            setProfileMsg({ type: 'error', text: err.message || 'Cập nhật thông tin thất bại' });
        } finally {
            setIsUpdatingProfile(false);
        }
    };

    const passFormRef = useRef<HTMLFormElement>(null);
    const passValues = { passwordEmail, currentPassword, newPassword, confirmNewPassword, passwordOtp };
    const passValidation = useFormValidation<typeof passValues>({
        containerRef: passFormRef,
        rules: {
            passwordEmail: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập email đăng ký của tài khoản';
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) return 'Định dạng email không hợp lệ';
                return undefined;
            },
            currentPassword: (val) => (isBlank(val) ? 'Vui lòng nhập mật khẩu hiện tại' : undefined),
            newPassword: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập mật khẩu mới';
                if (val.length < 8) return 'Mật khẩu mới phải có ít nhất 8 ký tự';
                return undefined;
            },
            confirmNewPassword: (val, values) => {
                if (isBlank(val)) return 'Vui lòng xác nhận mật khẩu mới';
                if (val !== values.newPassword) return 'Xác nhận mật khẩu mới không khớp';
                return undefined;
            },
            passwordOtp: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập mã OTP 6 chữ số';
                if (!/^\d{6}$/.test(val.trim())) return 'Mã OTP phải gồm đúng 6 chữ số';
                return undefined;
            },
        },
    });

    const handleRequestChangePasswordOtp = async () => {
        setPassMsg(null);
        const emailTarget = passwordEmail.trim();
        if (!emailTarget || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTarget)) {
            passValidation.handleBlur('passwordEmail', passValues);
            setPassMsg({
                type: 'error',
                text: 'Vui lòng nhập đúng địa chỉ email đã đăng ký của tài khoản để nhận mã OTP.',
            });
            return;
        }
        setIsSendingPassOtp(true);
        try {
            await authService.requestChangePasswordOtp(emailTarget);
            setPassMsg({
                type: 'success',
                text: `Đã gửi mã OTP 6 chữ số tới email ${emailTarget}. Vui lòng kiểm tra hộp thư.`,
            });
        } catch (err: any) {
            setPassMsg({ type: 'error', text: err?.message || 'Không thể gửi mã OTP đổi mật khẩu.' });
        } finally {
            setIsSendingPassOtp(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPassMsg(null);
        if (!passValidation.validateAll(passValues)) return;

        setIsChangingPass(true);
        try {
            await changePassword({
                identifier: passwordEmail.trim(),
                currentPassword,
                code: passwordOtp.trim(),
                newPassword,
            });
            setPassMsg({
                type: 'success',
                text: 'Đổi mật khẩu thành công! Vui lòng đăng nhập lại bằng mật khẩu mới.',
            });
            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
            setPasswordOtp('');
        } catch (err: any) {
            setPassMsg({ type: 'error', text: err.message || 'Đổi mật khẩu thất bại' });
        } finally {
            setIsChangingPass(false);
        }
    };

    // Customer cancel pending order
    const handleConfirmCancelOrder = async () => {
        if (!cancelModalOrder) return;
        setIsCancellingOrder(true);
        setOrderActionMsg(null);
        try {
            await orderService.cancelOrder(cancelModalOrder.id);
            setOrderActionMsg({
                type: 'success',
                text: `Đã hủy đơn hàng ${cancelModalOrder.code} thành công!`,
            });
            setCancelModalOrder(null);
            await fetchCustomerOrders();
        } catch (err: any) {
            setOrderActionMsg({
                type: 'error',
                text: err.message || 'Không thể hủy đơn hàng này. Vui lòng liên hệ bộ phận hỗ trợ!',
            });
        } finally {
            setIsCancellingOrder(false);
        }
    };

    const formatVND = (price?: number | null) =>
        formatCurrencyVND(price, { suffix: '₫' });

    const getPaymentMethodShortLabel = (ord: OrderResponse): string => {
        const method = String(ord.paymentMethod || '').trim().toUpperCase();
        if (method === 'ZALOPAY') return 'ZaloPay';
        if (method === 'COD') return 'COD';
        if (method === 'CASH') return 'Tiền mặt';
        if (method === 'BANK_TRANSFER') return 'Chuyển khoản';
        if (method === 'VNPAY') return 'VNPay';
        if (method === 'MOMO') return 'MoMo';
        if (ord.paymentMethodName) return ord.paymentMethodName;
        return 'Chưa rõ';
    };

    const getPaymentMethodFullLabel = (ord: OrderResponse): string => {
        if (ord.paymentMethodName) return ord.paymentMethodName;
        const method = String(ord.paymentMethod || '').trim().toUpperCase();
        if (method === 'ZALOPAY') return 'Ví điện tử ZaloPay';
        if (method === 'COD') return 'Thanh toán khi nhận hàng (COD)';
        if (method === 'CASH') return 'Tiền mặt tại quầy';
        if (method === 'BANK_TRANSFER') return 'Chuyển khoản ngân hàng';
        if (method === 'VNPAY') return 'Cổng thanh toán VNPay';
        if (method === 'MOMO') return 'Ví điện tử MoMo';
        return 'Chưa cập nhật';
    };

    const renderOrderStatusBadge = (status: OrderStatus) => {
        switch (status) {
            case 'PENDING':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        Chờ xác nhận
                    </span>
                );
            case 'CONFIRMED':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                        Đã xác nhận
                    </span>
                );
            case 'REJECTED':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        Đã từ chối
                    </span>
                );
            case 'DELIVERING':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                        Đang giao hàng
                    </span>
                );
            case 'COMPLETED':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Hoàn tất
                    </span>
                );
            case 'CANCELLED':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-200">
                        Đã hủy
                    </span>
                );
            case 'RETURNED':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-800 border border-gray-200">
                        Đã hoàn trả
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700">
                        {status}
                    </span>
                );
        }
    };

    if (loading || !user) {
        return (
            <div className="min-h-[50vh] flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                <p className="text-xs text-gray-500">Đang chuyển hướng đến trang đăng nhập...</p>
            </div>
        );
    }

    const userStatusMeta = getUserStatusMeta(user.status);
    const userRoleLabel = getRoleLabel(user.role);
    const canAccessAdminPortal = isAdminPortalRole(user.role);

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Left Sidebar Profile Overview */}
                <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center text-center space-y-4 h-fit">
                    <div className="relative group">
                        {user.avatar ? (
                            <img
                                src={user.avatar}
                                alt={user.fullName}
                                className="w-24 h-24 rounded-full object-cover border-4 border-blue-50 shadow"
                            />
                        ) : (
                            <div className="w-24 h-24 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-extrabold text-3xl rounded-full flex items-center justify-center shadow">
                                {user.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'}
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('edit');
                                setTimeout(() => fileInputRef.current?.click(), 100);
                            }}
                            className="absolute inset-0 bg-black/40 rounded-full flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer backdrop-blur-[1px]"
                            title="Bấm để đổi ảnh đại diện"
                        >
                            <Camera className="w-6 h-6" />
                            <span className="text-[10px] font-semibold mt-0.5">Đổi ảnh</span>
                        </button>
                        <span
                            className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white ${userStatusMeta.dotClass}`}
                            title={`Trạng thái: ${userStatusMeta.label}`}
                        />
                    </div>

                    <div>
                        <h2 className="text-lg font-bold text-gray-900">{user.fullName}</h2>
                        <p className="text-xs text-gray-500 font-mono mt-0.5">@{user.username}</p>
                        <div className="mt-2 inline-flex items-center space-x-1 px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full text-[11px] font-semibold">
                            <Shield className="w-3.5 h-3.5" />
                            <span>{userRoleLabel}</span>
                        </div>
                    </div>

                    <div className="w-full pt-4 border-t border-gray-100 space-y-2">
                        {/* Tab 1: Info */}
                        <button
                            onClick={() => setActiveTab('info')}
                            className={`w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                activeTab === 'info'
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:bg-gray-50'
                            }`}
                        >
                            <UserCheck className="w-4 h-4" />
                            <span>Thông tin tài khoản</span>
                        </button>

                        {/* Tab 2: Orders (Customer only - STT 55) */}
                        {!isStaffAccount && (
                            <button
                                onClick={() => setActiveTab('orders')}
                                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                    activeTab === 'orders'
                                        ? 'bg-blue-600 text-white shadow-sm'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <div className="flex items-center space-x-2">
                                    <Package className="w-4 h-4" />
                                    <span>Đơn hàng của tôi</span>
                                </div>
                                {myOrders.length > 0 && (
                                    <span
                                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                            activeTab === 'orders'
                                                ? 'bg-white text-blue-600'
                                                : 'bg-blue-100 text-blue-700'
                                        }`}
                                    >
                                        {myOrders.length}
                                    </span>
                                )}
                            </button>
                        )}

                        {/* Tab: Wishlist (Customer only - STT 61) */}
                        {!isStaffAccount && (
                            <button
                                onClick={() => setActiveTab('wishlist')}
                                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                    activeTab === 'wishlist'
                                        ? 'bg-blue-600 text-white shadow-sm'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <div className="flex items-center space-x-2">
                                    <Heart className={`w-4 h-4 ${activeTab === 'wishlist' ? 'fill-white text-white' : 'text-rose-500 fill-rose-500'}`} />
                                    <span>Sản phẩm yêu thích</span>
                                </div>
                                {wishlist.length > 0 && (
                                    <span
                                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                            activeTab === 'wishlist'
                                                ? 'bg-white text-blue-600'
                                                : 'bg-rose-100 text-rose-700'
                                        }`}
                                    >
                                        {wishlist.length}
                                    </span>
                                )}
                            </button>
                        )}

                        {/* Tab 3: Edit */}
                        <button
                            onClick={() => setActiveTab('edit')}
                            className={`w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                activeTab === 'edit'
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:bg-gray-50'
                            }`}
                        >
                            <UserIcon className="w-4 h-4" />
                            <span>Chỉnh sửa thông tin</span>
                        </button>

                        {/* Tab 4: Password */}
                        <button
                            onClick={() => setActiveTab('password')}
                            className={`w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                activeTab === 'password'
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:bg-gray-50'
                            }`}
                        >
                            <KeyRound className="w-4 h-4" />
                            <span>Đổi mật khẩu</span>
                        </button>

                        {canAccessAdminPortal && (
                            <button
                                onClick={() => navigate(getDefaultRouteForRole(user.role))}
                                className="w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                                <Building className="w-4 h-4" />
                                <span>Trang Quản Trị</span>
                            </button>
                        )}

                        <button
                            onClick={() => {
                                logout();
                                navigate('/login');
                            }}
                            className="w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                            <LogOut className="w-4 h-4" />
                            <span>Đăng xuất</span>
                        </button>
                    </div>
                </div>

                {/* Right Main Content Panel */}
                <div className="md:col-span-2 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
                    {/* TAB: INFO */}
                    {activeTab === 'info' && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-base font-bold text-gray-900">Chi Tiết Tài Khoản</h3>
                                <p className="text-xs text-gray-500">Thông tin tổng quan về tài khoản của bạn</p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1">
                                    <span className="text-[11px] text-gray-500 font-medium">Họ và tên</span>
                                    <p className="text-xs font-bold text-gray-900">
                                        {user.fullName || 'Chưa cập nhật'}
                                    </p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1">
                                    <span className="text-[11px] text-gray-500 font-medium">Tên tài khoản</span>
                                    <p className="text-xs font-bold text-gray-900 font-mono">@{user.username}</p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1">
                                    <span className="text-[11px] text-gray-500 font-medium">Địa chỉ Email</span>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <p className="text-xs font-bold text-gray-900 break-all">
                                            {user.email || 'Chưa đồng bộ'}
                                        </p>
                                        {emailVerified !== null && (
                                            <span
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                                    emailVerified
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                                }`}
                                            >
                                                {emailVerified ? 'Đã xác thực' : 'Chưa xác thực'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1">
                                    <span className="text-[11px] text-gray-500 font-medium">Số điện thoại</span>
                                    <p className="text-xs font-bold text-gray-900">
                                        {user.phone || 'Chưa cập nhật'}
                                    </p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1">
                                    <span className="text-[11px] text-gray-500 font-medium">Vai trò hệ thống</span>
                                    <p className="text-xs font-bold text-blue-700">{userRoleLabel}</p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl space-y-1.5">
                                    <span className="text-[11px] text-gray-500 font-medium block">Trạng thái</span>
                                    <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${userStatusMeta.badgeClass}`}
                                    >
                                        <span className={`w-1.5 h-1.5 rounded-full ${userStatusMeta.dotClass}`} />
                                        <span>{userStatusMeta.label}</span>
                                    </span>
                                </div>
                            </div>

                            {emailVerified === false && (
                                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-start gap-2 text-xs text-amber-900">
                                            <Mail className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                            <div>
                                                <p className="font-bold">Email tài khoản chưa được xác thực</p>
                                                <p className="text-[11px] text-amber-800 mt-0.5">
                                                    Xác thực email để tăng cường bảo mật và nhận thông báo đơn hàng.
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleSendEmailVerificationOtp}
                                            disabled={isSendingVerifyOtp}
                                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                                        >
                                            {isSendingVerifyOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                            <span>{showEmailVerifyForm ? 'Gửi lại mã OTP' : 'Gửi mã xác thực'}</span>
                                        </button>
                                    </div>

                                    {emailVerifyMsg && (
                                        <div
                                            className={`p-2.5 rounded-lg text-xs flex items-center gap-2 ${
                                                emailVerifyMsg.type === 'success'
                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    : 'bg-red-50 text-red-700 border border-red-200'
                                            }`}
                                        >
                                            {emailVerifyMsg.type === 'success' ? (
                                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                            ) : (
                                                <AlertCircle className="w-4 h-4 shrink-0" />
                                            )}
                                            <span>{emailVerifyMsg.text}</span>
                                        </div>
                                    )}

                                    {showEmailVerifyForm && (
                                        <form
                                            onSubmit={handleConfirmEmailVerification}
                                            className="flex flex-wrap items-center gap-2 pt-1"
                                        >
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={emailVerifyOtp}
                                                onChange={(e) =>
                                                    setEmailVerifyOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                                                }
                                                placeholder="Nhập mã OTP 6 chữ số"
                                                className="flex-1 min-w-[180px] text-xs px-3 py-2 bg-white border border-amber-300 rounded-lg font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                                            />
                                            <button
                                                type="submit"
                                                disabled={isConfirmingVerifyOtp}
                                                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                                            >
                                                {isConfirmingVerifyOtp && (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                )}
                                                <span>Xác nhận</span>
                                            </button>
                                        </form>
                                    )}
                                </div>
                            )}

                            {emailVerified === true && emailVerifyMsg?.type === 'success' && (
                                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span>{emailVerifyMsg.text}</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB: MY ORDERS */}
                    {activeTab === 'orders' && (
                        <div ref={ordersSectionRef} className="space-y-5">
                            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                <div>
                                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                                        <Package className="w-5 h-5 text-blue-600" />
                                        <span>Lịch Sử Đơn Hàng Của Bạn</span>
                                        {ordersTotalElements > 0 && (
                                            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                                                {ordersTotalElements}
                                            </span>
                                        )}
                                    </h3>
                                    <p className="text-xs text-gray-500 mt-0.5">
                                        Theo dõi tiến độ xử lý và chi tiết các đơn hàng bạn đã đặt
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => fetchCustomerOrders(ordersPage, ordersPageSize)}
                                    disabled={isLoadingOrders}
                                    className="p-2 text-gray-500 hover:text-blue-600 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                                    title="Tải lại đơn hàng"
                                >
                                    <RefreshCw className={`w-4 h-4 ${isLoadingOrders ? 'animate-spin' : ''}`} />
                                </button>
                            </div>

                            {orderActionMsg && (
                                <div
                                    className={`p-3 rounded-xl flex items-center space-x-2 text-xs animate-in fade-in ${
                                        orderActionMsg.type === 'success'
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                            : 'bg-red-50 text-red-700 border border-red-200'
                                    }`}
                                >
                                    {orderActionMsg.type === 'success' ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                                    ) : (
                                        <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                                    )}
                                    <span>{orderActionMsg.text}</span>
                                </div>
                            )}

                            {isLoadingOrders ? (
                                <div className="py-12 flex flex-col items-center justify-center space-y-2">
                                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                                    <p className="text-xs text-gray-500">Đang tải danh sách đơn hàng...</p>
                                </div>
                            ) : myOrders.length === 0 ? (
                                <div className="py-12 text-center space-y-3 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
                                    <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
                                        <Package className="w-7 h-7" />
                                    </div>
                                    <p className="text-sm font-bold text-gray-800">Bạn chưa có đơn hàng nào</p>
                                    <p className="text-xs text-gray-500 max-w-sm mx-auto">
                                        Hãy dạo quanh cửa hàng và lựa chọn các linh kiện, dàn PC gaming ưng ý nhé!
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => navigate('/')}
                                        className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-2 px-5 rounded-xl shadow-xs transition-colors"
                                    >
                                        Mua sắm ngay
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {myOrders.map((ord) => (
                                        <div
                                            key={ord.id}
                                            className="p-4 rounded-2xl border border-gray-200 hover:border-blue-300 transition-all bg-white hover:shadow-xs space-y-3"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                                                <div className="flex items-center space-x-2">
                                                    <span className="font-extrabold text-sm text-blue-950 font-mono">
                                                        {ord.code}
                                                    </span>
                                                    <span className="text-[10px] text-gray-400">•</span>
                                                    <span className="text-xs text-gray-500 flex items-center gap-1">
                                                        <Calendar className="w-3 h-3 text-gray-400" />
                                                        {formatDateTime(ord.createdDate)}
                                                    </span>
                                                </div>
                                                <div>{renderOrderStatusBadge(ord.status)}</div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                                <div>
                                                    <span className="text-gray-400 text-[11px] block">Người nhận:</span>
                                                    <span className="font-semibold text-gray-900">
                                                        {ord.recipientName || ord.customerName || 'Khách hàng'}
                                                        {ord.recipientPhone || ord.customerPhone
                                                            ? ` (${ord.recipientPhone || ord.customerPhone})`
                                                            : ''}
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-400 text-[11px] block">Địa chỉ giao:</span>
                                                    <span className="font-medium text-gray-700 line-clamp-1">
                                                        {ord.address ||
                                                            (ord.type === 'IN_STORE'
                                                                ? 'Mua trực tiếp tại cửa hàng'
                                                                : 'Chưa cập nhật')}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between pt-2 border-t border-gray-100 gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="text-[11px] text-gray-500">
                                                        Tổng thanh toán ({getPaymentMethodShortLabel(ord)}):{' '}
                                                    </span>
                                                    <span className="text-sm font-black text-red-600">
                                                        {formatVND(ord.finalAmount)}
                                                    </span>
                                                    <span className="text-[11px] text-gray-400">
                                                        ({ord.items?.length || 0} món)
                                                    </span>
                                                    {(() => {
                                                        const payMeta = getPaymentStatusMeta(ord.paymentStatus);
                                                        if (!payMeta) return null;
                                                        return (
                                                            <span
                                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${payMeta.badgeClass}`}
                                                            >
                                                                {payMeta.label}
                                                            </span>
                                                        );
                                                    })()}
                                                </div>

                                                <div className="flex items-center space-x-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedOrderDetail(ord);
                                                            orderService
                                                                .getOrderById(ord.id)
                                                                .then((fresh) => setSelectedOrderDetail(fresh))
                                                                .catch(() => {});
                                                        }}
                                                        className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                                                    >
                                                        Xem chi tiết
                                                    </button>

                                                    {ord.status === 'DELIVERING' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                confirm(
                                                                    {
                                                                        title: 'Xác nhận đã nhận được hàng',
                                                                        message: (
                                                                            <>
                                                                                Bạn xác nhận đã nhận được
                                                                                kiện hàng cho đơn{' '}
                                                                                <span className="font-mono font-medium text-slate-900">
                                                                                    {ord.code}
                                                                                </span>{' '}
                                                                                và ngoại quan nguyên vẹn?
                                                                            </>
                                                                        ),
                                                                        confirmText: 'Xác nhận đã nhận hàng',
                                                                        variant: 'info',
                                                                    },
                                                                    async () => {
                                                                        try {
                                                                            await orderService.confirmDelivery(ord.id);
                                                                            setOrderActionMsg({
                                                                                type: 'success',
                                                                                text: `Đã xác nhận nhận hàng thành công cho đơn ${ord.code}. Cảm ơn bạn đã mua sắm tại PCStore!`,
                                                                            });
                                                                            fetchCustomerOrders();
                                                                        } catch (err: any) {
                                                                            setOrderActionMsg({
                                                                                type: 'error',
                                                                                text:
                                                                                    err?.message ||
                                                                                    `Không thể xác nhận nhận hàng cho đơn ${ord.code}. Vui lòng thử lại sau.`,
                                                                            });
                                                                        }
                                                                    }
                                                                );
                                                            }}
                                                            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer shadow-xs flex items-center gap-1"
                                                            title="Xác nhận bạn đã nhận được hàng và kiện hàng nguyên vẹn"
                                                        >
                                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                                            <span>Đã nhận được hàng</span>
                                                        </button>
                                                    )}

                                                    {ord.status === 'COMPLETED' && ord.items && ord.items.length > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (ord.items.length === 1) {
                                                                    const firstItem = ord.items[0];
                                                                    handleOpenQuickReview(
                                                                        firstItem.productId,
                                                                        firstItem.productName || `Sản phẩm #${firstItem.productId}`,
                                                                        ord.code
                                                                    );
                                                                } else {
                                                                    setSelectedOrderDetail(ord);
                                                                    orderService
                                                                        .getOrderById(ord.id)
                                                                        .then((fresh) => setSelectedOrderDetail(fresh))
                                                                        .catch(() => {});
                                                                }
                                                            }}
                                                            className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold px-3 py-1.5 rounded-lg border border-amber-200 transition-colors cursor-pointer flex items-center gap-1"
                                                        >
                                                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                                                            <span>Đánh giá sản phẩm</span>
                                                        </button>
                                                    )}

                                                    {ord.status === 'PENDING' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setCancelModalOrder(ord)}
                                                            className="text-xs bg-red-50 hover:bg-red-100 text-red-700 font-bold px-3 py-1.5 rounded-lg border border-red-200 transition-colors cursor-pointer"
                                                        >
                                                            Hủy đơn
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    {/* Pagination */}
                                    {ordersTotalElements > 0 && (
                                        <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                            <div className="flex items-center gap-3 text-xs text-gray-500">
                                                <span>
                                                    Hiển thị{' '}
                                                    <span className="font-semibold text-gray-800">
                                                        {ordersPage * ordersPageSize + 1}–
                                                        {Math.min(
                                                            (ordersPage + 1) * ordersPageSize,
                                                            ordersTotalElements
                                                        )}
                                                    </span>{' '}
                                                    /{' '}
                                                    <span className="font-semibold text-gray-800">
                                                        {ordersTotalElements}
                                                    </span>{' '}
                                                    đơn hàng
                                                </span>
                                                <select
                                                    aria-label="Số đơn hàng mỗi trang"
                                                    value={ordersPageSize}
                                                    onChange={(e) => {
                                                        setOrdersPageSize(Number(e.target.value));
                                                        setOrdersPage(0);
                                                    }}
                                                    className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                                                >
                                                    <option value={5}>5 / trang</option>
                                                    <option value={10}>10 / trang</option>
                                                    <option value={20}>20 / trang</option>
                                                </select>
                                            </div>

                                            {ordersTotalPages > 1 && (
                                                <div className="flex items-center gap-1 flex-wrap">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOrdersPageChange(ordersPage - 1)}
                                                        disabled={ordersPage === 0 || isLoadingOrders}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                                        aria-label="Trang trước"
                                                    >
                                                        <ChevronLeft className="w-3.5 h-3.5" />
                                                        <span>Trước</span>
                                                    </button>

                                                    {getOrderPageNumbers().map((p, idx) =>
                                                        p === 'ellipsis' ? (
                                                            <span
                                                                key={`ellipsis-${idx}`}
                                                                className="px-2 py-1 text-xs text-gray-400 select-none"
                                                            >
                                                                ...
                                                            </span>
                                                        ) : (
                                                            <button
                                                                key={p}
                                                                type="button"
                                                                onClick={() => handleOrdersPageChange(p)}
                                                                disabled={isLoadingOrders}
                                                                className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                                                    p === ordersPage
                                                                        ? 'bg-blue-600 text-white shadow-xs'
                                                                        : 'border border-gray-200 text-gray-700 hover:bg-gray-50'
                                                                }`}
                                                            >
                                                                {p + 1}
                                                            </button>
                                                        )
                                                    )}

                                                    <button
                                                        type="button"
                                                        onClick={() => handleOrdersPageChange(ordersPage + 1)}
                                                        disabled={ordersPage >= ordersTotalPages - 1 || isLoadingOrders}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                                        aria-label="Trang sau"
                                                    >
                                                        <span>Sau</span>
                                                        <ChevronRight className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB: WISHLIST */}
                    {activeTab === 'wishlist' && (
                        <div className="space-y-5">
                            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                <div>
                                    <h3 className="text-base font-bold text-gray-900 flex items-center space-x-2">
                                        <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
                                        <span>Sản phẩm yêu thích</span>
                                    </h3>
                                    <p className="text-xs text-gray-500 mt-0.5">
                                        Danh sách các sản phẩm bạn đã lưu để xem lại hoặc mua sau ({wishlist.length})
                                    </p>
                                </div>
                                {wishlist.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearWishlist}
                                        className="text-xs font-semibold text-gray-400 hover:text-red-600 transition-colors cursor-pointer"
                                    >
                                        Xóa tất cả
                                    </button>
                                )}
                            </div>

                            {wishlist.length === 0 ? (
                                <div className="py-12 text-center text-gray-400 space-y-3">
                                    <div className="w-16 h-16 mx-auto rounded-full bg-rose-50 flex items-center justify-center text-rose-400">
                                        <Heart className="w-8 h-8" />
                                    </div>
                                    <p className="text-sm font-semibold text-gray-700">Chưa có sản phẩm yêu thích nào</p>
                                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                                        Hãy bấm vào biểu tượng "Yêu thích" ở trang chi tiết sản phẩm để lưu lại những sản phẩm bạn quan tâm nhé!
                                    </p>
                                    <div className="pt-2">
                                        <Link
                                            to="/"
                                            className="inline-flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl shadow transition-colors"
                                        >
                                            <span>Khám phá sản phẩm ngay</span>
                                        </Link>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {wishlist.map((item) => (
                                        <div
                                            key={item.id}
                                            className="group relative flex flex-col justify-between border border-gray-100 hover:border-gray-300 rounded-2xl p-3.5 bg-white shadow-xs hover:shadow-md transition-all"
                                        >
                                            <div className="flex space-x-3">
                                                <Link
                                                    to={getProductPath(item)}
                                                    className="w-20 h-20 shrink-0 bg-gray-50 rounded-xl overflow-hidden border border-gray-100 flex items-center justify-center p-1"
                                                >
                                                    <img
                                                        src={item.images?.[0]}
                                                        alt={item.title}
                                                        className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                                    />
                                                </Link>
                                                <div className="flex-1 min-w-0">
                                                    <Link
                                                        to={getProductPath(item)}
                                                        className="text-xs font-bold text-gray-900 hover:text-blue-600 line-clamp-2 leading-snug transition-colors"
                                                        title={item.title}
                                                    >
                                                        {item.title}
                                                    </Link>
                                                    <div className="mt-1 flex items-baseline space-x-2">
                                                        <span className="text-sm font-black text-red-600">
                                                            {item.price}
                                                        </span>
                                                        {item.marketPrice && item.marketPrice !== item.price && (
                                                            <span className="text-[11px] line-through text-gray-400">
                                                                {item.marketPrice}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="mt-1">
                                                        <span
                                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                                item.inStock
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : 'bg-red-50 text-red-700'
                                                            }`}
                                                        >
                                                            {item.inStock ? 'Còn hàng' : 'Hết hàng'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => removeFromWishlist(item.id)}
                                                    className="text-gray-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors flex items-center space-x-1 text-xs cursor-pointer"
                                                    title="Xóa khỏi danh sách yêu thích"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    <span className="text-[11px] font-medium">Bỏ thích</span>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => addToCart(item, 1)}
                                                    disabled={!item.inStock}
                                                    className="inline-flex items-center space-x-1.5 bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white font-bold text-xs py-1.5 px-3 rounded-lg shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                                                >
                                                    <ShoppingCart className="w-3.5 h-3.5" />
                                                    <span>Thêm vào giỏ</span>
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB: EDIT PROFILE */}
                    {activeTab === 'edit' && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-base font-bold text-gray-900">Chỉnh Sửa Hồ Sơ</h3>
                                <p className="text-xs text-gray-500">Cập nhật thông tin cá nhân của bạn</p>
                            </div>

                            {profileMsg && (
                                <div
                                    className={`p-3 rounded-xl flex items-center space-x-2 text-xs ${
                                        profileMsg.type === 'success'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-red-50 text-red-600 border border-red-200'
                                    }`}
                                >
                                    {profileMsg.type === 'success' ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>{profileMsg.text}</span>
                                </div>
                            )}

                            <form onSubmit={handleUpdateProfile} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                                        Họ và tên <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        className="w-full text-xs px-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">Số điện thoại</label>
                                    <input
                                        type="tel"
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value)}
                                        className="w-full text-xs px-3 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                        placeholder="0912345678"
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="block text-xs font-semibold text-gray-700">Ảnh đại diện</label>
                                        {(avatar || selectedAvatarFile) && (
                                            <button
                                                type="button"
                                                onClick={handleRemoveAvatar}
                                                className="text-xs text-red-600 hover:underline cursor-pointer"
                                            >
                                                Gỡ ảnh
                                            </button>
                                        )}
                                    </div>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileChange}
                                        className="hidden"
                                    />
                                    {previewUrl && (
                                        <div className="mb-3 flex items-center gap-3 p-2.5 rounded-xl bg-gray-50 border border-gray-200">
                                            <img
                                                src={previewUrl}
                                                alt="Xem trước ảnh đại diện"
                                                className="w-12 h-12 rounded-full object-cover border border-gray-200 shrink-0"
                                            />
                                            <div className="text-xs text-gray-600 min-w-0">
                                                <p className="font-semibold text-gray-800 truncate">
                                                    {selectedAvatarFile ? selectedAvatarFile.name : 'Ảnh đại diện hiện tại'}
                                                </p>
                                                <p className="text-[11px] text-gray-500">
                                                    {selectedAvatarFile
                                                        ? 'Bấm "Lưu Thay Đổi" để tải lên và áp dụng.'
                                                        : 'Chọn ảnh mới bên dưới để thay thế.'}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                    <DragAndDropUpload
                                        multiple={false}
                                        accept="image/*"
                                        maxSizeMB={32}
                                        title="Kéo thả ảnh đại diện mới vào đây hoặc"
                                        browseText="chọn từ máy tính"
                                        subtitle="PNG, JPG, WEBP, GIF · Tối đa 32 MB"
                                        onFileSelect={handleFileSelect}
                                    />
                                    {uploadError && (
                                        <p className="text-xs text-red-600 mt-1.5 flex items-center gap-1">
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{uploadError}</span>
                                        </p>
                                    )}
                                </div>

                                <button
                                    type="submit"
                                    disabled={isUpdatingProfile || isUploadingAvatar}
                                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-6 py-2.5 rounded-xl shadow transition-colors flex items-center space-x-2 disabled:opacity-70 cursor-pointer"
                                >
                                    {isUpdatingProfile ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>
                                                {isUploadingAvatar ? 'Đang tải ảnh lên' : 'Đang lưu thay đổi...'}
                                            </span>
                                        </>
                                    ) : (
                                        <span>Lưu Thay Đổi</span>
                                    )}
                                </button>
                            </form>
                        </div>
                    )}

                    {/* TAB: PASSWORD */}
                    {activeTab === 'password' && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-base font-bold text-gray-900">Đổi Mật Khẩu</h3>
                                <p className="text-xs text-gray-500">Cập nhật mật khẩu bảo mật cho tài khoản của bạn</p>
                            </div>

                            {passMsg && (
                                <div
                                    className={`p-3 rounded-xl flex items-center space-x-2 text-xs ${
                                        passMsg.type === 'success'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-red-50 text-red-600 border border-red-200'
                                    }`}
                                >
                                    {passMsg.type === 'success' ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>{passMsg.text}</span>
                                </div>
                            )}

                            <form ref={passFormRef} onSubmit={handleChangePassword} noValidate className="space-y-4">
                                <FormField
                                    label="Email tài khoản nhận mã OTP"
                                    required
                                    htmlFor="acc-password-email"
                                    error={passValidation.errors.passwordEmail}
                                >
                                    <div className="relative">
                                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                        <input
                                            id="acc-password-email"
                                            type="email"
                                            value={passwordEmail}
                                            placeholder="Nhập email đã đăng ký của tài khoản"
                                            aria-invalid={Boolean(passValidation.errors.passwordEmail)}
                                            onBlur={() => passValidation.handleBlur('passwordEmail', passValues)}
                                            onChange={(e) => {
                                                passValidation.clearFieldError('passwordEmail');
                                                setPasswordEmail(e.target.value);
                                            }}
                                            className={`w-full text-sm pl-9 pr-3 py-2 border bg-white rounded-md font-sans text-slate-900 focus:outline-none transition-colors ${getFieldBorderClass(
                                                Boolean(passValidation.errors.passwordEmail)
                                            )}`}
                                        />
                                    </div>
                                </FormField>

                                <FormField
                                    label="Mật khẩu hiện tại"
                                    required
                                    htmlFor="acc-current-password"
                                    error={passValidation.errors.currentPassword}
                                >
                                    <div className="relative">
                                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                        <input
                                            id="acc-current-password"
                                            type={showCurrentPassword ? 'text' : 'password'}
                                            value={currentPassword}
                                            aria-invalid={Boolean(passValidation.errors.currentPassword)}
                                            onBlur={() => passValidation.handleBlur('currentPassword', passValues)}
                                            onChange={(e) => {
                                                passValidation.clearFieldError('currentPassword');
                                                setCurrentPassword(e.target.value);
                                            }}
                                            className={`w-full text-sm pl-9 pr-10 py-2 border bg-white rounded-md font-sans text-slate-900 focus:outline-none transition-colors ${getFieldBorderClass(
                                                Boolean(passValidation.errors.currentPassword)
                                            )}`}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                                            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                                        >
                                            {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </FormField>

                                <FormField
                                    label="Mật khẩu mới (Tối thiểu 8 ký tự)"
                                    required
                                    htmlFor="acc-new-password"
                                    error={passValidation.errors.newPassword}
                                >
                                    <div className="relative">
                                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                        <input
                                            id="acc-new-password"
                                            type={showNewPassword ? 'text' : 'password'}
                                            value={newPassword}
                                            aria-invalid={Boolean(passValidation.errors.newPassword)}
                                            onBlur={() => passValidation.handleBlur('newPassword', passValues)}
                                            onChange={(e) => {
                                                passValidation.clearFieldError('newPassword');
                                                setNewPassword(e.target.value);
                                            }}
                                            className={`w-full text-sm pl-9 pr-10 py-2 border bg-white rounded-md font-sans text-slate-900 focus:outline-none transition-colors ${getFieldBorderClass(
                                                Boolean(passValidation.errors.newPassword)
                                            )}`}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowNewPassword(!showNewPassword)}
                                            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                                        >
                                            {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </FormField>

                                <FormField
                                    label="Xác nhận mật khẩu mới"
                                    required
                                    htmlFor="acc-confirm-password"
                                    error={passValidation.errors.confirmNewPassword}
                                >
                                    <div className="relative">
                                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                        <input
                                            id="acc-confirm-password"
                                            type="password"
                                            value={confirmNewPassword}
                                            aria-invalid={Boolean(passValidation.errors.confirmNewPassword)}
                                            onBlur={() => passValidation.handleBlur('confirmNewPassword', passValues)}
                                            onChange={(e) => {
                                                passValidation.clearFieldError('confirmNewPassword');
                                                setConfirmNewPassword(e.target.value);
                                            }}
                                            className={`w-full text-sm pl-9 pr-3 py-2 border bg-white rounded-md font-sans text-slate-900 focus:outline-none transition-colors ${getFieldBorderClass(
                                                Boolean(passValidation.errors.confirmNewPassword)
                                            )}`}
                                        />
                                    </div>
                                </FormField>

                                <FormField
                                    label="Mã xác thực OTP (6 chữ số gửi về Email)"
                                    required
                                    htmlFor="acc-password-otp"
                                    error={passValidation.errors.passwordOtp}
                                >
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                            <input
                                                id="acc-password-otp"
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                placeholder="Nhập mã OTP 6 chữ số"
                                                value={passwordOtp}
                                                aria-invalid={Boolean(passValidation.errors.passwordOtp)}
                                                onBlur={() => passValidation.handleBlur('passwordOtp', passValues)}
                                                onChange={(e) => {
                                                    passValidation.clearFieldError('passwordOtp');
                                                    setPasswordOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                                                }}
                                                className={`w-full text-sm pl-9 pr-3 py-2 border bg-white rounded-md font-mono tracking-widest text-slate-900 focus:outline-none transition-colors ${getFieldBorderClass(
                                                    Boolean(passValidation.errors.passwordOtp)
                                                )}`}
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleRequestChangePasswordOtp}
                                            disabled={isSendingPassOtp}
                                            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold text-xs rounded-md border border-slate-300 transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
                                        >
                                            {isSendingPassOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                            <span>Gửi mã OTP</span>
                                        </button>
                                    </div>
                                </FormField>

                                <button
                                    type="submit"
                                    disabled={isChangingPass}
                                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-6 py-2.5 rounded-xl shadow transition-colors flex items-center space-x-2 disabled:opacity-70 cursor-pointer"
                                >
                                    {isChangingPass ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Đang cập nhật...</span>
                                        </>
                                    ) : (
                                        <span>Cập Nhật Mật Khẩu</span>
                                    )}
                                </button>
                            </form>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal Chi Tiết Đơn Hàng */}
            {selectedOrderDetail && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            setSelectedOrderDetail(null);
                        }
                    }}
                >
                    <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-lg w-full space-y-4 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <div>
                                <h3 className="text-base font-extrabold text-gray-900 font-mono">
                                    Chi tiết đơn #{selectedOrderDetail.code}
                                </h3>
                                <p className="text-[11px] text-gray-400">
                                    Thời gian tạo: {formatDateTime(selectedOrderDetail.createdDate)}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedOrderDetail(null)}
                                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50/60 p-3 rounded-xl border border-blue-100 text-xs">
                            <div className="flex items-center gap-2">
                                <span className="text-gray-600">Trạng thái:</span>
                                {renderOrderStatusBadge(selectedOrderDetail.status)}
                            </div>
                            <span className="text-[11px] font-semibold text-slate-600">
                                {getOrderTypeLabel(selectedOrderDetail.type)}
                            </span>
                        </div>

                        <div className="space-y-2 bg-gray-50 p-4 rounded-2xl border border-gray-100 text-xs text-gray-700">
                            <div className="font-bold text-gray-900 text-[11px] uppercase tracking-wide flex items-center gap-1.5 border-b border-gray-200 pb-1">
                                <Truck className="w-3.5 h-3.5 text-blue-600" />
                                <span>Địa chỉ & Thông tin người nhận</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1">
                                <div>
                                    <span className="text-gray-400 text-[10px] block">Người nhận:</span>
                                    <span className="font-bold text-gray-900">
                                        {selectedOrderDetail.recipientName ||
                                            selectedOrderDetail.customerName ||
                                            'Khách hàng'}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-gray-400 text-[10px] block">Số điện thoại:</span>
                                    <span className="font-bold text-blue-700">
                                        {selectedOrderDetail.recipientPhone ||
                                            selectedOrderDetail.customerPhone ||
                                            'Chưa cập nhật'}
                                    </span>
                                </div>
                            </div>
                            <div>
                                <span className="text-gray-400 text-[10px] block">Địa chỉ nhận hàng:</span>
                                <span className="font-medium text-gray-800">
                                    {selectedOrderDetail.address ||
                                        (selectedOrderDetail.type === 'IN_STORE'
                                            ? 'Mua trực tiếp tại cửa hàng'
                                            : 'Chưa cập nhật')}
                                </span>
                            </div>
                            {selectedOrderDetail.note && (
                                <div>
                                    <span className="text-gray-400 text-[10px] block">Ghi chú:</span>
                                    <span className="italic text-gray-600">{selectedOrderDetail.note}</span>
                                </div>
                            )}
                        </div>

                        {/* Danh sách sản phẩm */}
                        <div className="space-y-2 text-xs">
                            <h4 className="font-bold text-gray-900 text-xs uppercase tracking-wide">
                                Danh sách sản phẩm ({selectedOrderDetail.items?.length || 0})
                            </h4>
                            <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                                {selectedOrderDetail.items?.map((it) => (
                                    <div key={it.id} className="p-3 flex items-center justify-between gap-3 bg-white">
                                        <div className="min-w-0 flex-1">
                                            <button
                                                type="button"
                                                onClick={() => navigate(`/product/${it.productId}`)}
                                                className="font-bold text-gray-800 hover:text-blue-600 truncate block text-left cursor-pointer"
                                            >
                                                {it.productName || `Sản phẩm #${it.productId}`}
                                            </button>
                                            <div className="flex items-center space-x-2 text-[11px] text-gray-500 mt-0.5">
                                                <span>Đơn giá: {formatVND(it.unitPrice)}</span>
                                                <span>•</span>
                                                <span>SL: x{it.quantity}</span>
                                            </div>
                                            {it.serialNumbers && it.serialNumbers.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                    <span className="text-[10px] font-semibold text-gray-500">Serial:</span>
                                                    {it.serialNumbers.map((sn) => (
                                                        <Link
                                                            key={sn}
                                                            to={`/warranty-lookup?serial=${encodeURIComponent(sn)}`}
                                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-mono text-[10px] font-semibold transition-colors"
                                                            title="Tra cứu bảo hành theo mã Serial"
                                                        >
                                                            <span>{sn}</span>
                                                            <Shield className="w-2.5 h-2.5" />
                                                        </Link>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0 space-y-1">
                                            <div className="font-black text-gray-900">
                                                {formatVND(it.subtotal || it.unitPrice * it.quantity)}
                                            </div>
                                            {selectedOrderDetail.status === 'COMPLETED' && (
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleOpenQuickReview(
                                                                it.productId,
                                                                it.productName || `Sản phẩm #${it.productId}`,
                                                                selectedOrderDetail.code
                                                            )
                                                        }
                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold transition-colors cursor-pointer"
                                                    >
                                                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                                        <span>Đánh giá</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigate(`/product/${it.productId}?review=true`)
                                                        }
                                                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition-colors cursor-pointer"
                                                        title="Mở trang sản phẩm để xem đánh giá"
                                                    >
                                                        <ExternalLink className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Tổng kết tiền */}
                        <div className="space-y-1.5 pt-2 border-t border-gray-100 text-xs">
                            <div className="flex justify-between text-gray-500">
                                <span>Tạm tính tiền hàng:</span>
                                <span className="font-semibold text-gray-800">{formatVND(selectedOrderDetail.totalAmount)}</span>
                            </div>
                            {selectedOrderDetail.discountAmount > 0 && (
                                <div className="flex justify-between text-emerald-600">
                                    <span>Khuyến mãi giảm giá:</span>
                                    <span>-{formatVND(selectedOrderDetail.discountAmount)}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-gray-500">
                                <span>Hình thức nhận hàng:</span>
                                <span className="text-emerald-600 font-bold">
                                    {selectedOrderDetail.type === 'IN_STORE'
                                        ? 'Nhận tại cửa hàng'
                                        : 'Giao hàng miễn phí'}
                                </span>
                            </div>
                            <div className="flex justify-between text-gray-500 gap-2">
                                <span>Phương thức thanh toán:</span>
                                <span className="font-semibold text-gray-800 text-right">
                                    {getPaymentMethodFullLabel(selectedOrderDetail)}
                                    {(() => {
                                        const payMeta = getPaymentStatusMeta(selectedOrderDetail.paymentStatus);
                                        return payMeta ? ` (${payMeta.label})` : '';
                                    })()}
                                </span>
                            </div>
                            <div className="flex justify-between text-sm font-black text-gray-900 pt-2 border-t border-gray-100">
                                <span>Tổng thanh toán ({getPaymentMethodShortLabel(selectedOrderDetail)}):</span>
                                <span className="text-red-600 text-base">{formatVND(selectedOrderDetail.finalAmount)}</span>
                            </div>
                        </div>

                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={() => setSelectedOrderDetail(null)}
                                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wide transition-colors cursor-pointer"
                            >
                                Đóng
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Xác Nhận Hủy Đơn Hàng */}
            {cancelModalOrder && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            setCancelModalOrder(null);
                        }
                    }}
                >
                    <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl border border-gray-100">
                        <div className="w-14 h-14 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                            <AlertTriangle className="w-7 h-7" />
                        </div>

                        <div>
                            <h3 className="text-base font-black text-gray-900">
                                Xác nhận hủy đơn hàng #{cancelModalOrder.code}?
                            </h3>
                            <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                                Bạn có chắc chắn muốn hủy đơn hàng này không? Sau khi hủy, đơn hàng sẽ chuyển sang trạng thái Đã hủy và không thể hoàn tác.
                            </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setCancelModalOrder(null)}
                                disabled={isCancellingOrder}
                                className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 px-3 rounded-xl text-xs uppercase tracking-wide transition-colors cursor-pointer"
                            >
                                Giữ lại đơn
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmCancelOrder}
                                disabled={isCancellingOrder}
                                className="w-full bg-red-600 hover:bg-red-700 text-white font-extrabold py-2.5 px-3 rounded-xl text-xs uppercase tracking-wider transition-colors shadow flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                            >
                                {isCancellingOrder ? (
                                    <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Đang hủy...</span>
                                    </>
                                ) : (
                                    <span>Xác nhận hủy</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Đánh Giá Nhanh Sản Phẩm Trong Đơn Đã Hoàn Tất */}
            {reviewTargetProduct && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !submittingQuickReview) {
                            setReviewTargetProduct(null);
                        }
                    }}
                >
                    <div className="bg-white rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <div>
                                <h3 className="text-sm font-extrabold text-gray-900">
                                    {existingOrderReview
                                        ? 'Chỉnh sửa đánh giá sản phẩm'
                                        : 'Đánh giá sản phẩm đã mua'}
                                </h3>
                                <p className="text-[11px] text-gray-500 truncate max-w-xs">
                                    Đơn #{reviewTargetProduct.orderCode} • {reviewTargetProduct.productName}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReviewTargetProduct(null)}
                                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {loadingExistingReview ? (
                            <div className="py-8 flex flex-col items-center justify-center space-y-2">
                                <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                                <p className="text-xs text-gray-500">Đang kiểm tra đánh giá của bạn...</p>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmitQuickReview} className="space-y-4 text-xs">
                                {quickReviewError && (
                                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                                        <span>{quickReviewError}</span>
                                    </div>
                                )}

                                <div>
                                    <label className="block font-bold text-gray-700 mb-1.5">
                                        Mức độ hài lòng của bạn:
                                    </label>
                                    <div className="flex items-center justify-center space-x-2 bg-amber-50/60 border border-amber-200 p-3 rounded-2xl">
                                        {[1, 2, 3, 4, 5].map((s) => (
                                            <button
                                                key={s}
                                                type="button"
                                                onClick={() => setQuickRating(s)}
                                                className="p-1 focus:outline-none hover:scale-110 transition-transform cursor-pointer"
                                            >
                                                <Star
                                                    className={`w-7 h-7 ${
                                                        s <= quickRating
                                                            ? 'fill-amber-400 text-amber-400'
                                                            : 'fill-gray-200 text-gray-300'
                                                    }`}
                                                />
                                            </button>
                                        ))}
                                        <span className="font-extrabold text-amber-700 ml-2">
                                            {quickRating}/5 sao
                                        </span>
                                    </div>
                                </div>

                                <div>
                                    <label className="block font-bold text-gray-700 mb-1">
                                        Nhận xét của bạn <span className="text-red-500">*</span>
                                    </label>
                                    <textarea
                                        rows={4}
                                        required
                                        value={quickComment}
                                        onChange={(e) => setQuickComment(e.target.value)}
                                        placeholder="Chia sẻ cảm nhận về chất lượng sản phẩm, tốc độ giao hàng, đóng gói..."
                                        className="w-full border border-gray-300 rounded-xl p-3 outline-none focus:border-blue-500 leading-relaxed"
                                    />
                                </div>

                                {/* Upload images */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-gray-700">
                                            Hình ảnh thực tế (Tối đa 4 ảnh)
                                        </span>
                                        <input
                                            ref={quickReviewFileRef}
                                            type="file"
                                            accept="image/*"
                                            multiple
                                            onChange={(e) => {
                                                const files = Array.from(e.target.files || []);
                                                if (
                                                    quickReviewImages.length +
                                                        quickNewFiles.length +
                                                        files.length >
                                                    4
                                                ) {
                                                    setQuickReviewError('Tối đa 4 ảnh cho mỗi đánh giá.');
                                                    return;
                                                }
                                                const next: { file: File; preview: string }[] = [];
                                                for (const f of files) {
                                                    const v = validateImageFile(f, 32);
                                                    if (!v.valid) {
                                                        setQuickReviewError(v.error || 'Ảnh không hợp lệ');
                                                        return;
                                                    }
                                                    next.push({ file: f, preview: URL.createObjectURL(f) });
                                                }
                                                setQuickReviewError(null);
                                                setQuickNewFiles((prev) => [...prev, ...next]);
                                                if (quickReviewFileRef.current)
                                                    quickReviewFileRef.current.value = '';
                                            }}
                                            className="hidden"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => quickReviewFileRef.current?.click()}
                                            className="text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1 cursor-pointer"
                                        >
                                            <Camera className="w-3.5 h-3.5" />
                                            <span>Đính kèm ảnh</span>
                                        </button>
                                    </div>

                                    {(quickReviewImages.length > 0 || quickNewFiles.length > 0) && (
                                        <div className="flex flex-wrap gap-2">
                                            {quickReviewImages.map((url, idx) => (
                                                <div
                                                    key={`old-${idx}`}
                                                    className="relative w-14 h-14 rounded-xl overflow-hidden border border-gray-200"
                                                >
                                                    <img
                                                        src={url}
                                                        alt="Ảnh"
                                                        className="w-full h-full object-cover"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setQuickReviewImages((prev) =>
                                                                prev.filter((_, i) => i !== idx)
                                                            )
                                                        }
                                                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            ))}
                                            {quickNewFiles.map((item, idx) => (
                                                <div
                                                    key={`new-${idx}`}
                                                    className="relative w-14 h-14 rounded-xl overflow-hidden border border-blue-300"
                                                >
                                                    <img
                                                        src={item.preview}
                                                        alt="Ảnh mới"
                                                        className="w-full h-full object-cover"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            URL.revokeObjectURL(item.preview);
                                                            setQuickNewFiles((prev) =>
                                                                prev.filter((_, i) => i !== idx)
                                                            );
                                                        }}
                                                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigate(`/product/${reviewTargetProduct.productId}#reviews`)
                                        }
                                        className="text-xs text-blue-600 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                                    >
                                        <span>Xem trang sản phẩm</span>
                                        <ExternalLink className="w-3 h-3" />
                                    </button>

                                    <div className="flex items-center space-x-2">
                                        <button
                                            type="button"
                                            disabled={submittingQuickReview}
                                            onClick={() => setReviewTargetProduct(null)}
                                            className="px-4 py-2 rounded-xl border border-gray-200 text-gray-600 font-bold hover:bg-gray-50 cursor-pointer"
                                        >
                                            Hủy
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={submittingQuickReview}
                                            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                                        >
                                            {submittingQuickReview && (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            )}
                                            <span>
                                                {submittingQuickReview
                                                    ? 'Đang gửi...'
                                                    : existingOrderReview
                                                    ? 'Cập nhật'
                                                    : 'Gửi đánh giá'}
                                            </span>
                                        </button>
                                    </div>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            <ConfirmModal {...confirmModalProps} />
        </div>
    );
};

export default Account;
