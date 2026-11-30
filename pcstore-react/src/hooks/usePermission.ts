import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  normalizeRole,
  hasRolePermission,
  hasAnyRolePermission,
  getDefaultRouteForRole,
  isAdminPortalRole,
  ROLE_LABELS,
  type Role,
  type Permission,
} from '../config/rbac';

export function usePermission() {
  const { user, isAuthenticated } = useAuth();

  return useMemo(() => {
    const role: Role | null = normalizeRole(user?.role);
    const roleLabel = role ? ROLE_LABELS[role] : '';
    const defaultRoute = getDefaultRouteForRole(role);

    const hasPermission = (permission: Permission): boolean => {
      if (!role) return false;
      return hasRolePermission(role, permission);
    };

    const hasAnyPermission = (permissions: Permission[]): boolean => {
      if (!role) return false;
      return hasAnyRolePermission(role, permissions);
    };

    const hasAllPermissions = (permissions: Permission[]): boolean => {
      if (!role) return false;
      return permissions.every((p) => hasRolePermission(role, p));
    };

    const isRole = (...roles: Role[]): boolean => {
      if (!role) return false;
      return roles.includes(role);
    };

    return {
      role,
      rawRole: user?.role ?? null,
      roleLabel,
      defaultRoute,
      isAuthenticated,
      isAdminPortal: isAdminPortalRole(role),
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      isRole,
    };
  }, [user?.role, isAuthenticated]);
}
