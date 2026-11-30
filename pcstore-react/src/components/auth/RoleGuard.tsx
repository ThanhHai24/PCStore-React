import React from 'react';
import { Navigate, Link, useLocation } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  normalizeRole,
  canAccessAdminPath,
  hasRolePermission,
  hasAnyRolePermission,
  getDefaultRouteForRole,
  ROLES,
  ROLE_LABELS,
  type Permission,
  type Role,
} from '../../config/rbac';

export interface RoleGuardProps {
  /** Quyền cụ thể cần kiểm tra (nếu bỏ trống sẽ tự kiểm tra theo pathname hiện tại) */
  permission?: Permission | Permission[];
  /** Danh sách role được phép (tùy chọn) */
  allowedRoles?: Role[];
  /**
   * Hành vi khi đã đăng nhập nhưng không có quyền:
   * - 'forbidden' (mặc định): hiển thị màn hình 403 chuẩn design-taste-frontend
   * - 'redirect': điều hướng mượt về trang mặc định của role
   */
  unauthorizedBehavior?: 'forbidden' | 'redirect';
  children: React.ReactNode;
}

export const ForbiddenView: React.FC<{
  roleLabel?: string;
  rawRole?: string;
  defaultRoute: string;
  pathname: string;
}> = ({ roleLabel, rawRole, defaultRoute, pathname }) => {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-10 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-md p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-md bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-red-600 tabular-nums">
                403 Forbidden
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-slate-900 leading-tight">
              Không có quyền truy cập
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tài khoản của bạn hiện không được phân quyền để truy cập trang này.
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Vai trò hiện tại</span>
            <span className="font-semibold text-slate-800">
              {roleLabel || rawRole || 'Không xác định'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Đường dẫn yêu cầu</span>
            <span className="font-mono text-slate-700 truncate max-w-[220px]" title={pathname}>
              {pathname}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Trang chủ</span>
          </Link>
          <Link
            to={defaultRoute}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về trang chính của bạn</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export const RoleGuard: React.FC<RoleGuardProps> = ({
  permission,
  allowedRoles,
  unauthorizedBehavior = 'forbidden',
  children,
}) => {
  const { user, token, refreshToken } = useAuth();
  const location = useLocation();

  // 1. Chưa đăng nhập -> đẩy về /login
  if (!token && !refreshToken) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // Đang khôi phục phiên từ refresh token
  if (!user) {
    return null;
  }

  const normalizedRole = normalizeRole(user.role);

  // 2. Khách hàng tuyệt đối không được vào /admin/*
  if (normalizedRole === ROLES.CUSTOMER && location.pathname.toLowerCase().startsWith('/admin')) {
    return <Navigate to="/" replace />;
  }

  // 3. Kiểm tra quyền
  let isAuthorized = true;

  if (allowedRoles && allowedRoles.length > 0) {
    isAuthorized = isAuthorized && normalizedRole !== null && allowedRoles.includes(normalizedRole);
  }

  if (permission) {
    if (Array.isArray(permission)) {
      isAuthorized = isAuthorized && hasAnyRolePermission(normalizedRole, permission);
    } else {
      isAuthorized = isAuthorized && hasRolePermission(normalizedRole, permission);
    }
  } else if (!allowedRoles) {
    isAuthorized = canAccessAdminPath(normalizedRole, location.pathname);
  }

  if (!isAuthorized) {
    const defaultRoute = getDefaultRouteForRole(normalizedRole);

    // Nếu nhân viên vào đúng /admin (root dashboard) mà không có quyền Dashboard -> điều hướng mượt về trang nghiệp vụ chính
    const normalizedPath = location.pathname.toLowerCase().replace(/\/+$/, '') || '/admin';
    const isRootDashboard =
      normalizedPath === '/admin' ||
      normalizedPath === '/admin/dashboard' ||
      normalizedPath === '/admin/admin';

    if (unauthorizedBehavior === 'redirect' || (isRootDashboard && defaultRoute !== normalizedPath)) {
      return <Navigate to={defaultRoute} replace />;
    }

    return (
      <ForbiddenView
        roleLabel={normalizedRole ? ROLE_LABELS[normalizedRole] : undefined}
        rawRole={user.role}
        defaultRoute={defaultRoute}
        pathname={location.pathname}
      />
    );
  }

  return <>{children}</>;
};

export default RoleGuard;
