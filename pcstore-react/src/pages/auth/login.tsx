import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
    User as UserIcon,
    Lock,
    Eye,
    EyeOff,
    AlertCircle,
    Loader2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FormField, getFieldBorderClass } from '../../components/common/FormField';
import { useFormValidation, isBlank } from '../../hooks/useFormValidation';
import {
    isAdminPortalRole,
    getDefaultRouteForRole,
    canAccessAdminPath,
} from '../../config/rbac';

export const Login: React.FC = () => {
    const { user, login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const redirectParam = searchParams.get('redirect');
    const from = (location.state as any)?.from || redirectParam;

    const resolvePostLoginRoute = (rawRole?: string | null): string => {
        if (isAdminPortalRole(rawRole)) {
            if (
                from &&
                typeof from === 'string' &&
                from.startsWith('/admin') &&
                canAccessAdminPath(rawRole, from)
            ) {
                return from;
            }
            return getDefaultRouteForRole(rawRole);
        }
        return from && typeof from === 'string' && !from.startsWith('/admin') ? from : '/account';
    };

    // If already logged in, redirect to appropriate page
    useEffect(() => {
        if (user) {
            navigate(resolvePostLoginRoute(user.role), { replace: true });
        }
    }, [user, navigate, from]);

    // Login Form state
    const [identifier, setIdentifier] = useState('');
    const [loginPassword, setLoginPassword] = useState('');
    const [showLoginPassword, setShowLoginPassword] = useState(false);
    const [loginError, setLoginError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);

    const formRef = useRef<HTMLFormElement>(null);
    const validation = useFormValidation<{ identifier: string; loginPassword: string }>({
        containerRef: formRef,
        rules: {
            identifier: (val) => (isBlank(val) ? 'Vui lòng nhập tên đăng nhập hoặc email' : undefined),
            loginPassword: (val) => (isBlank(val) ? 'Vui lòng nhập mật khẩu' : undefined),
        },
    });

    const handleLoginSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoginError('');
        if (!validation.validateAll({ identifier, loginPassword })) return;

        setIsLoggingIn(true);
        try {
            const loggedUser = await login({
                username: identifier.trim(),
                password: loginPassword,
            });

            // Redirect admin/manager/staff to their default operational route; customers to /account
            navigate(resolvePostLoginRoute(loggedUser.role), { replace: true });
        } catch (err: any) {
            setLoginError(err.message || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.');
        } finally {
            setIsLoggingIn(false);
        }
    };

    return (
        <div className="max-w-[450px] mx-auto px-4 py-12">
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
                <div className="text-center space-y-1">
                    <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
                        <UserIcon className="w-7 h-7" />
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900">Đăng Nhập Tài Khoản</h1>
                    <p className="text-xs text-gray-500">Nhập thông tin tài khoản của bạn để tiếp tục</p>
                </div>

                {loginError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start space-x-2 text-red-600 text-xs animate-in fade-in duration-200">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{loginError}</span>
                    </div>
                )}

                <form ref={formRef} onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <FormField
                        label="Tên đăng nhập / Email"
                        required
                        htmlFor="login-identifier"
                        error={validation.errors.identifier}
                    >
                        <div className="relative">
                            <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="login-identifier"
                                type="text"
                                value={identifier}
                                aria-invalid={Boolean(validation.errors.identifier)}
                                onBlur={() => validation.handleBlur('identifier', { identifier, loginPassword })}
                                onChange={(e) => {
                                    validation.clearFieldError('identifier');
                                    setIdentifier(e.target.value);
                                }}
                                placeholder="Tên đăng nhập"
                                className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.identifier)
                                )}`}
                            />
                        </div>
                    </FormField>

                    <FormField
                        label="Mật khẩu"
                        required
                        htmlFor="login-password"
                        error={validation.errors.loginPassword}
                    >
                        <div className="relative">
                            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="login-password"
                                type={showLoginPassword ? 'text' : 'password'}
                                value={loginPassword}
                                aria-invalid={Boolean(validation.errors.loginPassword)}
                                onBlur={() => validation.handleBlur('loginPassword', { identifier, loginPassword })}
                                onChange={(e) => {
                                    validation.clearFieldError('loginPassword');
                                    setLoginPassword(e.target.value);
                                }}
                                placeholder="••••••••"
                                className={`w-full text-sm pl-9 pr-10 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.loginPassword)
                                )}`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowLoginPassword(!showLoginPassword)}
                                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                                {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>
                    </FormField>

                    <div className="flex justify-end -mt-2">
                        <Link to="/forgot-password" className="text-xs text-blue-600 font-medium hover:underline">
                            Quên mật khẩu?
                        </Link>
                    </div>

                    <button
                        type="submit"
                        disabled={isLoggingIn}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70 cursor-pointer"
                    >
                        {isLoggingIn ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Đang kiểm tra thông tin...</span>
                            </>
                        ) : (
                            <span>Đăng Nhập</span>
                        )}
                    </button>
                </form>

                <div className="pt-2 text-center text-xs text-gray-500 border-t border-gray-100">
                    Chưa có tài khoản?{' '}
                    <Link to="/register" className="text-blue-600 font-bold hover:underline">
                        Đăng ký ngay
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default Login;
