import React from 'react';
import { usePermission } from '../../hooks/usePermission';
import type { Permission, Role } from '../../config/rbac';

export interface CanProps {
  /** Một hoặc nhiều quyền; nếu truyền mảng mặc định kiểm tra hasAnyPermission (trừ khi requireAll=true) */
  perform?: Permission | Permission[];
  /** Kiểm tra theo danh sách role chuẩn (tùy chọn) */
  roles?: Role[];
  /** Khi perform là mảng, yêu cầu đủ tất cả quyền thay vì chỉ cần 1 quyền */
  requireAll?: boolean;
  /** Nội dung thay thế khi không đủ quyền */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const Can: React.FC<CanProps> = ({
  perform,
  roles,
  requireAll = false,
  fallback = null,
  children,
}) => {
  const { hasPermission, hasAnyPermission, hasAllPermissions, isRole } = usePermission();

  let allowed = true;

  if (roles && roles.length > 0) {
    allowed = allowed && isRole(...roles);
  }

  if (perform) {
    if (Array.isArray(perform)) {
      allowed = allowed && (requireAll ? hasAllPermissions(perform) : hasAnyPermission(perform));
    } else {
      allowed = allowed && hasPermission(perform);
    }
  }

  return <>{allowed ? children : fallback}</>;
};

export default Can;
