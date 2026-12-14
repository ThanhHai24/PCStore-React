export interface User {
  id: string;
  username: string;
  email?: string;
  emailVerified?: boolean;
  fullName: string;
  phone?: string | null;
  avatar?: string | null;
  role: 'CUSTOMER' | 'ADMIN' | 'MANAGER' | 'STAFF_WAREHOUSE' | 'STAFF_SALES' | 'STAFF_TECH' | string;
  status?: 'ACTIVE' | 'INACTIVE' | 'BANNED' | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginPayload {
  username: string;
  password: string;
  email?: string;
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  fullName: string;
  phoneNumber?: string;
  address?: string;
  /** @deprecated Use phoneNumber instead */
  phone?: string;
}

export interface UpdateProfilePayload {
  fullName?: string;
  phone?: string;
  avatar?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  code?: string;
  identifier?: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInMs: number;
  username: string;
  fullName: string;
  role: string;
}

export interface CurrentUserResponse {
  id: number;
  username: string;
  authorities: string[];
  emailVerified: boolean;
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  avatar?: string;
}

export const AUTH_ROLES = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  STAFF_WAREHOUSE: 'STAFF_WAREHOUSE',
  STAFF_SALES: 'STAFF_SALES',
  STAFF_TECH: 'STAFF_TECH',
} as const;
