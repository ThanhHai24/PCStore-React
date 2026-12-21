import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import type { CartItemAvailabilityStatus } from '../types/cart';
import type { OrderResponse } from '../types/order';

export interface BackendCartItemResponse {
  id: number;
  productId: number;
  productCode?: string | null;
  productName?: string | null;
  productSlug?: string | null;
  productImageUrl?: string | null;
  productType?: string | null;
  productStatus?: string | null;
  quantity: number;
  savedUnitPrice: number;
  currentUnitPrice: number;
  priceChanged: boolean;
  subtotal: number;
  availableStock: number;
  availabilityStatus: CartItemAvailabilityStatus;
  checkoutEligible: boolean;
  availabilityMessage?: string | null;
  createdDate?: string | null;
  lastModifiedDate?: string | null;
}

export interface BackendCartResponse {
  id?: number | null;
  customerId: number;
  totalDistinctItems: number;
  totalQuantity: number;
  eligibleDistinctItems: number;
  eligibleQuantity: number;
  eligibleTotalAmount: number;
  hasInvalidItems: boolean;
  items: BackendCartItemResponse[];
}

export interface CartCheckoutPayload {
  recipientName: string;
  recipientPhone: string;
  address: string;
  note?: string;
  discountAmount?: number;
  paymentMethod?: 'COD' | 'ZALOPAY';
  selectedProductIds?: number[];
}

async function handleCartResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) {
    return {} as T;
  }

  const contentType = res.headers.get('content-type');
  const isJson = Boolean(
    contentType && (contentType.includes('application/json') || contentType.includes('+json'))
  );
  const data = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);

  if (!res.ok) {
    const errorMsg =
      (typeof data === 'object' && data !== null
        ? data.detail || data.message || data.error
        : typeof data === 'string' && data
        ? data
        : null) || `Lỗi xử lý giỏ hàng (${res.status})`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export const cartService = {
  async getCart(): Promise<BackendCartResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.GET, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return handleCartResponse<BackendCartResponse>(res);
  },

  async addItem(productId: number, quantity: number): Promise<BackendCartResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.ADD_ITEM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, quantity }),
    });
    return handleCartResponse<BackendCartResponse>(res);
  },

  async updateItemQuantity(productId: number, quantity: number): Promise<BackendCartResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.UPDATE_ITEM(productId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity }),
    });
    return handleCartResponse<BackendCartResponse>(res);
  },

  async removeItem(productId: number): Promise<BackendCartResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.REMOVE_ITEM(productId), {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    });
    return handleCartResponse<BackendCartResponse>(res);
  },

  async removeUnavailableItems(): Promise<BackendCartResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.REMOVE_UNAVAILABLE, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    });
    return handleCartResponse<BackendCartResponse>(res);
  },

  async clearCart(): Promise<void> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.CLEAR, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    });
    await handleCartResponse<void>(res);
  },

  async checkout(payload: CartCheckoutPayload): Promise<OrderResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.CART.CHECKOUT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return handleCartResponse<OrderResponse>(res);
  },
};

export default cartService;
