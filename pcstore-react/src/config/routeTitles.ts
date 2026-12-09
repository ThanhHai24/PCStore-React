import {
  ADMIN_TITLE_SUFFIX,
  DEFAULT_STORE_TITLE,
  STORE_TITLE_SUFFIX,
  formatDocumentTitle,
} from '../hooks/useDocumentTitle';

export interface RouteTitleConfig {
  title: string;
  suffix: string | false;
}

/**
 * Bảng ánh xạ pathname -> tiêu đề mặc định cho khu vực Storefront.
 * Các trang động (Chi tiết sản phẩm, Danh mục, Tìm kiếm, Tài khoản) có thể ghi đè trực tiếp bằng `useDocumentTitle`.
 */
export const STORE_ROUTE_TITLES: Record<string, RouteTitleConfig> = {
  '/': { title: DEFAULT_STORE_TITLE, suffix: false },
  '/products': { title: 'Tất cả sản phẩm', suffix: STORE_TITLE_SUFFIX },
  '/search': { title: 'Tìm kiếm sản phẩm', suffix: STORE_TITLE_SUFFIX },
  '/product': { title: 'Chi tiết sản phẩm', suffix: STORE_TITLE_SUFFIX },
  '/compare': { title: 'So sánh sản phẩm', suffix: STORE_TITLE_SUFFIX },
  '/build-pc': { title: 'Xây dựng cấu hình PC', suffix: STORE_TITLE_SUFFIX },
  '/warranty': { title: 'Tra cứu bảo hành', suffix: STORE_TITLE_SUFFIX },
  '/warranty-lookup': { title: 'Tra cứu bảo hành', suffix: STORE_TITLE_SUFFIX },
  '/tra-cuu-bao-hanh': { title: 'Tra cứu bảo hành', suffix: STORE_TITLE_SUFFIX },
  '/bao-hanh': { title: 'Tra cứu bảo hành', suffix: STORE_TITLE_SUFFIX },
  '/cart': { title: 'Giỏ hàng', suffix: STORE_TITLE_SUFFIX },
  '/vnpay-return': { title: 'Kết quả thanh toán', suffix: STORE_TITLE_SUFFIX },
  '/payment/zalopay-return': { title: 'Kết quả thanh toán', suffix: STORE_TITLE_SUFFIX },
  '/login': { title: 'Đăng nhập', suffix: STORE_TITLE_SUFFIX },
  '/register': { title: 'Đăng ký', suffix: STORE_TITLE_SUFFIX },
  '/account': { title: 'Tài khoản', suffix: STORE_TITLE_SUFFIX },
  '/forgot-password': { title: 'Quên mật khẩu', suffix: STORE_TITLE_SUFFIX },
};

/**
 * Bảng ánh xạ pathname -> tiêu đề cho toàn bộ khu vực Quản trị (/admin/...).
 */
