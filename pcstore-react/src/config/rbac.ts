export const ROLES = {
  ADMIN: 'ADMIN',
  STORE_MANAGER: 'STORE_MANAGER',
  WAREHOUSE_STAFF: 'WAREHOUSE_STAFF',
  SALES_STAFF: 'SALES_STAFF',
  TECH_STAFF: 'TECH_STAFF',
  CUSTOMER: 'CUSTOMER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  [ROLES.ADMIN]: 'Quản trị hệ thống',
  [ROLES.STORE_MANAGER]: 'Quản lý cửa hàng',
  [ROLES.WAREHOUSE_STAFF]: 'Nhân viên kho',
  [ROLES.SALES_STAFF]: 'Nhân viên bán hàng',
  [ROLES.TECH_STAFF]: 'Nhân viên kỹ thuật',
  [ROLES.CUSTOMER]: 'Khách hàng',
};

/**
 * Chuẩn hóa role trả về từ Backend (VD: MANAGER, STAFF_WAREHOUSE, STAFF_SALES, STAFF_TECH, ROLE_ADMIN)
 * về 6 role chuẩn của hệ thống RBAC mà không làm thay đổi dữ liệu đăng nhập gốc từ API.
 */
const BACKEND_ROLE_MAP: Record<string, Role> = {
  ADMIN: ROLES.ADMIN,
  ROLE_ADMIN: ROLES.ADMIN,

  STORE_MANAGER: ROLES.STORE_MANAGER,
  ROLE_STORE_MANAGER: ROLES.STORE_MANAGER,
  MANAGER: ROLES.STORE_MANAGER,
  ROLE_MANAGER: ROLES.STORE_MANAGER,

  WAREHOUSE_STAFF: ROLES.WAREHOUSE_STAFF,
  ROLE_WAREHOUSE_STAFF: ROLES.WAREHOUSE_STAFF,
  STAFF_WAREHOUSE: ROLES.WAREHOUSE_STAFF,
  ROLE_STAFF_WAREHOUSE: ROLES.WAREHOUSE_STAFF,

  SALES_STAFF: ROLES.SALES_STAFF,
  ROLE_SALES_STAFF: ROLES.SALES_STAFF,
  STAFF_SALES: ROLES.SALES_STAFF,
  ROLE_STAFF_SALES: ROLES.SALES_STAFF,

  TECH_STAFF: ROLES.TECH_STAFF,
  ROLE_TECH_STAFF: ROLES.TECH_STAFF,
  STAFF_TECH: ROLES.TECH_STAFF,
  ROLE_STAFF_TECH: ROLES.TECH_STAFF,

  CUSTOMER: ROLES.CUSTOMER,
  ROLE_CUSTOMER: ROLES.CUSTOMER,
};

export function normalizeRole(rawRole?: string | null): Role | null {
  if (!rawRole) return null;
  const cleaned = String(rawRole).trim().toUpperCase();
  if (BACKEND_ROLE_MAP[cleaned]) {
    return BACKEND_ROLE_MAP[cleaned];
  }
  const withoutPrefix = cleaned.replace(/^ROLE_/, '');
  return BACKEND_ROLE_MAP[withoutPrefix] ?? null;
}

export function isAdminPortalRole(rawRole?: string | null): boolean {
  const role = normalizeRole(rawRole);
  return role !== null && role !== ROLES.CUSTOMER;
}

