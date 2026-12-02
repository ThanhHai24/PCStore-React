import type { Product } from './product';

export type CartItemAvailabilityStatus =
  | 'AVAILABLE'
  | 'INSUFFICIENT_STOCK'
  | 'SOLD_OUT'
  | 'UNAVAILABLE';

export interface CartItem {
  product: Product;
  quantity: number;
  selectedVariant?: string;
  availabilityStatus?: CartItemAvailabilityStatus;
  availabilityMessage?: string | null;
  checkoutEligible?: boolean;
}

export interface CustomerInfo {
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  city?: string;
  ward?: string;
  district?: string;
  note?: string;
  invoiceRequired?: boolean;
}

export interface CartToastInfo {
  product: Product;
  quantity: number;
  selectedVariant?: string;
}

export interface CartContextType {
  items: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    selectedVariant?: string,
    showToastOrOptions?: boolean | { showToast?: boolean }
  ) => void;
  removeFromCart: (productId: string | number, selectedVariant?: string) => void;
  updateQuantity: (productId: string | number, quantity: number, selectedVariant?: string) => void;
  clearCart: () => void;
  refreshCart: () => Promise<CartItem[]>;
  isSyncing: boolean;
  totalItems: number;
  totalPrice: number;
  cartToast: CartToastInfo | null;
  dismissToast: () => void;
}