export const ADMIN_ROUTE_TITLES: Record<string, string> = {
  '/admin': 'Tổng quan',
  '/admin/dashboard': 'Tổng quan',
  '/admin/admin': 'Tổng quan',

  // Quản trị hệ thống
  '/admin/users': 'Quản lý tài khoản',
  '/admin/user': 'Quản lý tài khoản',
  '/admin/sales/customers': 'Quản lý khách hàng',
  '/admin/customers': 'Quản lý khách hàng',
  '/admin/logs': 'Nhật ký hệ thống',
  '/admin/system-logs': 'Nhật ký hệ thống',
  '/admin/log': 'Nhật ký hệ thống',
  '/admin/payment': 'Quản lý thanh toán',
  '/admin/payments': 'Quản lý thanh toán',

  // Quản lý danh mục & sản phẩm
  '/admin/category': 'Quản lý danh mục',
  '/admin/categories': 'Quản lý danh mục',
  '/admin/brand': 'Quản lý thương hiệu',
  '/admin/brands': 'Quản lý thương hiệu',
  '/admin/product': 'Quản lý sản phẩm',
  '/admin/products': 'Quản lý sản phẩm',
  '/admin/pcconfig': 'Quản lý cấu hình PC',
  '/admin/pc-config': 'Quản lý cấu hình PC',
  '/admin/reviews': 'Đánh giá & Bình luận',
  '/admin/review': 'Đánh giá & Bình luận',
  '/admin/comments': 'Đánh giá & Bình luận',

  // Quản lý nhập hàng
  '/admin/supplier': 'Quản lý nhà cung cấp',
  '/admin/suppliers': 'Quản lý nhà cung cấp',
  '/admin/import': 'Quản lý đơn nhập hàng',
  '/admin/imports': 'Quản lý đơn nhập hàng',
  '/admin/purchase-orders': 'Quản lý đơn nhập hàng',
  '/admin/purchase-order': 'Quản lý đơn nhập hàng',
  '/admin/import-ticket': 'Quản lý phiếu nhập hàng',
  '/admin/import-tickets': 'Quản lý phiếu nhập hàng',
  '/admin/goods-receipt': 'Quản lý phiếu nhập hàng',
  '/admin/goods-receipts': 'Quản lý phiếu nhập hàng',

  // Quản lý kho
  '/admin/warehouse/inbound': 'Quản lý nhập kho',
  '/admin/warehouse/supplier-returns': 'Quản lý hoàn trả hàng lỗi',
  '/admin/warehouse/supplier-return': 'Quản lý hoàn trả hàng lỗi',
  '/admin/supplier-returns': 'Quản lý hoàn trả hàng lỗi',
  '/admin/supplier-return': 'Quản lý hoàn trả hàng lỗi',
  '/admin/warehouse/inventory': 'Quản lý tồn kho',
  '/admin/warehouse/products': 'Quản lý tồn kho',
  '/admin/inventory': 'Quản lý tồn kho',
  '/admin/warehouse/serials': 'Quản lý Serial',
  '/admin/warehouse/serial': 'Quản lý Serial',
  '/admin/serials': 'Quản lý Serial',
  '/admin/serial': 'Quản lý Serial',
  '/admin/warehouse/packaging': 'Quản lý đóng gói hàng',
  '/admin/packaging': 'Quản lý đóng gói hàng',
  '/admin/warehouse/handover': 'Quản lý đơn bàn giao',
  '/admin/handover': 'Quản lý đơn bàn giao',

  // Quản lý bán hàng
  '/admin/sales/orders': 'Quản lý đơn hàng',
  '/admin/order': 'Quản lý đơn hàng',
  '/admin/orders': 'Quản lý đơn hàng',
  '/admin/sales/invoices': 'Quản lý hóa đơn',
  '/admin/invoices': 'Quản lý hóa đơn',
  '/admin/invoice': 'Quản lý hóa đơn',

  // Quản lý giao hàng & đổi trả
  '/admin/shipping/deliveries': 'Quản lý đơn giao hàng',
  '/admin/shipping/delivery': 'Quản lý đơn giao hàng',
  '/admin/deliveries': 'Quản lý đơn giao hàng',
  '/admin/delivery': 'Quản lý đơn giao hàng',
  '/admin/shipping/customer-returns': 'Quản lý đổi trả',

  // Quản lý bảo hành & dịch vụ kỹ thuật
  '/admin/warranty/policies': 'Quản lý chính sách bảo hành',
  '/admin/warranty/policy': 'Quản lý chính sách bảo hành',
  '/admin/warranty-policies': 'Quản lý chính sách bảo hành',
  '/admin/warranty/products': 'Quản lý bảo hành sản phẩm',
  '/admin/warranty/product': 'Quản lý bảo hành sản phẩm',
  '/admin/warranty-products': 'Quản lý bảo hành sản phẩm',
  '/admin/warranty/requests': 'Quản lý yêu cầu bảo hành',
  '/admin/warranty/request': 'Quản lý yêu cầu bảo hành',
  '/admin/warranty-requests': 'Quản lý yêu cầu bảo hành',
  '/admin/warranty/technical-handling': 'Quản lý xử lý kỹ thuật',
  '/admin/warranty/spare-parts': 'Quản lý linh kiện thay thế',
  '/admin/warranty/history': 'Lịch sử bảo hành',

  // Báo cáo bán hàng
  '/admin/reports/sales/revenue': 'Báo cáo doanh thu',
  '/admin/reports/revenue': 'Báo cáo doanh thu',
  '/admin/reports/sales/orders': 'Báo cáo tình hình đơn hàng',
  '/admin/reports/orders': 'Báo cáo tình hình đơn hàng',
  '/admin/reports/sales/structure': 'Cơ cấu doanh thu sản phẩm',
  '/admin/reports/structure': 'Cơ cấu doanh thu sản phẩm',
  '/admin/reports/sales/gross-profit': 'Báo cáo lợi nhuận gộp',
  '/admin/reports/gross-profit': 'Báo cáo lợi nhuận gộp',
  '/admin/reports/sales/trends': 'Biểu đồ xu hướng bán hàng',
  '/admin/reports/trends': 'Biểu đồ xu hướng bán hàng',
  '/admin/reports/sales/export': 'Xuất báo cáo & Thuế',
  '/admin/reports/export': 'Xuất báo cáo & Thuế',
  '/admin/reports/tax': 'Xuất báo cáo & Thuế',

  // Báo cáo tồn kho
  '/admin/reports/inventory/stock': 'Báo cáo tồn kho',
  '/admin/reports/stock': 'Báo cáo tồn kho',
  '/admin/reports/inventory/movements': 'Biến động tồn kho',
  '/admin/reports/movements': 'Biến động tồn kho',
  '/admin/reports/inventory/valuation': 'Giá trị hàng tồn kho',
  '/admin/reports/valuation': 'Giá trị hàng tồn kho',
  '/admin/reports/inventory/alerts': 'Cảnh báo tồn kho',
  '/admin/reports/alerts': 'Cảnh báo tồn kho',
  '/admin/reports/inventory/export': 'Xuất báo cáo tồn kho',

  // Phân tích hành vi khách hàng & Khai phá dữ liệu
  '/admin/analytics/customers/purchasing-behavior': 'Phân tích hành vi mua sắm',
  '/admin/analytics/customers/spending-metrics': 'Chỉ số chi tiêu khách hàng',
  '/admin/analytics/customers/shopping-habits': 'Thói quen mua sắm',
  '/admin/data-mining': 'Khai phá dữ liệu & Gợi ý',
  '/admin/mining': 'Khai phá dữ liệu & Gợi ý',
  '/admin/analytics/mining': 'Khai phá dữ liệu & Gợi ý',
};

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '').toLowerCase();
}

export function resolveRouteTitle(pathname: string): string {
  const normalized = normalizePathname(pathname);

  // 1. Khớp chính xác route Storefront
  const storeMatch = STORE_ROUTE_TITLES[normalized];
  if (storeMatch) {
    return formatDocumentTitle(storeMatch.title, { suffix: storeMatch.suffix });
  }

  // 2. Khớp chính xác route Admin
  const adminTitle = ADMIN_ROUTE_TITLES[normalized];
  if (adminTitle) {
    return formatDocumentTitle(adminTitle, { suffix: ADMIN_TITLE_SUFFIX });
  }

  // 3. Khớp route động Storefront
  if (normalized.startsWith('/category/')) {
    return formatDocumentTitle('Danh mục sản phẩm', { suffix: STORE_TITLE_SUFFIX });
  }
  if (normalized.startsWith('/product/')) {
    return formatDocumentTitle('Chi tiết sản phẩm', { suffix: STORE_TITLE_SUFFIX });
  }

  // 4. Fallback 404 (Không tìm thấy trang)
  return formatDocumentTitle('Không tìm thấy trang', { suffix: STORE_TITLE_SUFFIX });
}
