import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import type {
  LoginPayload,
  AuthResponse,
  CurrentUserResponse,
  RegisterPayload,
  User,
} from '../types/auth';

export interface JwtPayload {
  sub?: string;
  uid?: number | string;
  exp?: number;
  iat?: number;
  role?: string;
  [key: string]: unknown;
}

/**
 * Decode JWT token payload safely
 */
export function parseJwt(token: string): JwtPayload | null {
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

/**
 * Convert backend AuthResponse (accessToken, refreshToken, tokenType, expiresInMs, username, fullName, role)
 * to frontend User model.
 */
export function mapAuthResponseToUser(data: AuthResponse): User {
  const jwtPayload = parseJwt(data.accessToken);
  const uid = jwtPayload?.uid != null ? String(jwtPayload.uid) : '';

  return {
    id: uid,
    username: data.username,
    fullName: data.fullName,
    role: data.role || jwtPayload?.role || 'CUSTOMER',
    status: 'ACTIVE',
  };
}

export const authService = {
  /**
   * Login with username and password
   */
  async login(payload: LoginPayload): Promise<AuthResponse> {
    const response = await fetch(API_ENDPOINTS.AUTH.LOGIN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: payload.username,
        password: payload.password,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        data?.detail ||
        data?.message ||
        data?.error ||
        (response.status === 401
          ? 'Sai tên đăng nhập hoặc mật khẩu!'
          : 'Đăng nhập không thành công, vui lòng thử lại');
      throw new Error(errorMessage);
    }

    return data as AuthResponse;
  },

  /**
   * Register a new user
   */
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const requestBody: Record<string, unknown> = {
      username: payload.username,
      email: payload.email,
      password: payload.password,
      fullName: payload.fullName,
    };
    const phoneNumber = (payload.phoneNumber ?? payload.phone)?.trim();
    if (phoneNumber) {
      requestBody.phoneNumber = phoneNumber;
    }
    if (payload.address?.trim()) {
      requestBody.address = payload.address.trim();
    }

    const response = await fetch(API_ENDPOINTS.AUTH.REGISTER, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        data?.detail ||
        data?.message ||
        data?.error ||
        'Đăng ký không thành công, vui lòng thử lại';
      throw new Error(errorMessage);
    }

    return data as AuthResponse;
  },

  /**
   * Logout from backend session
   */
  async logout(refreshToken?: string | null): Promise<void> {
    if (!refreshToken) return;
    try {
      await fetch(API_ENDPOINTS.AUTH.LOGOUT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Ignore network errors on logout
    }
  },

  /**
   * Refresh access token using refresh token
   */
  async refreshToken(refreshToken: string): Promise<AuthResponse> {
    const response = await fetch(API_ENDPOINTS.AUTH.REFRESH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        data?.detail ||
        data?.message ||
        data?.error ||
        (response.status === 401
          ? 'Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.'
          : 'Làm mới token không thành công.');
      throw new Error(errorMessage);
    }

    return data as AuthResponse;
  },

  /**
   * Fetch current authenticated user info (GET /api/auth/me)
   */
  async getMe(accessToken?: string): Promise<CurrentUserResponse> {
    const response = accessToken
      ? await fetch(API_ENDPOINTS.AUTH.ME, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        })
      : await fetchWithAuth(API_ENDPOINTS.AUTH.ME, {
          method: 'GET',
        });

    if (!response.ok) {
      throw new Error('Phiên đăng nhập đã hết hạn');
    }

    return await response.json();
  },

  /**
   * Đăng xuất toàn bộ thiết bị (POST /api/auth/logout-all)
   */
  async logoutAll(): Promise<void> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.LOGOUT_ALL, {
      method: 'POST',
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể đăng xuất tất cả thiết bị.');
    }
  },

  /**
   * Gửi OTP xác thực email (POST /api/auth/email-verification/request)
   */
  async requestEmailVerification(): Promise<void> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.EMAIL_VERIFICATION_REQUEST, {
      method: 'POST',
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể gửi mã OTP xác thực email.');
    }
  },

  /**
   * Xác thực email bằng OTP 6 chữ số (POST /api/auth/email-verification/confirm)
   */
  async confirmEmailVerification(code: string): Promise<void> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.EMAIL_VERIFICATION_CONFIRM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim() }),
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Mã OTP xác thực email không đúng hoặc đã hết hạn.');
    }
  },

  /**
   * Gửi OTP khôi phục mật khẩu qua email (POST /api/auth/forgot-password)
   */
  async forgotPassword(identifier: string): Promise<void> {
    const response = await fetch(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier.trim() }),
    });
    if (!response.ok && response.status !== 202 && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể gửi yêu cầu khôi phục mật khẩu.');
    }
  },

  /**
   * Đặt lại mật khẩu mới bằng OTP 6 chữ số (POST /api/auth/reset-password)
   */
  async resetPassword(identifier: string, code: string, newPassword: string): Promise<void> {
    const response = await fetch(API_ENDPOINTS.AUTH.RESET_PASSWORD, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: { identifier: identifier.trim() },
        code: code.trim(),
        newPassword,
      }),
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể đặt lại mật khẩu. Vui lòng kiểm tra mã OTP.');
    }
  },

  /**
   * Gửi OTP đổi mật khẩu tới email tài khoản hiện tại (POST /api/auth/change-password/request)
   */
  async requestChangePasswordOtp(identifier: string): Promise<void> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.CHANGE_PASSWORD_REQUEST, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier.trim() }),
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể gửi mã OTP đổi mật khẩu.');
    }
  },

  /**
   * Đổi mật khẩu bằng mật khẩu hiện tại và OTP 6 chữ số (POST /api/auth/change-password)
   */
  async changePassword(
    identifier: string,
    currentPassword: string,
    code: string,
    newPassword: string
  ): Promise<void> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.CHANGE_PASSWORD, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: { identifier: identifier.trim() },
        currentPassword,
        code: code.trim(),
        newPassword,
      }),
    });
    if (!response.ok && response.status !== 204) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || data?.message || 'Không thể đổi mật khẩu. Vui lòng kiểm tra mật khẩu hiện tại và mã OTP.');
    }
  },

  /**
   * Cập nhật thông tin cá nhân của tài khoản đang đăng nhập (PUT /api/auth/me - STT 6)
   */
  async updateProfile(payload: {
    fullName?: string;
    phoneNumber?: string;
    address?: string;
  }): Promise<{
    id: number;
    username: string;
    fullName?: string;
    email?: string;
    emailVerified?: boolean;
    phoneNumber?: string;
    address?: string;
    role?: string;
    status?: string;
  }> {
    const response = await fetchWithAuth(API_ENDPOINTS.AUTH.ME, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        data?.detail || data?.message || 'Không thể cập nhật thông tin tài khoản. Vui lòng thử lại.'
      );
    }
    return data;
  },
};
