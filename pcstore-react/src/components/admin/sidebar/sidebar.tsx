import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { canShowInAdminMenu, normalizeRole, ROLE_LABELS } from '../../../config/rbac';
import {
    LayoutDashboard,
    Package,
    ShoppingCart,
    Users,
    FolderTree,
    Award,
    Building2,
    ShieldCheck,
    Globe,
    ChevronRight,
    UserCheck,
    User,
    CreditCard,
    FileText,
    PcCase,
    Ticket,
    Import,
    RotateCcw,
    Barcode,
    Box,
    Truck,
    Receipt,
    FileCheck,
    ClipboardList,
    Wrench,
    History,
    Component,
    PackageCheck,
    BarChart3,
    DollarSign,
    ShoppingBag,
    PieChart,
    TrendingUp,
    LineChart,
    FileSpreadsheet,
    Boxes,
    PackageSearch,
    ArrowLeftRight,
    Coins,
    AlertTriangle,
    Sparkles,
    Activity,
    Settings,
    Layers,
    Download,
    Warehouse,
    MessageSquare,
    Cpu,
} from 'lucide-react';

interface SidebarProps {
    collapsed?: boolean;
    onToggle?: () => void;
}

interface NavSubItem {
    path: string;
    label: string;
    icon?: React.ElementType;
    exact?: boolean;
}

interface NavItem {
    id: string;
    label: string;
    icon: React.ElementType;
    path?: string;
    exact?: boolean;
    children?: NavSubItem[];
}

const navItems: NavItem[] = [
    {
        id: 'dashboard',
        path: '/admin',
        label: 'Dashboard',
        icon: LayoutDashboard,
        exact: true,
    },
    {
        id: 'system',
        label: 'Quản trị hệ thống',
        icon: Settings,
        children: [
            { path: '/admin/users', label: 'Quản lý tài khoản', icon: User },
            { path: '/admin/payment', label: 'Quản lý thanh toán', icon: CreditCard },
            { path: '/admin/logs', label: 'Nhật ký hệ thống', icon: FileText },

        ],
    },
    {
        id: 'product',
        label: 'Quản lý danh mục và sản phẩm',
        icon: Layers,
        children: [
            { path: '/admin/product', label: 'Quản lý sản phẩm', icon: Package },
            { path: '/admin/brand', label: 'Quản lý thương hiệu', icon: Award },
            { path: '/admin/category', label: 'Quản lý danh mục', icon: FolderTree },
            { path: '/admin/pcconfig', label: 'Quản lý cấu hình PC', icon: PcCase },
            { path: '/admin/reviews', label: 'Đánh giá & Bình luận', icon: MessageSquare },
        ],
    },
    {
        id: 'procurement',
        label: 'Quản lý nhập hàng',
        icon: Download,
        children: [
            { path: '/admin/supplier', label: 'Quản lý NCC', icon: Building2 },
            { path: '/admin/import', label: 'Quản lý đơn nhập hàng', icon: Package },
            { path: '/admin/import-ticket', label: 'Quản lý phiếu nhập hàng', icon: Ticket },
        ],
    },
    {
        id: 'warehouse',
        label: 'Quản lý kho',
        icon: Warehouse,
        children: [
            { path: '/admin/warehouse/inbound', label: 'Quản lý nhập kho', icon: Import },
            { path: '/admin/warehouse/supplier-returns', label: 'Quản lý hoàn trả hàng lỗi', icon: RotateCcw },
            { path: '/admin/warehouse/inventory', label: 'Quản lý sản phẩm kho', icon: Package },
            { path: '/admin/warehouse/serials', label: 'Quản lý Serial', icon: Barcode },
            { path: '/admin/warehouse/packaging', label: 'Quản lý đóng gói hàng', icon: Box },
            { path: '/admin/warehouse/handover', label: 'Quản lý đơn bàn giao', icon: Truck },
        ],
    },
    {
        id: 'sales',
        label: 'Quản lý bán hàng',
        icon: ShoppingCart,
        children: [
            { path: '/admin/sales/orders', label: 'Quản lý đơn hàng', icon: ShoppingCart },
            { path: '/admin/sales/invoices', label: 'Quản lý hóa đơn', icon: Receipt },
            { path: '/admin/sales/customers', label: 'Quản lý khách hàng', icon: Users },
        ],
    },
    {
        id: 'warranty',
        label: 'Quản lý bảo hành và dịch vụ kỹ thuật',
        icon: ShieldCheck,
        children: [
            { path: '/admin/warranty/policies', label: 'Quản lý chính sách bảo hành', icon: FileCheck },
            { path: '/admin/warranty/products', label: 'Quản lý bảo hành sản phẩm', icon: ShieldCheck },
            { path: '/admin/warranty/requests', label: 'Quản lý yêu cầu bảo hành', icon: ClipboardList },
            { path: '/admin/warranty/technical-handling', label: 'Quản lý thông tin xử lý kỹ thuật', icon: Wrench },
            { path: '/admin/warranty/spare-parts', label: 'Quản lý linh kiện thay thế', icon: Component },
            { path: '/admin/warranty/history', label: 'Lịch sử bảo hành', icon: History },
        ],
    },
    {
        id: 'shipping',
        label: 'Quản lý giao hàng và đổi trả',
        icon: Truck,
        children: [
            {
                path: '/admin/shipping/deliveries',
                label: 'Quản lý đơn giao hàng',
                icon: PackageCheck
            },
            {
                path: '/admin/shipping/customer-returns',
                label: 'Quản lý đổi trả',
                icon: RotateCcw
            },
        ]
    },
    {
        id: 'sales-reports',
        label: 'Báo cáo bán hàng',
        icon: BarChart3,
        children: [
            { path: '/admin/reports/sales/revenue', label: 'Báo cáo doanh thu', icon: DollarSign },
            { path: '/admin/reports/sales/orders', label: 'Tình hình đơn hàng', icon: ShoppingBag },
            { path: '/admin/reports/sales/structure', label: 'Cơ cấu doanh thu sản phẩm', icon: PieChart },
            { path: '/admin/reports/sales/gross-profit', label: 'Lợi nhuận gộp', icon: TrendingUp },
            { path: '/admin/reports/sales/trends', label: 'Biểu đồ xu hướng', icon: LineChart },
            { path: '/admin/reports/sales/export', label: 'Xuất file báo cáo', icon: FileSpreadsheet },
        ]
    },
    {
        id: 'inventory-reports',
        label: 'Báo cáo tồn kho',
        icon: Boxes,
        children: [
            { path: '/admin/reports/inventory/stock', label: 'Báo cáo tồn kho', icon: PackageSearch },
            { path: '/admin/reports/inventory/movements', label: 'Biến động tồn kho', icon: ArrowLeftRight },
            { path: '/admin/reports/inventory/valuation', label: 'Giá trị hàng tồn kho', icon: Coins },
            { path: '/admin/reports/inventory/alerts', label: 'Cảnh báo tồn kho', icon: AlertTriangle },
            { path: '/admin/reports/inventory/export', label: 'Xuất báo cáo tồn kho', icon: FileSpreadsheet },
        ]
    },
    {
        id: 'customer-analytics',
        label: 'Phân tích hành vi khách hàng',
        icon: Users,
        children: [
            { path: '/admin/analytics/customers/purchasing-behavior', label: 'Dữ liệu hành vi mua sắm', icon: Activity },
            { path: '/admin/analytics/customers/spending-metrics', label: 'Chỉ số khách hàng', icon: UserCheck },
            { path: '/admin/analytics/customers/shopping-habits', label: 'Thói quen mua sắm', icon: Sparkles },
            { path: '/admin/analytics/customers/mining', label: 'Khai phá dữ liệu (SPMF)', icon: Cpu },
        ]
    }
];

