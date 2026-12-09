import React, { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Lock, Mail, Phone, AtSign, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FormField, getFieldBorderClass } from '../../components/common/FormField';
import { useFormValidation, isBlank, isValidEmail, isValidPhoneVN } from '../../hooks/useFormValidation';

export const Register: React.FC = () => {
    const { register } = useAuth();
    const navigate = useNavigate();

    const [fullName, setFullName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [isRegistering, setIsRegistering] = useState(false);

    const formRef = useRef<HTMLFormElement>(null);
    const formValues = { fullName, username, email, phone, password, confirmPassword };
    const validation = useFormValidation<typeof formValues>({
        containerRef: formRef,
        rules: {
            fullName: (val) => (isBlank(val) ? 'Vui lòng nhập họ và tên' : undefined),
            username: (val) => (isBlank(val) ? 'Vui lòng nhập tên đăng nhập' : undefined),
            email: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập địa chỉ email';
                if (!isValidEmail(val)) return 'Định dạng email không hợp lệ';
                return undefined;
            },
            phone: (val) => {
                if (isBlank(val)) return undefined;
                return !isValidPhoneVN(val) ? 'Số điện thoại không hợp lệ' : undefined;
            },
            password: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập mật khẩu';
                if (val.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự';
                const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d@$!%*?&]{8,}$/;
                if (!passwordRegex.test(val)) {
                    return 'Mật khẩu phải gồm chữ hoa, chữ thường và số';
                }
                return undefined;
            },
            confirmPassword: (val, values) => {
                if (isBlank(val)) return 'Vui lòng xác nhận mật khẩu';
                if (val !== values.password) return 'Xác nhận mật khẩu không khớp';
                return undefined;
            },
        },
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');
        if (!validation.validateAll(formValues)) return;

        setIsRegistering(true);
        try {
            await register({
                fullName: fullName.trim(),
                username: username.trim(),
                email: email.trim(),
                phoneNumber: phone.trim() || undefined,
                password,
            });
            navigate('/account');
        } catch (err: any) {
            setErrorMsg(err.message || 'Đăng ký không thành công. Vui lòng thử lại.');
        } finally {
            setIsRegistering(false);
        }
    };

    return (
        <div className="max-w-[480px] mx-auto px-4 py-12">
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
                <div className="text-center space-y-1">
                    <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
                        <User className="w-7 h-7" />
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900">Đăng Ký Tài Khoản</h1>
                    <p className="text-xs text-gray-500">Tạo tài khoản mới để trải nghiệm mua sắm tại PC Store</p>
                </div>

                {errorMsg && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start space-x-2 text-red-600 text-xs animate-in fade-in duration-200">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                    </div>
                )}

                <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
                    <FormField
                        label="Họ và tên"
                        required
                        htmlFor="reg-fullname"
                        error={validation.errors.fullName}
                    >
                        <div className="relative">
                            <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-fullname"
                                type="text"
                                value={fullName}
                                aria-invalid={Boolean(validation.errors.fullName)}
                                onBlur={() => validation.handleBlur('fullName', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('fullName');
                                    setFullName(e.target.value);
                                }}
                                placeholder="Nguyễn Văn A"
                                className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.fullName)
                                )}`}
                            />
                        </div>
                    </FormField>

                    <FormField
                        label="Tên đăng nhập (Username)"
                        required
                        htmlFor="reg-username"
                        error={validation.errors.username}
                    >
                        <div className="relative">
                            <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-username"
                                type="text"
                                value={username}
                                aria-invalid={Boolean(validation.errors.username)}
                                onBlur={() => validation.handleBlur('username', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('username');
                                    setUsername(e.target.value);
                                }}
                                placeholder="nguyenvana"
                                className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.username)
                                )}`}
                            />
                        </div>
                    </FormField>

                    <FormField
                        label="Email"
                        required
                        htmlFor="reg-email"
                        error={validation.errors.email}
                    >
                        <div className="relative">
                            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-email"
                                type="email"
                                value={email}
                                aria-invalid={Boolean(validation.errors.email)}
                                onBlur={() => validation.handleBlur('email', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('email');
                                    setEmail(e.target.value);
                                }}
                                placeholder="user@example.com"
                                className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.email)
                                )}`}
                            />
                        </div>
                    </FormField>

                    <FormField
                        label="Số điện thoại"
                        htmlFor="reg-phone"
                        error={validation.errors.phone}
                    >
                        <div className="relative">
                            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-phone"
                                type="tel"
                                value={phone}
                                aria-invalid={Boolean(validation.errors.phone)}
                                onBlur={() => validation.handleBlur('phone', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('phone');
                                    setPhone(e.target.value);
                                }}
                                placeholder="0987654321"
                                className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.phone)
                                )}`}
                            />
                        </div>
                    </FormField>

                    <FormField
                        label="Mật khẩu"
                        required
                        htmlFor="reg-password"
                        error={validation.errors.password}
                    >
                        <div className="relative">
                            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-password"
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                aria-invalid={Boolean(validation.errors.password)}
                                onBlur={() => validation.handleBlur('password', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('password');
                                    setPassword(e.target.value);
                                }}
                                placeholder="•••••••• (tối thiểu 8 ký tự)"
                                className={`w-full text-sm pl-9 pr-10 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.password)
                                )}`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>
                    </FormField>

                    <FormField
                        label="Xác nhận mật khẩu"
                        required
                        htmlFor="reg-confirm-password"
                        error={validation.errors.confirmPassword}
                    >
                        <div className="relative">
                            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                                id="reg-confirm-password"
                                type={showConfirmPassword ? 'text' : 'password'}
                                value={confirmPassword}
                                aria-invalid={Boolean(validation.errors.confirmPassword)}
                                onBlur={() => validation.handleBlur('confirmPassword', formValues)}
                                onChange={(e) => {
                                    validation.clearFieldError('confirmPassword');
                                    setConfirmPassword(e.target.value);
                                }}
                                placeholder="••••••••"
                                className={`w-full text-sm pl-9 pr-10 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(validation.errors.confirmPassword)
                                )}`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>
                    </FormField>

                    <button
                        type="submit"
                        disabled={isRegistering}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70"
                    >
                        {isRegistering ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Đang xử lý đăng ký...</span>
                            </>
                        ) : (
                            <span>Tạo Tài Khoản</span>
                        )}
                    </button>
                </form>

                <div className="pt-2 text-center text-xs text-gray-500 border-t border-gray-100">
                    Đã có tài khoản?{' '}
                    <Link to="/login" className="text-blue-600 font-bold hover:underline">
                        Đăng nhập ngay
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default Register;
