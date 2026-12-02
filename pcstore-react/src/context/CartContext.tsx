import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ShoppingBag, X } from 'lucide-react';
import type { CartItem, CartContextType, CartToastInfo } from '../types/cart';
import type { Product } from '../types/product';
import { useAuth } from './AuthContext';
import { cartService, type BackendCartItemResponse, type BackendCartResponse } from '../services/cartService';
import { productService } from '../services/productService';
import defaultPcImg from '../assets/images/products/pc.jpg';

const CART_STORAGE_KEY = 'pcstore_cart_items';

const CartContext = createContext<CartContextType | undefined>(undefined);

function mapBackendCartItem(
  bi: BackendCartItemResponse,
  existingVariants: Map<string, string | undefined>
): CartItem {
  const firstImg = bi.productImageUrl?.split(/[;,\n]/)[0]?.trim();
  const image = firstImg && !firstImg.includes('example.com') ? firstImg : defaultPcImg;
  const priceNum = Number(bi.currentUnitPrice || bi.savedUnitPrice || 0);
  const availableStock = Math.max(0, Number(bi.availableStock ?? 0));
  const inStock = bi.availabilityStatus !== 'SOLD_OUT' && bi.availabilityStatus !== 'UNAVAILABLE' && availableStock > 0;

  const product: Product = {
    id: String(bi.productId),
    title: bi.productName || `Sản phẩm #${bi.productId}`,
    images: [image],
    price: priceNum > 0 ? `${priceNum.toLocaleString('vi-VN')}đ` : 'Liên hệ',
    numericPrice: priceNum,
    inStock,
    stockQuantity: availableStock,
    warrantyInfo: 'Chính hãng',
    rating: 5,
    reviewCount: 0,
    viewCount: 0,
    commentCount: 0,
    purchaseCount: 0,
    promotions: [],
    specsTable: [],
  };

  return {
    product,
    quantity: Math.max(1, Number(bi.quantity) || 1),
    selectedVariant: existingVariants.get(String(bi.productId)),
    availabilityStatus: bi.availabilityStatus,
    availabilityMessage: bi.availabilityMessage,
    checkoutEligible: bi.checkoutEligible,
  };
}

