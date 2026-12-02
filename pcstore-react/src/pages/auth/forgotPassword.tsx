import React, { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Mail, ArrowLeft, CheckCircle2, AlertCircle, Loader2, Lock, Eye, EyeOff } from 'lucide-react';
import { FormField, getFieldBorderClass } from '../../components/common/FormField';
import { useFormValidation, isBlank, isValidEmail } from '../../hooks/useFormValidation';
import { authService } from '../../services/authService';

export const ForgotPassword: React.FC = () => {
    const navigate = useNavigate();
    const [step, setStep] = useState<1 | 2 | 3>(1); // Step 1: Email, Step 2: OTP & New Pass, Step 3: Success

    const [email, setEmail] = useState('');
    const [otp, setOtp] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [loading, setLoading] = useState(false);

    const step1FormRef = useRef<HTMLFormElement>(null);
    const step2FormRef = useRef<HTMLFormElement>(null);

    const step1Validation = useFormValidation<{ email: string }>({
        containerRef: step1FormRef,
        rules: {
            email: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập email đăng ký';
                if (!isValidEmail(val)) return 'Định dạng email không hợp lệ';
                return undefined;
            },
        },
    });

    const step2Values = { otp, newPassword, confirmPassword };
    const step2Validation = useFormValidation<typeof step2Values>({
        containerRef: step2FormRef,
        rules: {
            otp: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập mã xác nhận OTP';
                if (!/^\d{6}$/.test(val.trim())) return 'Mã OTP phải gồm đúng 6 chữ số';
                return undefined;
            },
            newPassword: (val) => {
                if (isBlank(val)) return 'Vui lòng nhập mật khẩu mới';
                if (val.length < 8) return 'Mật khẩu mới phải có ít nhất 8 ký tự';
                return undefined;
            },
            confirmPassword: (val, values) => {
                if (isBlank(val)) return 'Vui lòng xác nhận mật khẩu mới';
                if (val !== values.newPassword) return 'Xác nhận mật khẩu mới không khớp';
                return undefined;
            },
        },
    });

    // Handle Step 1: Send Request via POST /api/auth/forgot-password
    const handleSendResetEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');
        setSuccessMsg('');
        if (!step1Validation.validateAll({ email })) return;

        setLoading(true);
        try {
            await authService.forgotPassword(email.trim());
            setSuccessMsg('Nếu email tồn tại trong hệ thống, mã OTP 6 chữ số đã được gửi tới hộp thư của bạn.');
            step2Validation.resetErrors();
            setStep(2);
        } catch (err: any) {
            setErrorMsg(err?.message || 'Không thể gửi yêu cầu khôi phục mật khẩu. Vui lòng thử lại.');
        } finally {
            setLoading(false);
        }
    };

    // Handle Step 2: Reset Password via POST /api/auth/reset-password
    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');
        if (!step2Validation.validateAll(step2Values)) return;

        setLoading(true);
        try {
            await authService.resetPassword(email.trim(), otp.trim(), newPassword);
            setStep(3);
        } catch (err: any) {
            setErrorMsg(err?.message || 'Không thể đặt lại mật khẩu. Vui lòng kiểm tra mã OTP.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-[450px] mx-auto px-4 py-12">
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
                {/* Header Section */}
                <div className="text-center space-y-1">
                    <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
                        <KeyRound className="w-7 h-7" />
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900">Quên Mật Khẩu</h1>
                    <p className="text-xs text-gray-500">
                        {step === 1 && 'Nhập Email đăng ký để nhận mã khôi phục mật khẩu'}
                        {step === 2 && 'Nhập mã OTP và thiết lập mật khẩu mới của bạn'}
                        {step === 3 && 'Mật khẩu của bạn đã được cập nhật thành công!'}
                    </p>
                </div>

                {/* Error Banner */}
                {errorMsg && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start space-x-2 text-red-600 text-xs animate-in fade-in">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                    </div>
                )}

                {/* Success Banner */}
                {successMsg && step === 2 && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start space-x-2 text-emerald-700 text-xs animate-in fade-in">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{successMsg}</span>
                    </div>
                )}

                {/* STEP 1: Enter Email */}
                {step === 1 && (
                    <form ref={step1FormRef} onSubmit={handleSendResetEmail} noValidate className="space-y-4">
                        <FormField
                            label="Email / Tên đăng nhập"
                            required
                            htmlFor="forgot-email"
                            error={step1Validation.errors.email}
                        >
                            <div className="relative">
                                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                <input
                                    id="forgot-email"
                                    type="text"
                                    value={email}
                                    aria-invalid={Boolean(step1Validation.errors.email)}
                                    onBlur={() => step1Validation.handleBlur('email', { email })}
                                    onChange={(e) => {
                                        step1Validation.clearFieldError('email');
                                        setEmail(e.target.value);
                                    }}
                                    placeholder="user@example.com hoặc username"
                                    className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                        Boolean(step1Validation.errors.email)
                                    )}`}
                                />
                            </div>
                        </FormField>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Đang gửi mã...</span>
                                </>
                            ) : (
                                <span>Gửi Mã Khôi Phục</span>
                            )}
                        </button>
                    </form>
                )}

                {/* STEP 2: Enter OTP & New Password */}
                {step === 2 && (
                    <form ref={step2FormRef} onSubmit={handleResetPassword} noValidate className="space-y-4">
                        <FormField
                            label="Mã xác nhận OTP (6 chữ số)"
                            required
                            htmlFor="forgot-otp"
                            error={step2Validation.errors.otp}
                        >
                            <input
                                id="forgot-otp"
                                type="text"
                                maxLength={6}
                                value={otp}
                                aria-invalid={Boolean(step2Validation.errors.otp)}
                                onBlur={() => step2Validation.handleBlur('otp', step2Values)}
                                onChange={(e) => {
                                    step2Validation.clearFieldError('otp');
                                    setOtp(e.target.value);
                                }}
                                placeholder="123456"
                                className={`w-full text-center tracking-[8px] font-mono text-base py-2.5 border bg-white rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                    Boolean(step2Validation.errors.otp)
                                )}`}
                            />
                        </FormField>

                        <FormField
                            label="Mật khẩu mới"
                            required
                            htmlFor="forgot-new-password"
                            error={step2Validation.errors.newPassword}
                        >
                            <div className="relative">
                                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                <input
                                    id="forgot-new-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={newPassword}
                                    aria-invalid={Boolean(step2Validation.errors.newPassword)}
                                    onBlur={() => step2Validation.handleBlur('newPassword', step2Values)}
                                    onChange={(e) => {
                                        step2Validation.clearFieldError('newPassword');
                                        setNewPassword(e.target.value);
                                    }}
                                    placeholder="Tối thiểu 6 ký tự"
                                    className={`w-full text-sm pl-9 pr-10 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                        Boolean(step2Validation.errors.newPassword)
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
                            label="Xác nhận mật khẩu mới"
                            required
                            htmlFor="forgot-confirm-password"
                            error={step2Validation.errors.confirmPassword}
                        >
                            <div className="relative">
                                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                <input
                                    id="forgot-confirm-password"
                                    type="password"
                                    value={confirmPassword}
                                    aria-invalid={Boolean(step2Validation.errors.confirmPassword)}
                                    onBlur={() => step2Validation.handleBlur('confirmPassword', step2Values)}
                                    onChange={(e) => {
                                        step2Validation.clearFieldError('confirmPassword');
                                        setConfirmPassword(e.target.value);
                                    }}
                                    placeholder="••••••••"
                                    className={`w-full text-sm pl-9 pr-3 py-2.5 border bg-white rounded-md font-sans text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors ${getFieldBorderClass(
                                        Boolean(step2Validation.errors.confirmPassword)
                                    )}`}
                                />
                            </div>
                        </FormField>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Đang cập nhật...</span>
                                </>
                            ) : (
                                <span>Đặt Lai Mật Khẩu</span>
                            )}
                        </button>
                    </form>
                )}

                {/* STEP 3: Success Banner & Go to Login */}
                {step === 3 && (
                    <div className="text-center space-y-4 py-4">
                        <div className="w-16 h-16 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
                            <CheckCircle2 className="w-10 h-10" />
                        </div>
                        <p className="text-xs text-gray-600 leading-relaxed">
                            Mật khẩu của bạn đã được đặt lại thành công. Bây giờ bạn có thể đăng nhập bằng mật khẩu mới!
                        </p>
                        <button
                            onClick={() => navigate('/login')}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3.5 rounded-xl shadow-md transition-all"
                        >
                            Đăng Nhập Ngay
                        </button>
                    </div>
                )}

                {/* Footer Back Link */}
                {step !== 3 && (
                    <div className="pt-2 text-center text-xs text-gray-500 border-t border-gray-100">
                        <Link to="/login" className="inline-flex items-center space-x-1 text-blue-600 font-bold hover:underline">
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Quay lại trang Đăng nhập</span>
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ForgotPassword;