export const PERMISSIONS = {
  // Dashboard
  DASHBOARD_VIEW: 'DASHBOARD:VIEW',

  // 1. System & Admin
  ACCOUNTS_VIEW: 'ACCOUNTS:VIEW',
  ACCOUNTS_CREATE: 'ACCOUNTS:CREATE',
  ACCOUNTS_EDIT: 'ACCOUNTS:EDIT',
  ACCOUNTS_DELETE: 'ACCOUNTS:DELETE',
  ACCOUNTS_STATUS: 'ACCOUNTS:STATUS',
  ACCOUNTS_CHANGE_ROLE: 'ACCOUNTS:CHANGE_ROLE',

  PAYMENT_METHODS_VIEW: 'PAYMENT_METHODS:VIEW',
  PAYMENT_METHODS_CREATE: 'PAYMENT_METHODS:CREATE',
  PAYMENT_METHODS_EDIT: 'PAYMENT_METHODS:EDIT',

  SYSTEM_LOGS_VIEW: 'SYSTEM_LOGS:VIEW',

  // 2. Master Data (Catalog & Products)
  CATEGORIES_VIEW: 'CATEGORIES:VIEW',
  CATEGORIES_CREATE: 'CATEGORIES:CREATE',
  CATEGORIES_EDIT: 'CATEGORIES:EDIT',
  CATEGORIES_DELETE: 'CATEGORIES:DELETE',
  CATEGORIES_STATUS: 'CATEGORIES:STATUS',

  BRANDS_VIEW: 'BRANDS:VIEW',
  BRANDS_CREATE: 'BRANDS:CREATE',
  BRANDS_EDIT: 'BRANDS:EDIT',
  BRANDS_DELETE: 'BRANDS:DELETE',
  BRANDS_STATUS: 'BRANDS:STATUS',

  PRODUCTS_VIEW: 'PRODUCTS:VIEW',
  PRODUCTS_CREATE: 'PRODUCTS:CREATE',
  PRODUCTS_EDIT: 'PRODUCTS:EDIT',
  PRODUCTS_DELETE: 'PRODUCTS:DELETE',
  PRODUCTS_STATUS: 'PRODUCTS:STATUS',

  PC_BUILDS_VIEW: 'PC_BUILDS:VIEW',
  PC_BUILDS_CREATE: 'PC_BUILDS:CREATE',
  PC_BUILDS_EDIT: 'PC_BUILDS:EDIT',
  PC_BUILDS_DELETE: 'PC_BUILDS:DELETE',
  PC_BUILDS_STATUS: 'PC_BUILDS:STATUS',

  SUPPLIERS_VIEW: 'SUPPLIERS:VIEW',
  SUPPLIERS_CREATE: 'SUPPLIERS:CREATE',
  SUPPLIERS_EDIT: 'SUPPLIERS:EDIT',
  SUPPLIERS_DELETE: 'SUPPLIERS:DELETE',
  SUPPLIERS_STATUS: 'SUPPLIERS:STATUS',

  REVIEWS_VIEW: 'REVIEWS:VIEW',
  REVIEWS_REPLY: 'REVIEWS:REPLY',

  // 3. Procurement & Warehouse
  PURCHASE_ORDERS_VIEW: 'PURCHASE_ORDERS:VIEW',
  PURCHASE_ORDERS_CREATE: 'PURCHASE_ORDERS:CREATE',
  PURCHASE_ORDERS_EDIT: 'PURCHASE_ORDERS:EDIT',
  PURCHASE_ORDERS_DELETE: 'PURCHASE_ORDERS:DELETE',
  PURCHASE_ORDERS_STATUS: 'PURCHASE_ORDERS:STATUS',

  RECEIPTS_VIEW: 'RECEIPTS:VIEW',
  RECEIPTS_CREATE: 'RECEIPTS:CREATE',
  RECEIPTS_EDIT: 'RECEIPTS:EDIT',
  RECEIPTS_DELETE: 'RECEIPTS:DELETE',

  WAREHOUSE_IMPORTS_VIEW: 'WAREHOUSE_IMPORTS:VIEW',

  SUPPLIER_RETURNS_VIEW: 'SUPPLIER_RETURNS:VIEW',
  SUPPLIER_RETURNS_CREATE: 'SUPPLIER_RETURNS:CREATE',
  SUPPLIER_RETURNS_EDIT: 'SUPPLIER_RETURNS:EDIT',
  SUPPLIER_RETURNS_DELETE: 'SUPPLIER_RETURNS:DELETE',
  SUPPLIER_RETURNS_STATUS: 'SUPPLIER_RETURNS:STATUS',

  INVENTORY_VIEW: 'INVENTORY:VIEW',
  INVENTORY_EXPORT: 'INVENTORY:EXPORT',

  SERIALS_VIEW: 'SERIALS:VIEW',

  PACKAGING_VIEW: 'PACKAGING:VIEW',
  PACKAGING_STATUS: 'PACKAGING:STATUS',

  HANDOVERS_VIEW: 'HANDOVERS:VIEW',
  HANDOVERS_CREATE: 'HANDOVERS:CREATE',
  HANDOVERS_EDIT: 'HANDOVERS:EDIT',
  HANDOVERS_STATUS: 'HANDOVERS:STATUS',

  // Legacy Deliveries (hiddenInMenu: true)
  DELIVERIES_VIEW: 'DELIVERIES:VIEW',

  // 4. Sales, Invoices, Customers & Returns
  ORDERS_VIEW: 'ORDERS:VIEW',
  ORDERS_CREATE: 'ORDERS:CREATE',
  ORDERS_EDIT: 'ORDERS:EDIT',
  ORDERS_CONFIRM: 'ORDERS:CONFIRM',

  INVOICES_VIEW: 'INVOICES:VIEW',
  INVOICES_RECORD_PAYMENT: 'INVOICES:RECORD_PAYMENT',

  CUSTOMERS_VIEW: 'CUSTOMERS:VIEW',
  CUSTOMERS_CREATE: 'CUSTOMERS:CREATE',

  CUSTOMER_RETURNS_VIEW: 'CUSTOMER_RETURNS:VIEW',
  CUSTOMER_RETURNS_CONFIRM: 'CUSTOMER_RETURNS:CONFIRM',

  // 5. Warranty & Technical Processing
  WARRANTY_POLICIES_VIEW: 'WARRANTY_POLICIES:VIEW',
  WARRANTY_POLICIES_CREATE: 'WARRANTY_POLICIES:CREATE',
  WARRANTY_POLICIES_EDIT: 'WARRANTY_POLICIES:EDIT',
  WARRANTY_POLICIES_STATUS: 'WARRANTY_POLICIES:STATUS',

  PRODUCT_WARRANTY_VIEW: 'PRODUCT_WARRANTY:VIEW',
  PRODUCT_WARRANTY_ACTIVATE: 'PRODUCT_WARRANTY:ACTIVATE',

  WARRANTY_REQUESTS_VIEW: 'WARRANTY_REQUESTS:VIEW',
  WARRANTY_REQUESTS_CONFIRM: 'WARRANTY_REQUESTS:CONFIRM',

  TECHNICAL_PROCESSING_VIEW: 'TECHNICAL_PROCESSING:VIEW',
  TECHNICAL_PROCESSING_CONFIRM: 'TECHNICAL_PROCESSING:CONFIRM',

  REPLACEMENT_PARTS_VIEW: 'REPLACEMENT_PARTS:VIEW',
  REPLACEMENT_PARTS_REQUEST: 'REPLACEMENT_PARTS:REQUEST',

  WARRANTY_HISTORY_VIEW: 'WARRANTY_HISTORY:VIEW',

  // 6. Reports & Analytics
  SALES_REPORTS_VIEW: 'SALES_REPORTS:VIEW',
  SALES_REPORTS_EXPORT: 'SALES_REPORTS:EXPORT',

  INVENTORY_REPORTS_VIEW: 'INVENTORY_REPORTS:VIEW',
  INVENTORY_REPORTS_EXPORT: 'INVENTORY_REPORTS:EXPORT',

  CUSTOMER_ANALYTICS_VIEW: 'CUSTOMER_ANALYTICS:VIEW',

  DEMAND_FORECAST_VIEW: 'DEMAND_FORECAST:VIEW',
  DEMAND_FORECAST_RUN: 'DEMAND_FORECAST:RUN',

  DATA_MINING_VIEW: 'DATA_MINING:VIEW',
  DATA_MINING_RUN: 'DATA_MINING:RUN',

  // 7. Storefront
  STOREFRONT_ACCESS: 'STOREFRONT:ACCESS',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Cờ tạm thời cấp toàn quyền cho ADMIN để thuận tiện kiểm thử/vận hành.
 * Đổi về `false` để áp dụng lại ma trận quyền tách biệt chặt chẽ giữa ADMIN và các role khác.
 */
export const ADMIN_FULL_ACCESS_TEMP = true;

const STRICT_ADMIN_PERMISSIONS: Permission[] = [
  PERMISSIONS.DASHBOARD_VIEW,

  // Quản trị & Cấu hình hệ thống (Độc quyền)
  PERMISSIONS.ACCOUNTS_VIEW,
  PERMISSIONS.ACCOUNTS_CREATE,
  PERMISSIONS.ACCOUNTS_EDIT,
  PERMISSIONS.ACCOUNTS_DELETE,
  PERMISSIONS.ACCOUNTS_STATUS,
  PERMISSIONS.ACCOUNTS_CHANGE_ROLE,

  PERMISSIONS.PAYMENT_METHODS_VIEW,
  PERMISSIONS.PAYMENT_METHODS_CREATE,
  PERMISSIONS.PAYMENT_METHODS_EDIT,

  PERMISSIONS.SYSTEM_LOGS_VIEW,

  // Dữ liệu danh mục gốc (Master Data - Độc quyền)
  PERMISSIONS.CATEGORIES_VIEW,
  PERMISSIONS.CATEGORIES_CREATE,
  PERMISSIONS.CATEGORIES_EDIT,
  PERMISSIONS.CATEGORIES_DELETE,
  PERMISSIONS.CATEGORIES_STATUS,

  PERMISSIONS.BRANDS_VIEW,
  PERMISSIONS.BRANDS_CREATE,
  PERMISSIONS.BRANDS_EDIT,
  PERMISSIONS.BRANDS_DELETE,
  PERMISSIONS.BRANDS_STATUS,

  PERMISSIONS.PRODUCTS_VIEW,
  PERMISSIONS.PRODUCTS_CREATE,
  PERMISSIONS.PRODUCTS_EDIT,
  PERMISSIONS.PRODUCTS_DELETE,
  PERMISSIONS.PRODUCTS_STATUS,

  PERMISSIONS.PC_BUILDS_VIEW,
  PERMISSIONS.PC_BUILDS_CREATE,
  PERMISSIONS.PC_BUILDS_EDIT,
  PERMISSIONS.PC_BUILDS_DELETE,
  PERMISSIONS.PC_BUILDS_STATUS,

  PERMISSIONS.SUPPLIERS_VIEW,
  PERMISSIONS.SUPPLIERS_CREATE,
  PERMISSIONS.SUPPLIERS_EDIT,
  PERMISSIONS.SUPPLIERS_DELETE,
  PERMISSIONS.SUPPLIERS_STATUS,

  // Bảo hành (Cấu hình & Kích hoạt)
  PERMISSIONS.WARRANTY_POLICIES_VIEW,
  PERMISSIONS.WARRANTY_POLICIES_CREATE,
  PERMISSIONS.WARRANTY_POLICIES_EDIT,
  PERMISSIONS.WARRANTY_POLICIES_STATUS,

  PERMISSIONS.PRODUCT_WARRANTY_VIEW,
  PERMISSIONS.PRODUCT_WARRANTY_ACTIVATE,

  // Đánh giá sản phẩm (tránh mồ côi trang)
  PERMISSIONS.REVIEWS_VIEW,
  PERMISSIONS.REVIEWS_REPLY,

  // Khai phá dữ liệu & Mô hình gợi ý
  PERMISSIONS.DATA_MINING_VIEW,
  PERMISSIONS.DATA_MINING_RUN,

  PERMISSIONS.STOREFRONT_ACCESS,
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [ROLES.ADMIN]: ADMIN_FULL_ACCESS_TEMP
    ? (Object.values(PERMISSIONS) as Permission[])
    : STRICT_ADMIN_PERMISSIONS,

  [ROLES.STORE_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,

    // Báo cáo - Phân tích (Độc quyền phân tích)
    PERMISSIONS.SALES_REPORTS_VIEW,
    PERMISSIONS.SALES_REPORTS_EXPORT,
    PERMISSIONS.INVENTORY_REPORTS_VIEW,
    PERMISSIONS.INVENTORY_REPORTS_EXPORT,
    PERMISSIONS.CUSTOMER_ANALYTICS_VIEW,
    PERMISSIONS.DEMAND_FORECAST_VIEW,
    PERMISSIONS.DEMAND_FORECAST_RUN,
    PERMISSIONS.DATA_MINING_VIEW,
    PERMISSIONS.DATA_MINING_RUN,

    // Giám sát Nhập hàng, Kho vận, Tài chính & Lịch sử bảo hành
    PERMISSIONS.PURCHASE_ORDERS_VIEW,
    PERMISSIONS.PURCHASE_ORDERS_CREATE,
    PERMISSIONS.PURCHASE_ORDERS_EDIT,
    PERMISSIONS.PURCHASE_ORDERS_DELETE,
    PERMISSIONS.PURCHASE_ORDERS_STATUS,

    PERMISSIONS.RECEIPTS_VIEW,
    PERMISSIONS.RECEIPTS_CREATE,
    PERMISSIONS.RECEIPTS_EDIT,
    PERMISSIONS.RECEIPTS_DELETE,

    PERMISSIONS.WAREHOUSE_IMPORTS_VIEW,

    PERMISSIONS.SUPPLIER_RETURNS_VIEW,
    PERMISSIONS.SUPPLIER_RETURNS_CREATE,
    PERMISSIONS.SUPPLIER_RETURNS_EDIT,
    PERMISSIONS.SUPPLIER_RETURNS_DELETE,
    PERMISSIONS.SUPPLIER_RETURNS_STATUS,

    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_EXPORT,

    PERMISSIONS.SERIALS_VIEW,

    PERMISSIONS.HANDOVERS_VIEW,
    PERMISSIONS.HANDOVERS_CREATE,
    PERMISSIONS.HANDOVERS_EDIT,
    PERMISSIONS.HANDOVERS_STATUS,

    PERMISSIONS.INVOICES_VIEW,
    PERMISSIONS.INVOICES_RECORD_PAYMENT,

    PERMISSIONS.WARRANTY_HISTORY_VIEW,

    // Dùng chung: xem thông tin phương thức thanh toán
    PERMISSIONS.PAYMENT_METHODS_VIEW,
    PERMISSIONS.STOREFRONT_ACCESS,
  ],

  [ROLES.WAREHOUSE_STAFF]: [
    // Đơn nhập hàng: Chỉ xem (Ẩn Thêm, Sửa, Xóa, Đổi trạng thái)
    PERMISSIONS.PURCHASE_ORDERS_VIEW,

    // Phiếu nhập hàng: Toàn quyền
    PERMISSIONS.RECEIPTS_VIEW,
    PERMISSIONS.RECEIPTS_CREATE,
    PERMISSIONS.RECEIPTS_EDIT,
    PERMISSIONS.RECEIPTS_DELETE,

    // Nhập kho: Xem
    PERMISSIONS.WAREHOUSE_IMPORTS_VIEW,

    // Sản phẩm trong kho: Chỉ xem (Ẩn Xuất Excel)
    PERMISSIONS.INVENTORY_VIEW,

    // Serial sản phẩm: Xem
    PERMISSIONS.SERIALS_VIEW,

    // Đóng gói: Xem & Đổi trạng thái
    PERMISSIONS.PACKAGING_VIEW,
    PERMISSIONS.PACKAGING_STATUS,

    // Bàn giao ĐVVC: Xem, Tạo bàn giao & Đổi trạng thái
    PERMISSIONS.HANDOVERS_VIEW,
    PERMISSIONS.HANDOVERS_CREATE,
    PERMISSIONS.HANDOVERS_STATUS,

    // Linh kiện thay thế: Xem & Yêu cầu
    PERMISSIONS.REPLACEMENT_PARTS_VIEW,
    PERMISSIONS.REPLACEMENT_PARTS_REQUEST,

    // Dùng chung: xem thông tin phương thức thanh toán
    PERMISSIONS.PAYMENT_METHODS_VIEW,
    PERMISSIONS.STOREFRONT_ACCESS,
  ],

  [ROLES.SALES_STAFF]: [
    // Đơn hàng: Toàn quyền
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_EDIT,
    PERMISSIONS.ORDERS_CONFIRM,

    // Thanh toán & Hóa đơn
    PERMISSIONS.INVOICES_VIEW,
    PERMISSIONS.INVOICES_RECORD_PAYMENT,

    // Khách hàng: Xem, chi tiết, lịch sử mua hàng, tạo mới tài khoản KH
    PERMISSIONS.CUSTOMERS_VIEW,
    PERMISSIONS.CUSTOMERS_CREATE,

    // Bảo hành sản phẩm: Chỉ tra cứu (Ẩn kích hoạt)
    PERMISSIONS.PRODUCT_WARRANTY_VIEW,

    // Phiếu yêu cầu bảo hành: Xem & Xác nhận
    PERMISSIONS.WARRANTY_REQUESTS_VIEW,
    PERMISSIONS.WARRANTY_REQUESTS_CONFIRM,

    // Lịch sử bảo hành sửa chữa: Xem
    PERMISSIONS.WARRANTY_HISTORY_VIEW,

    // Đổi trả hàng từ khách: Xem & Xác nhận
    PERMISSIONS.CUSTOMER_RETURNS_VIEW,
    PERMISSIONS.CUSTOMER_RETURNS_CONFIRM,

    // Tương tác sản phẩm bày bán (Reviews)
    PERMISSIONS.REVIEWS_VIEW,
    PERMISSIONS.REVIEWS_REPLY,

    // Dùng chung: xem thông tin phương thức thanh toán
    PERMISSIONS.PAYMENT_METHODS_VIEW,
    PERMISSIONS.STOREFRONT_ACCESS,
  ],

  [ROLES.TECH_STAFF]: [
    // Bảo hành sản phẩm: Tra cứu & Kích hoạt
    PERMISSIONS.PRODUCT_WARRANTY_VIEW,
    PERMISSIONS.PRODUCT_WARRANTY_ACTIVATE,

    // Thông tin xử lý kỹ thuật: Xem & Xác nhận
    PERMISSIONS.TECHNICAL_PROCESSING_VIEW,
    PERMISSIONS.TECHNICAL_PROCESSING_CONFIRM,

    // Linh kiện thay thế: Xem & Yêu cầu
    PERMISSIONS.REPLACEMENT_PARTS_VIEW,
    PERMISSIONS.REPLACEMENT_PARTS_REQUEST,

    // Lịch sử bảo hành sửa chữa: Xem
    PERMISSIONS.WARRANTY_HISTORY_VIEW,

    // Dùng chung: xem thông tin phương thức thanh toán
    PERMISSIONS.PAYMENT_METHODS_VIEW,
    PERMISSIONS.STOREFRONT_ACCESS,
  ],

  [ROLES.CUSTOMER]: [
    PERMISSIONS.PAYMENT_METHODS_VIEW,
    PERMISSIONS.STOREFRONT_ACCESS,
  ],
};

export const DEFAULT_ROUTE_BY_ROLE: Record<Role, string> = {
  [ROLES.ADMIN]: '/admin',
  [ROLES.STORE_MANAGER]: '/admin',
  [ROLES.WAREHOUSE_STAFF]: '/admin/warehouse/inventory',
  [ROLES.SALES_STAFF]: '/admin/sales/orders',
  [ROLES.TECH_STAFF]: '/admin/warranty/technical-handling',
  [ROLES.CUSTOMER]: '/',
};

export function getDefaultRouteForRole(rawRole?: string | null): string {
  const role = normalizeRole(rawRole);
  if (!role) return '/login';
  return DEFAULT_ROUTE_BY_ROLE[role];
}

export function hasRolePermission(rawRole: string | undefined | null, permission: Permission): boolean {
  const role = normalizeRole(rawRole);
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAnyRolePermission(rawRole: string | undefined | null, permissions: Permission[]): boolean {
  if (permissions.length === 0) return true;
  const role = normalizeRole(rawRole);
  if (!role) return false;
  const granted = ROLE_PERMISSIONS[role];
  return permissions.some((p) => granted.includes(p));
}

export interface AdminRouteRule {
  prefixes: string[];
  permission: Permission;
  /** Ẩn khỏi Sidebar nhưng vẫn giữ nguyên file và route trong codebase */
  hiddenInMenu?: boolean;
  /** Nếu đặt, chỉ hiển thị mục này trên Admin Sidebar cho role có quyền này */
  menuPermission?: Permission;
}

export const ADMIN_ROUTE_RULES: AdminRouteRule[] = [
  // Dashboard
  {
    prefixes: ['/admin', '/admin/dashboard', '/admin/admin'],
    permission: PERMISSIONS.DASHBOARD_VIEW,
  },

  // System Administration
  {
    prefixes: ['/admin/users', '/admin/user'],
    permission: PERMISSIONS.ACCOUNTS_VIEW,
  },
  {
    prefixes: ['/admin/payment', '/admin/payments'],
    permission: PERMISSIONS.PAYMENT_METHODS_VIEW,
    menuPermission: PERMISSIONS.PAYMENT_METHODS_EDIT,
  },
  {
    prefixes: ['/admin/logs', '/admin/system-logs', '/admin/log'],
    permission: PERMISSIONS.SYSTEM_LOGS_VIEW,
  },

  // Master Data
  {
    prefixes: ['/admin/category', '/admin/categories'],
    permission: PERMISSIONS.CATEGORIES_VIEW,
  },
  {
    prefixes: ['/admin/brand', '/admin/brands'],
    permission: PERMISSIONS.BRANDS_VIEW,
  },
  {
    prefixes: ['/admin/product', '/admin/products'],
    permission: PERMISSIONS.PRODUCTS_VIEW,
  },
  {
    prefixes: ['/admin/pcconfig', '/admin/pc-config'],
    permission: PERMISSIONS.PC_BUILDS_VIEW,
  },
  {
    prefixes: ['/admin/reviews', '/admin/review', '/admin/comments'],
    permission: PERMISSIONS.REVIEWS_VIEW,
  },
  {
    prefixes: ['/admin/supplier', '/admin/suppliers'],
    permission: PERMISSIONS.SUPPLIERS_VIEW,
  },

  // Procurement
  {
    prefixes: ['/admin/import', '/admin/imports', '/admin/purchase-order', '/admin/purchase-orders'],
    permission: PERMISSIONS.PURCHASE_ORDERS_VIEW,
  },
  {
    prefixes: ['/admin/import-ticket', '/admin/import-tickets', '/admin/goods-receipt', '/admin/goods-receipts'],
    permission: PERMISSIONS.RECEIPTS_VIEW,
  },

  // Warehouse
  {
    prefixes: ['/admin/warehouse/inbound'],
    permission: PERMISSIONS.WAREHOUSE_IMPORTS_VIEW,
  },
  {
    prefixes: [
      '/admin/warehouse/supplier-returns',
      '/admin/warehouse/supplier-return',
      '/admin/supplier-returns',
      '/admin/supplier-return',
    ],
    permission: PERMISSIONS.SUPPLIER_RETURNS_VIEW,
  },
  {
    prefixes: ['/admin/warehouse/inventory', '/admin/warehouse/products', '/admin/inventory'],
    permission: PERMISSIONS.INVENTORY_VIEW,
  },
  {
    prefixes: ['/admin/warehouse/serials', '/admin/warehouse/serial', '/admin/serials', '/admin/serial'],
    permission: PERMISSIONS.SERIALS_VIEW,
  },
  {
    prefixes: ['/admin/warehouse/packaging', '/admin/packaging'],
    permission: PERMISSIONS.PACKAGING_VIEW,
  },
  {
    prefixes: ['/admin/warehouse/handover', '/admin/handover'],
    permission: PERMISSIONS.HANDOVERS_VIEW,
  },

  // Sales
  {
    prefixes: ['/admin/sales/orders', '/admin/order', '/admin/orders'],
    permission: PERMISSIONS.ORDERS_VIEW,
  },
  {
    prefixes: ['/admin/sales/invoices', '/admin/invoices', '/admin/invoice'],
    permission: PERMISSIONS.INVOICES_VIEW,
  },
  {
    prefixes: ['/admin/sales/customers', '/admin/customers'],
    permission: PERMISSIONS.CUSTOMERS_VIEW,
  },

  // Shipping & Returns
  {
    prefixes: ['/admin/shipping/deliveries', '/admin/shipping/delivery', '/admin/deliveries', '/admin/delivery'],
    permission: PERMISSIONS.DELIVERIES_VIEW,
    hiddenInMenu: true,
  },
  {
    prefixes: ['/admin/shipping/customer-returns'],
    permission: PERMISSIONS.CUSTOMER_RETURNS_VIEW,
  },

  // Warranty & Technical
  {
    prefixes: ['/admin/warranty/policies', '/admin/warranty/policy', '/admin/warranty-policies'],
    permission: PERMISSIONS.WARRANTY_POLICIES_VIEW,
  },
  {
    prefixes: ['/admin/warranty/products', '/admin/warranty/product', '/admin/warranty-products'],
    permission: PERMISSIONS.PRODUCT_WARRANTY_VIEW,
  },
  {
    prefixes: ['/admin/warranty/requests', '/admin/warranty/request', '/admin/warranty-requests'],
    permission: PERMISSIONS.WARRANTY_REQUESTS_VIEW,
  },
  {
    prefixes: ['/admin/warranty/technical-handling'],
    permission: PERMISSIONS.TECHNICAL_PROCESSING_VIEW,
  },
  {
    prefixes: ['/admin/warranty/spare-parts'],
    permission: PERMISSIONS.REPLACEMENT_PARTS_VIEW,
  },
  {
    prefixes: ['/admin/warranty/history'],
    permission: PERMISSIONS.WARRANTY_HISTORY_VIEW,
  },

  // Reports & Analytics
  {
    prefixes: [
      '/admin/reports/sales',
      '/admin/reports/revenue',
      '/admin/reports/orders',
      '/admin/reports/structure',
      '/admin/reports/gross-profit',
      '/admin/reports/trends',
      '/admin/reports/export',
      '/admin/reports/tax',
    ],
    permission: PERMISSIONS.SALES_REPORTS_VIEW,
  },
  {
    prefixes: [
      '/admin/reports/inventory',
      '/admin/reports/stock',
      '/admin/reports/movements',
      '/admin/reports/valuation',
      '/admin/reports/alerts',
    ],
    permission: PERMISSIONS.INVENTORY_REPORTS_VIEW,
  },
  {
    prefixes: ['/admin/analytics/customers'],
    permission: PERMISSIONS.CUSTOMER_ANALYTICS_VIEW,
  },
  {
    prefixes: ['/admin/analytics/demand-forecast', '/admin/demand-forecast'],
    permission: PERMISSIONS.DEMAND_FORECAST_VIEW,
  },
  {
    prefixes: ['/admin/data-mining', '/admin/mining', '/admin/analytics/mining'],
    permission: PERMISSIONS.DATA_MINING_VIEW,
  },
];

function normalizePath(pathname: string): string {
  return pathname.toLowerCase().replace(/\/+$/, '') || '/admin';
}

export function findAdminRouteRule(pathname: string): AdminRouteRule | undefined {
  const normalized = normalizePath(pathname);

  // Exact match for root /admin first so it doesn't swallow subpaths
  if (normalized === '/admin' || normalized === '/admin/dashboard' || normalized === '/admin/admin') {
    return ADMIN_ROUTE_RULES[0];
  }

  return ADMIN_ROUTE_RULES.slice(1).find((rule) =>
    rule.prefixes.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))
  );
}

export function canAccessAdminPath(rawRole: string | undefined | null, pathname: string): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === ROLES.CUSTOMER) return false;

  const rule = findAdminRouteRule(pathname);
  if (!rule) return false;

  return hasRolePermission(role, rule.permission);
}

export function canShowInAdminMenu(rawRole: string | undefined | null, pathname: string): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === ROLES.CUSTOMER) return false;

  const rule = findAdminRouteRule(pathname);
  if (!rule || rule.hiddenInMenu) return false;

  const requiredPerm = rule.menuPermission ?? rule.permission;
  return hasRolePermission(role, requiredPerm);
}