export const Sidebar: React.FC<SidebarProps> = ({ collapsed = false, onToggle }) => {
    const location = useLocation();
    const { user } = useAuth();
    const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);

    const normalizedRole = normalizeRole(user?.role);
    const roleLabel = normalizedRole ? ROLE_LABELS[normalizedRole] : 'Admin Portal';

    const visibleNavItems = useMemo(() => {
        return navItems
            .map((item) => {
                if (item.children) {
                    const allowedChildren = item.children.filter((sub) =>
                        canShowInAdminMenu(user?.role, sub.path)
                    );
                    if (allowedChildren.length === 0) return null;
                    return { ...item, children: allowedChildren };
                }
                if (item.path && !canShowInAdminMenu(user?.role, item.path)) {
                    return null;
                }
                return item;
            })
            .filter((item): item is NavItem => item !== null);
    }, [user?.role]);

    // Auto expand parent menu if child path is active
    useEffect(() => {
        const activeParent = visibleNavItems.find((item) =>
            item.children?.some(
                (sub) => location.pathname === sub.path || (sub.exact ? location.pathname === sub.path : location.pathname.startsWith(sub.path))
            )
        );
        setOpenSubmenuId(activeParent ? activeParent.id : null);
    }, [location.pathname, visibleNavItems]);

    const toggleSubmenu = (id: string) => {
        if (collapsed && onToggle) {
            onToggle();
            setOpenSubmenuId(id);
            return;
        }
        setOpenSubmenuId((prev) => (prev === id ? null : id));
    };

    return (
        <aside
            className={`fixed top-0 left-0 bottom-0 bg-white border-r border-gray-200 z-40 transition-all duration-300 flex flex-col ${collapsed ? 'w-20' : 'w-64'
                }`}
        >
            {/* Brand Header */}
            <div className="h-16 border-b border-slate-200 flex items-center justify-between px-4">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center text-white font-semibold text-xs flex-shrink-0">
                        PC
                    </div>
                    {!collapsed && (
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-slate-900 leading-tight truncate">PC Store</h2>
                            <span className="text-[11px] text-blue-600 font-medium flex items-center gap-1 truncate">
                                <ShieldCheck className="w-3 h-3 text-blue-600 shrink-0" />
                                <span className="truncate">{roleLabel}</span>
                            </span>
                        </div>
                    )}
                </div>
                <div className="w-2" />
            </div>

            {/* Navigation list */}
            <div className="flex-1 py-4 px-3 flex flex-col justify-between overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                <div className="space-y-1">
                    {visibleNavItems.map((item) => {
                        // 1-Level Item (Single Link)
                        if (!item.children && item.path) {
                            return (
                                <NavLink
                                    key={item.id}
                                    to={item.path}
                                    end={item.exact}
                                    className={({ isActive }) =>
                                        `flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium transition-colors ${isActive
                                            ? 'bg-blue-50 text-blue-600 font-semibold'
                                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                        }`
                                    }
                                >
                                    <item.icon className="w-4 h-4 flex-shrink-0" />
                                    {!collapsed && <span className="truncate">{item.label}</span>}
                                </NavLink>
                            );
                        }

                        // 2-Level Parent Item (Submenu Accordion)
                        const isOpen = openSubmenuId === item.id;
                        const isChildActive = item.children?.some(
                            (sub) => location.pathname === sub.path || (sub.exact ? location.pathname === sub.path : location.pathname.startsWith(sub.path))
                        );

                        return (
                            <div key={item.id}>
                                <button
                                    type="button"
                                    onClick={() => toggleSubmenu(item.id)}
                                    className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors ${isChildActive
                                        ? 'bg-blue-50/70 text-blue-600 font-semibold'
                                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                        }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <item.icon className="w-4 h-4 flex-shrink-0" />
                                        {!collapsed && <span className="truncate">{item.label}</span>}
                                    </div>
                                    {!collapsed && (
                                        <div className="text-gray-400">
                                            <ChevronRight
                                                className={`w-3.5 h-3.5 transition-transform duration-200 ease-in-out ${isOpen ? 'rotate-90' : ''}`}
                                            />
                                        </div>
                                    )}
                                </button>

                                {/* Submenu list */}
                                {!collapsed && (
                                    <div
                                        className={`grid transition-all duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className="pl-2 space-y-1 border-l-2 border-gray-100 ml-5 my-1">
                                                {item.children?.map((sub) => {
                                                    const SubIcon = sub.icon;
                                                    return (
                                                        <NavLink
                                                            key={sub.path}
                                                            to={sub.path}
                                                            end={sub.exact}
                                                            className={({ isActive }) =>
                                                                `flex items-center gap-2.5 px-3 py-1.5 rounded-md text-[11px] font-medium transition-colors ${isActive
                                                                    ? 'bg-blue-600 text-white font-semibold'
                                                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                                                                }`
                                                            }
                                                        >
                                                            {SubIcon && <SubIcon className="w-3.5 h-3.5 flex-shrink-0" />}
                                                            <span className="truncate">{sub.label}</span>
                                                        </NavLink>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Clickable area below nav items to toggle collapse/expand */}
                <div
                    onClick={onToggle}
                    className="flex-1 min-h-[60px] cursor-pointer rounded-md transition-colors hover:bg-slate-50/80 flex items-end justify-center pb-3 my-2"
                    title={collapsed ? 'Bấm vào đây để mở rộng Sidebar' : 'Bấm vào đây để thu gọn Sidebar'}
                >
                    <span className="text-[10px] font-semibold text-slate-300 opacity-0 hover:opacity-100 transition-opacity">
                        {collapsed ? '▶' : '◀ Click để thu gọn'}
                    </span>
                </div>
            </div>

            {/* Footer Info */}
            <div className="p-3 border-t border-slate-100 space-y-2">
                {!collapsed && (
                    <NavLink
                        to="/"
                        target="_blank"
                        className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-blue-600 hover:bg-slate-50 rounded-md transition-colors"
                    >
                        <Globe className="w-4 h-4" />
                        <span>Trang bán hàng</span>
                    </NavLink>
                )}
            </div>
        </aside>
    );
};