function loadGuestCartFromStorage(): CartItem[] {
  try {
    const saved = localStorage.getItem(CART_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item: CartItem) => {
          const numPrice =
            item.product.numericPrice ||
            (item.product.price ? Number(String(item.product.price).replace(/[^\d]/g, '')) : 0);

          return {
            ...item,
            product: {
              ...item.product,
              id: String(item.product.id),
              numericPrice: numPrice,
            },
            quantity: Math.max(1, Number(item.quantity) || 1),
            selectedVariant: item.selectedVariant === '1TB' ? undefined : item.selectedVariant,
          };
        });
      }
    }
  } catch (e) {
    console.error('Failed to load cart from localStorage:', e);
  }
  return [];
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [items, setItems] = useState<CartItem[]>(() => loadGuestCartFromStorage());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [cartToast, setCartToast] = useState<CartToastInfo | null>(null);
  const [cartErrorToast, setCartErrorToast] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemsRef = useRef<CartItem[]>(items);
  const syncedUserIdRef = useRef<string | number | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Chỉ lưu localStorage cho khách vãng lai (chưa đăng nhập)
  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch (e) {
      console.error('Failed to save cart to localStorage:', e);
    }
  }, [items, isAuthenticated]);

  const showErrorToast = useCallback((message: string) => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
    }
    setCartErrorToast(message);
    errorTimerRef.current = setTimeout(() => {
      setCartErrorToast(null);
      errorTimerRef.current = null;
    }, 4500);
  }, []);

  const applyBackendCart = useCallback((res: BackendCartResponse): CartItem[] => {
    const variantMap = new Map<string, string | undefined>();
    itemsRef.current.forEach((it) => {
      if (it.selectedVariant) {
        variantMap.set(String(it.product.id), it.selectedVariant);
      }
    });
    const mapped = (res.items || []).map((bi) => mapBackendCartItem(bi, variantMap));
    setItems(mapped);
    return mapped;
  }, []);

  // Đồng bộ giỏ hàng với Backend /api/cart khi người dùng đăng nhập
  useEffect(() => {
    const userId = user?.id ?? null;
    if (!isAuthenticated || !userId) {
      syncedUserIdRef.current = null;
      return;
    }

    if (syncedUserIdRef.current === userId) {
      return;
    }
    syncedUserIdRef.current = userId;

    let active = true;
    const syncOnLogin = async () => {
      setIsSyncing(true);
      try {
        // Nếu có sản phẩm khách đã thêm trước khi đăng nhập, gộp lên BE cart
        const guestItems = loadGuestCartFromStorage();
        if (guestItems.length > 0) {
          for (const gItem of guestItems) {
            const pid = Number(gItem.product.id);
            if (!Number.isNaN(pid) && pid > 0) {
              try {
                await cartService.addItem(pid, Math.max(1, gItem.quantity));
              } catch {
                // Bỏ qua sản phẩm hết hàng/lỗi khi gộp guest cart
              }
            }
          }
          try {
            localStorage.removeItem(CART_STORAGE_KEY);
          } catch {
            // ignore
          }
        }

        const beCart = await cartService.getCart();
        if (active) {
          applyBackendCart(beCart);
        }
      } catch (err) {
        console.error('Không thể đồng bộ giỏ hàng từ Backend:', err);
      } finally {
        if (active) {
          setIsSyncing(false);
        }
      }
    };

    syncOnLogin();
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, applyBackendCart]);

  const refreshCart = useCallback(async (): Promise<CartItem[]> => {
    setIsSyncing(true);
    try {
      if (isAuthenticated) {
        const beCart = await cartService.getCart();
        return applyBackendCart(beCart);
      }

      // Khách chưa đăng nhập: re-validate tồn kho & giá live qua GET /api/products/{id}
      const current = itemsRef.current;
      if (current.length === 0) return [];

      const refreshed = await Promise.all(
        current.map(async (item): Promise<CartItem> => {
          const pid = Number(item.product.id);
          if (Number.isNaN(pid) || pid <= 0) return item;
          try {
            const liveProd = await productService.getProductById(pid);
            const livePrice = liveProd.price != null ? Number(liveProd.price) : item.product.numericPrice;
            const hasStockField = typeof liveProd.availableStock === 'number';
            const liveStock = hasStockField
              ? Math.max(0, liveProd.availableStock!)
              : liveProd.status === 'OUT_OF_STOCK' || liveProd.status === 'INACTIVE'
              ? 0
              : item.product.stockQuantity ?? 0;

            let availabilityStatus: CartItem['availabilityStatus'] = 'AVAILABLE';
            let availabilityMessage: string | null = null;
            let checkoutEligible = true;

            if (liveProd.status === 'INACTIVE' || livePrice <= 0) {
              availabilityStatus = 'UNAVAILABLE';
              availabilityMessage = 'Sản phẩm hiện ngừng kinh doanh';
              checkoutEligible = false;
            } else if (liveProd.status === 'OUT_OF_STOCK' || (hasStockField && liveStock <= 0)) {
              availabilityStatus = 'SOLD_OUT';
              availabilityMessage = 'Sản phẩm hiện đã hết hàng';
              checkoutEligible = false;
            } else if (hasStockField && item.quantity > liveStock) {
              availabilityStatus = 'INSUFFICIENT_STOCK';
              availabilityMessage = `Kho chỉ còn ${liveStock} sản phẩm khả dụng, vui lòng giảm số lượng`;
              checkoutEligible = false;
            }

            return {
              ...item,
              product: {
                ...item.product,
                title: liveProd.name || item.product.title,
                numericPrice: livePrice,
                price: livePrice > 0 ? `${livePrice.toLocaleString('vi-VN')}đ` : item.product.price,
                inStock: availabilityStatus !== 'SOLD_OUT' && availabilityStatus !== 'UNAVAILABLE',
                stockQuantity: hasStockField ? liveStock : item.product.stockQuantity,
              },
              availabilityStatus,
              availabilityMessage,
              checkoutEligible,
            };
          } catch {
            return item;
          }
        })
      );

      setItems(refreshed);
      return refreshed;
    } finally {
      setIsSyncing(false);
    }
  }, [isAuthenticated, applyBackendCart]);

  const dismissToast = () => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setCartToast(null);
  };

  const addToCart = (
    product: Product,
    quantity: number = 1,
    selectedVariant?: string,
    showToastOrOptions: boolean | { showToast?: boolean } = true
  ) => {
    const shouldShowToast =
      typeof showToastOrOptions === 'boolean'
        ? showToastOrOptions
        : showToastOrOptions?.showToast ?? true;

    const numPrice =
      product.numericPrice ||
      (product.price ? Number(String(product.price).replace(/[^\d]/g, '')) : 0);

    const hasKnownStock = typeof product.stockQuantity === 'number';
    if (product.inStock === false || (hasKnownStock && (product.stockQuantity as number) <= 0)) {
      showErrorToast(`Sản phẩm "${product.title}" hiện đã hết hàng.`);
      return;
    }

    const safeProduct: Product = {
      ...product,
      id: String(product.id),
      numericPrice: numPrice,
      stockQuantity: hasKnownStock ? product.stockQuantity : undefined,
      images: product.images && product.images.length > 0 ? product.images : [defaultPcImg],
    };

    const addQuantity = Math.max(1, quantity);
    const pid = Number(safeProduct.id);

    if (isAuthenticated && !Number.isNaN(pid) && pid > 0) {
      cartService
        .addItem(pid, addQuantity)
        .then((beCart) => {
          applyBackendCart(beCart);
          if (shouldShowToast) {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            setCartToast({ product: safeProduct, quantity: addQuantity, selectedVariant });
            toastTimerRef.current = setTimeout(() => {
              setCartToast(null);
              toastTimerRef.current = null;
            }, 4000);
          } else {
            dismissToast();
          }
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Không thể thêm sản phẩm vào giỏ hàng.';
          showErrorToast(msg);
        });
      return;
    }

    // Guest cart (localStorage) — chỉ giới hạn khi biết tồn kho thực
    setItems((prevItems) => {
      const existingIndex = prevItems.findIndex(
        (item) =>
          String(item.product.id) === String(safeProduct.id) &&
          (item.selectedVariant || '') === (selectedVariant || '')
      );

      if (existingIndex > -1) {
        const updated = [...prevItems];
        const knownMax =
          typeof safeProduct.stockQuantity === 'number'
            ? safeProduct.stockQuantity
            : updated[existingIndex].product.stockQuantity;
        const targetQty = updated[existingIndex].quantity + addQuantity;
        const newQuantity =
          typeof knownMax === 'number' && knownMax > 0 ? Math.min(targetQty, knownMax) : targetQty;
        updated[existingIndex] = {
          ...updated[existingIndex],
          product: { ...updated[existingIndex].product, ...safeProduct },
          quantity: newQuantity,
        };
        return updated;
      } else {
        const validQuantity =
          typeof safeProduct.stockQuantity === 'number' && safeProduct.stockQuantity > 0
            ? Math.min(addQuantity, safeProduct.stockQuantity)
            : addQuantity;
        return [...prevItems, { product: safeProduct, quantity: validQuantity, selectedVariant }];
      }
    });

    if (shouldShowToast) {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setCartToast({ product: safeProduct, quantity: addQuantity, selectedVariant });
      toastTimerRef.current = setTimeout(() => {
        setCartToast(null);
        toastTimerRef.current = null;
      }, 4000);
    } else {
      dismissToast();
    }
  };

  const removeFromCart = (productId: string | number, selectedVariant?: string) => {
    const pid = Number(productId);
    if (isAuthenticated && !Number.isNaN(pid) && pid > 0) {
      cartService
        .removeItem(pid)
        .then((beCart) => applyBackendCart(beCart))
        .catch((err: unknown) => {
          showErrorToast(err instanceof Error ? err.message : 'Không thể xóa sản phẩm khỏi giỏ hàng.');
        });
      return;
    }

    const targetId = String(productId);
    setItems((prevItems) =>
      prevItems.filter((item) => {
        const matchesId = String(item.product.id) === targetId;
        if (!matchesId) return true;
        if (selectedVariant !== undefined) {
          return (item.selectedVariant || '') !== (selectedVariant || '');
        }
        return false;
      })
    );
  };

  const updateQuantity = (
    productId: string | number,
    quantity: number,
    selectedVariant?: string
  ) => {
    if (quantity <= 0) {
      removeFromCart(productId, selectedVariant);
      return;
    }

    const pid = Number(productId);
    if (isAuthenticated && !Number.isNaN(pid) && pid > 0) {
      cartService
        .updateItemQuantity(pid, quantity)
        .then((beCart) => applyBackendCart(beCart))
        .catch((err: unknown) => {
          showErrorToast(err instanceof Error ? err.message : 'Không thể cập nhật số lượng sản phẩm.');
        });
      return;
    }

    const targetId = String(productId);
    setItems((prevItems) =>
      prevItems.map((item) => {
        const matchesId = String(item.product.id) === targetId;
        const matchesVariant =
          selectedVariant === undefined || (item.selectedVariant || '') === (selectedVariant || '');

        if (matchesId && matchesVariant) {
          const maxStock = item.product.stockQuantity;
          const clamped =
            typeof maxStock === 'number' && maxStock > 0 ? Math.min(quantity, maxStock) : quantity;
          return { ...item, quantity: clamped };
        }
        return item;
      })
    );
  };

  const clearCart = () => {
    setItems([]);
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (isAuthenticated) {
      cartService.clearCart().catch((err) => {
        console.error('Không thể xóa giỏ hàng trên Backend:', err);
      });
    }
  };

  const totalItems = items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);

  const totalPrice = items.reduce((sum, item) => {
    const price =
      item.product.numericPrice ||
      (item.product.price ? Number(String(item.product.price).replace(/[^\d]/g, '')) : 0);
    return sum + price * (Number(item.quantity) || 1);
  }, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        refreshCart,
        isSyncing,
        totalItems,
        totalPrice,
        cartToast,
        dismissToast,
      }}
    >
      {children}

      {/* Global Cart Error Toast */}
      {cartErrorToast && (
        <div
          role="alert"
          className="fixed top-20 right-3 sm:right-6 z-[10000] max-w-sm w-full bg-white rounded-2xl shadow-2xl border border-rose-200 p-4 animate-in slide-in-from-top-3 fade-in"
        >
          <div className="flex items-start space-x-3">
            <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-rose-700 uppercase tracking-wider">
                  Không thể cập nhật giỏ hàng
                </span>
                <button
                  type="button"
                  onClick={() => setCartErrorToast(null)}
                  className="text-gray-400 hover:text-gray-600 p-0.5 rounded"
                  aria-label="Đóng thông báo lỗi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-gray-700 leading-relaxed">{cartErrorToast}</p>
            </div>
          </div>
        </div>
      )}

      {/* Global Add to Cart Toast Notification */}
      {cartToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-3 sm:right-6 z-[9999] max-w-sm w-full bg-white rounded-2xl shadow-2xl border border-gray-200 p-4 transition-all duration-300 animate-in slide-in-from-top-3 fade-in"
        >
          <div className="flex items-start space-x-3">
            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
              <CheckCircle2 className="w-5 h-5" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-emerald-700 uppercase tracking-wider">
                  Đã thêm vào giỏ hàng!
                </span>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="text-gray-400 hover:text-gray-600 p-0.5 rounded transition-colors"
                  aria-label="Đóng thông báo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-2 flex items-center space-x-2.5">
                <img
                  src={cartToast.product.images?.[0] || defaultPcImg}
                  alt={cartToast.product.title}
                  className="w-12 h-12 object-contain rounded-lg border border-gray-100 bg-gray-50 shrink-0"
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-bold text-gray-900 truncate leading-snug">
                    {cartToast.product.title}
                  </p>
                  {cartToast.selectedVariant && (
                    <span className="inline-block text-[10px] text-blue-600 bg-blue-50 font-semibold px-1.5 py-0.2 rounded mt-0.5">
                      {cartToast.selectedVariant}
                    </span>
                  )}
                  <div className="flex items-center space-x-2 text-[11px] text-gray-500 mt-1">
                    <span>Số lượng: <strong className="text-gray-800">+{cartToast.quantity}</strong></span>
                    <span>•</span>
                    <span className="font-extrabold text-red-600">
                      {(cartToast.product.numericPrice * cartToast.quantity).toLocaleString('vi-VN')}đ
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center space-x-2 pt-2 border-t border-gray-100">
                <Link
                  to="/cart"
                  onClick={dismissToast}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-3 rounded-xl flex items-center justify-center space-x-1.5 shadow transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Xem giỏ hàng ({totalItems})</span>
                </Link>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs py-2 px-3 rounded-xl transition-colors"
                >
                  Tiếp tục mua
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </CartContext.Provider>
  );
};

export const useCart = (): CartContextType => {
  const context = useContext(CartContext);
  if (!context) {
    return {
      items: [],
      addToCart: () => {},
      removeFromCart: () => {},
      updateQuantity: () => {},
      clearCart: () => {},
      refreshCart: async () => [],
      isSyncing: false,
      totalItems: 0,
      totalPrice: 0,
      cartToast: null,
      dismissToast: () => {},
    };
  }
  return context;
};
