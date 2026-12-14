import React, { createContext, useContext, useState, useEffect } from 'react';
import type {
  User,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  ChangePasswordPayload,
} from '../types/auth';
import { authService, mapAuthResponseToUser, parseJwt } from '../services/authService';
import { refreshAccessToken } from '../services/apiClient';
import { systemLogService } from '../services/systemLogService';

interface AuthContextType {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
  logoutAll: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  changePassword: (payload: ChangePasswordPayload) => Promise<void>;
  refreshSession: () => Promise<string | null>;
}

const STORAGE_USER_KEY = 'pcstore_user';
const STORAGE_TOKEN_KEY = 'pcstore_token';
const STORAGE_REFRESH_TOKEN_KEY = 'pcstore_refresh_token';

// Clean up legacy mock data keys
try {
  localStorage.removeItem('pcstore_mock_user');
  localStorage.removeItem('pcstore_mock_token');
} catch {
  // Ignore in SSR / restricted environments
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      const savedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      const savedRefresh = localStorage.getItem(STORAGE_REFRESH_TOKEN_KEY);
      if (!savedToken) return null;

      // Check if token expired
      const jwt = parseJwt(savedToken);
      if (jwt?.exp && jwt.exp * 1000 < Date.now()) {
        // If refresh token exists, do NOT clear yet - allow refresh attempt
        if (!savedRefresh) {
          localStorage.removeItem(STORAGE_TOKEN_KEY);
          localStorage.removeItem(STORAGE_USER_KEY);
          return null;
        }
      }
      return savedToken;
    } catch {
      return null;
    }
  });

  const [refreshToken, setRefreshToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<User | null>(() => {
    try {
      const savedUser = localStorage.getItem(STORAGE_USER_KEY);
      const savedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (!savedToken || !savedUser) return null;
      return JSON.parse(savedUser);
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (user) {
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_USER_KEY);
    }
  }, [user]);

  useEffect(() => {
    if (token) {
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
    }
  }, [token]);

  useEffect(() => {
    if (refreshToken) {
      localStorage.setItem(STORAGE_REFRESH_TOKEN_KEY, refreshToken);
    } else {
      localStorage.removeItem(STORAGE_REFRESH_TOKEN_KEY);
    }
  }, [refreshToken]);

  // Synchronize with background token refresh and session expiry events
  useEffect(() => {
    const handleTokenRefreshed = (e: Event) => {
      const customEvent = e as CustomEvent;
      const data = customEvent.detail;
      if (data?.accessToken) {
        setToken(data.accessToken);
        if (data.refreshToken) {
          setRefreshToken(data.refreshToken);
        }
        const updatedUser = mapAuthResponseToUser(data);
        setUser((prev) => ({
          ...updatedUser,
          email: updatedUser.email || prev?.email,
          phone: updatedUser.phone || prev?.phone,
          avatar: updatedUser.avatar || prev?.avatar,
        }));
      }
    };

    const handleSessionExpired = () => {
      setUser(null);
      setToken(null);
      setRefreshToken(null);
    };

    window.addEventListener('auth:token_refreshed', handleTokenRefreshed);
    window.addEventListener('auth:session_expired', handleSessionExpired);

    return () => {
      window.removeEventListener('auth:token_refreshed', handleTokenRefreshed);
      window.removeEventListener('auth:session_expired', handleSessionExpired);
    };
  }, []);

  // On mount: if access token expired or missing but refresh token exists, attempt silent refresh
  useEffect(() => {
    const tryRecoverSession = async () => {
      const savedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      const savedRefresh = localStorage.getItem(STORAGE_REFRESH_TOKEN_KEY);

      if (!savedRefresh) return;

      let needRefresh = false;
      if (!savedToken) {
        needRefresh = true;
      } else {
        const jwt = parseJwt(savedToken);
        if (jwt?.exp && jwt.exp * 1000 < Date.now()) {
          needRefresh = true;
        }
      }

      if (needRefresh) {
        try {
          await refreshAccessToken();
        } catch {
          // If refresh fails, clear
          logout();
        }
      }
    };

    tryRecoverSession();
  }, []);

  // Sync latest user info from GET /api/auth/me when authenticated on mount
  useEffect(() => {
    if (!token) return;
    let active = true;
    authService
      .getMe()
      .then((me) => {
        if (!active || !me) return;
        setUser((prev) =>
          prev
            ? {
                ...prev,
                id: me.id != null ? String(me.id) : prev.id,
                username: me.username || prev.username,
                fullName: me.fullName || prev.fullName,
                email: me.email || prev.email,
                phone: me.phoneNumber || prev.phone,
                avatar: me.avatar || prev.avatar,
                emailVerified:
                  typeof me.emailVerified === 'boolean' ? me.emailVerified : prev.emailVerified,
              }
            : prev
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  const login = async (payload: LoginPayload): Promise<User> => {
    setLoading(true);
    try {
      const loginUsername = payload.username || payload.email || '';
      const response = await authService.login({
        username: loginUsername.trim(),
        password: payload.password,
      });

      const loggedUser = mapAuthResponseToUser(response);

      // Ghi đồng bộ vào localStorage trước khi setState để các child useEffect (vd: WishlistProvider)
      // gọi fetchWithAuth ngay sau login luôn đọc được token mới nhất
      try {
        localStorage.setItem(STORAGE_TOKEN_KEY, response.accessToken);
        if (response.refreshToken) {
          localStorage.setItem(STORAGE_REFRESH_TOKEN_KEY, response.refreshToken);
        }
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(loggedUser));
      } catch {
        // ignore storage errors
      }

      setToken(response.accessToken);
      if (response.refreshToken) {
        setRefreshToken(response.refreshToken);
      }
      setUser(loggedUser);

      // Đồng bộ thông tin từ GET /api/auth/me (non-blocking)
      authService
        .getMe(response.accessToken)
        .then((me) => {
          setUser((prev) =>
            prev
              ? {
                  ...prev,
                  id: me.id != null ? String(me.id) : prev.id,
                  username: me.username || prev.username,
                  fullName: me.fullName || prev.fullName,
                  email: me.email || prev.email,
                  phone: me.phoneNumber || prev.phone,
                  avatar: me.avatar || prev.avatar,
                  emailVerified:
                    typeof me.emailVerified === 'boolean' ? me.emailVerified : prev.emailVerified,
                }
              : prev
          );
        })
        .catch(() => {});

      try {
        systemLogService.addLog({
          actor: {
            id: String(loggedUser.id),
            username: loggedUser.username,
            fullName: loggedUser.fullName || loggedUser.username,
            role: loggedUser.role,
            avatar: loggedUser.avatar || undefined,
            email: loggedUser.email || undefined,
          },
          action: 'LOGIN',
          actionTitle: 'Đăng nhập trang quản trị thành công',
          module: 'AUTH',
          level: 'SUCCESS',
          description: `Tài khoản @${loggedUser.username} (${loggedUser.fullName || 'Người dùng'}) đã đăng nhập vào hệ thống thành công qua Bearer Token.`,
          targetEntity: 'Phiên làm việc',
          targetId: `SESSION-${loggedUser.id}`,
          ipAddress: '127.0.0.1 (Client)',
          userAgent: navigator.userAgent || 'Chrome / Windows',
          endpoint: '/api/auth/login',
          httpMethod: 'POST',
          statusCode: 200,
        });
      } catch {
        // ignore
      }

      return loggedUser;
    } finally {
      setLoading(false);
    }
  };

  const register = async (payload: RegisterPayload) => {
    setLoading(true);
    try {
      const response = await authService.register(payload);
      if (response.accessToken) {
        const mappedUser = mapAuthResponseToUser(response);
        const loggedUser: User = {
          ...mappedUser,
          email: mappedUser.email || payload.email?.trim() || undefined,
          phone: mappedUser.phone || (payload.phoneNumber ?? payload.phone)?.trim() || undefined,
        };
        try {
          localStorage.setItem(STORAGE_TOKEN_KEY, response.accessToken);
          if (response.refreshToken) {
            localStorage.setItem(STORAGE_REFRESH_TOKEN_KEY, response.refreshToken);
          }
          localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(loggedUser));
        } catch {
          // ignore storage errors
        }
        setToken(response.accessToken);
        if (response.refreshToken) {
          setRefreshToken(response.refreshToken);
        }
        setUser(loggedUser);
      }
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    const currentRefresh = refreshToken;
    const currentUser = user;
    setUser(null);
    setToken(null);
    setRefreshToken(null);
    localStorage.removeItem(STORAGE_USER_KEY);
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_REFRESH_TOKEN_KEY);

    if (currentUser) {
      try {
        systemLogService.addLog({
          actor: {
            id: String(currentUser.id),
            username: currentUser.username,
            fullName: currentUser.fullName || currentUser.username,
            role: currentUser.role,
            avatar: currentUser.avatar || undefined,
            email: currentUser.email || undefined,
          },
          action: 'LOGOUT',
          actionTitle: 'Đăng xuất khỏi hệ thống',
          module: 'AUTH',
          level: 'INFO',
          description: `Tài khoản @${currentUser.username} đã kết thúc phiên làm việc và đăng xuất.`,
          targetEntity: 'Phiên làm việc',
          targetId: `SESSION-${currentUser.id}`,
          ipAddress: '127.0.0.1 (Client)',
          userAgent: navigator.userAgent || 'Chrome / Windows',
          endpoint: '/api/auth/logout',
          httpMethod: 'POST',
          statusCode: 200,
        });
      } catch {
        // ignore
      }
    }

    if (currentRefresh) {
      authService.logout(currentRefresh).catch(() => {});
    }
  };

  const logoutAll = async (): Promise<void> => {
    try {
      await authService.logoutAll();
    } catch {
      // Vẫn xóa phiên local nếu token đã hết hạn
    } finally {
      setUser(null);
      setToken(null);
      setRefreshToken(null);
      localStorage.removeItem(STORAGE_USER_KEY);
      localStorage.removeItem(STORAGE_TOKEN_KEY);
      localStorage.removeItem(STORAGE_REFRESH_TOKEN_KEY);
    }
  };

  const updateProfile = async (payload: UpdateProfilePayload): Promise<User> => {
    if (!user) throw new Error('Chưa đăng nhập');
    const saved = await authService.updateProfile({
      fullName: (payload.fullName ?? user.fullName) || undefined,
      phoneNumber: (payload.phone ?? user.phone) || undefined,
    });
    const updatedUser: User = {
      ...user,
      fullName: saved.fullName ?? payload.fullName ?? user.fullName,
      phone: saved.phoneNumber ?? payload.phone ?? user.phone,
      email: saved.email ?? user.email,
      emailVerified: saved.emailVerified ?? user.emailVerified,
      avatar: payload.avatar ?? user.avatar,
    };
    setUser(updatedUser);
    return updatedUser;
  };

  const changePassword = async (payload: ChangePasswordPayload): Promise<void> => {
    const identifier = (payload.identifier || user?.email || '').trim();
    if (!identifier) {
      throw new Error('Không tìm thấy email tài khoản để xác thực đổi mật khẩu.');
    }
    if (!payload.code || !/^\d{6}$/.test(payload.code.trim())) {
      throw new Error('Vui lòng nhập mã OTP gồm 6 chữ số đã gửi về email của bạn.');
    }
    await authService.changePassword(
      identifier,
      payload.currentPassword,
      payload.code.trim(),
      payload.newPassword
    );
  };

  const refreshSession = async (): Promise<string | null> => {
    return await refreshAccessToken();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        refreshToken,
        loading,
        isAuthenticated: !!user && !!token,
        login,
        register,
        logout,
        logoutAll,
        updateProfile,
        changePassword,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
