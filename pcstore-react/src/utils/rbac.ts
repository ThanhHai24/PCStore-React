export {
  ROLES,
  ROLE_LABELS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  DEFAULT_ROUTE_BY_ROLE,
  ADMIN_ROUTE_RULES,
  normalizeRole,
  isAdminPortalRole,
  getDefaultRouteForRole,
  hasRolePermission,
  hasAnyRolePermission,
  findAdminRouteRule,
  canAccessAdminPath,
  canShowInAdminMenu,
} from '../config/rbac';

export type { Role, Permission, AdminRouteRule } from '../config/rbac';
export type AdminRole = 'ADMIN' | 'MANAGER' | 'STAFF_WAREHOUSE' | 'STAFF_TECH' | 'STAFF_SALES';
