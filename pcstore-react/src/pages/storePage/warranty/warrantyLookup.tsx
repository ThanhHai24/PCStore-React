import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { escapeHtml } from '../../../utils/sanitize';
import {
  Search,
  Copy,
  Check,
  ExternalLink,
  Printer,
  RefreshCw,
  X,
  AlertCircle,
  SearchX,
  ArrowRightLeft,
  ChevronRight,
  Phone,
  MapPin,
} from 'lucide-react';
import {
  warrantyLookupService,
  WarrantyLookupError,
  type WarrantyLookupResult,
  type WarrantyLookupStatus,
} from '../../../services/warrantyLookupService';

const RECENT_SERIALS_STORAGE_KEY = 'pcstore_recent_warranty_serials';

function formatDateVN(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function formatDateTimeVN(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

function validateSerialInput(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) {
    return 'Vui lòng nhập mã Serial (S/N) để tra cứu.';
  }
  if (clean.length < 3) {
    return 'Mã Serial phải có ít nhất 3 ký tự.';
  }
  if (clean.length > 100) {
    return 'Mã Serial không được vượt quá 100 ký tự.';
  }
  return null;
}

function getStatusMeta(status: WarrantyLookupStatus): {
  label: string;
  shortLabel: string;
  dotClass: string;
  badgeClass: string;
  printBg: string;
  printColor: string;
} {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'Còn thời hạn bảo hành',
        shortLabel: 'Còn bảo hành',
        dotClass: 'bg-emerald-600',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        printBg: '#ecfdf5',
        printColor: '#065f46',
      };
    case 'EXPIRING_SOON':
      return {
        label: 'Sắp hết hạn bảo hành',
        shortLabel: 'Sắp hết hạn',
        dotClass: 'bg-amber-500',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        printBg: '#fffbeb',
        printColor: '#92400e',
      };
    case 'VOIDED':
      return {
        label: 'Đã hủy hiệu lực bảo hành',
        shortLabel: 'Đã thu hồi',
        dotClass: 'bg-slate-500',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
        printBg: '#f1f5f9',
        printColor: '#334155',
      };
    case 'NO_WARRANTY':
      return {
        label: 'Không có bảo hành được kích hoạt',
        shortLabel: 'Không có bảo hành',
        dotClass: 'bg-slate-400',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
        printBg: '#f1f5f9',
        printColor: '#334155',
      };
    case 'EXPIRED':
    default:
      return {
        label: 'Hết bảo hành — Đã hết thời hạn bảo hành',
        shortLabel: 'Hết bảo hành',
        dotClass: 'bg-rose-600',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
        printBg: '#fff1f2',
        printColor: '#9f1239',
      };
  }
}

function getTimelineDotClass(type?: string, badgeColor?: string): string {
  const upperType = (type || '').toUpperCase();
  const color = (badgeColor || '').toLowerCase();
  if (upperType === 'EXPIRED' || upperType === 'REJECT' || upperType === 'REJECTED' || color === 'red') {
    return 'bg-rose-500';
  }
  if (upperType === 'COMPLETE' || upperType === 'REPAIR' || color === 'green' || color === 'emerald') {
    return 'bg-emerald-600';
  }
  if (upperType === 'SALE' || color === 'blue') {
    return 'bg-blue-600';
  }
  if (upperType === 'INTAKE' || upperType === 'INSPECTION' || color === 'amber' || color === 'purple') {
    return 'bg-amber-500';
  }
  return 'bg-slate-400';
}

const DEMO_SAMPLE_SERIALS: Array<{ serial: string; label: string }> = [
  { serial: 'SN-CPU-0100-006', label: 'Còn bảo hành' },
  { serial: 'SN-KB-0320-EXP01', label: 'Hết bảo hành' },
  { serial: 'SN-WIN11-2606-001', label: 'Không có BH (đã bán)' },
  { serial: 'SN-LAP-0010-001', label: 'Không có BH (tồn kho)' },
];

type LookupViewState =
  | { type: 'idle' }
  | { type: 'loading'; serial: string }
  | { type: 'success'; data: WarrantyLookupResult }
  | { type: 'empty'; serial: string; message: string }
  | { type: 'error'; serial: string; message: string; canRetry: boolean };

export const WarrantyLookup: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const lastQueriedSerialRef = useRef<string | null>(null);

  const [serialInput, setSerialInput] = useState<string>('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [viewState, setViewState] = useState<LookupViewState>({ type: 'idle' });
  const [copiedSerial, setCopiedSerial] = useState<boolean>(false);
  const [recentSerials, setRecentSerials] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_SERIALS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setRecentSerials(parsed.slice(0, 5));
        }
      }
    } catch {
      // ignore localStorage read errors
    }
  }, []);

  const saveRecentSerial = useCallback((serial: string) => {
    const clean = serial.trim();
    if (!clean) return;
    setRecentSerials((prev) => {
      const next = [clean, ...prev.filter((s) => s.toUpperCase() !== clean.toUpperCase())].slice(0, 5);
      try {
        localStorage.setItem(RECENT_SERIALS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore localStorage write errors
      }
      return next;
    });
  }, []);

  const performLookup = useCallback(
    async (querySerial: string, updateUrl = true) => {
      const validationMsg = validateSerialInput(querySerial);
      if (validationMsg) {
        setFieldError(validationMsg);
        inputRef.current?.focus();
        return;
      }

      const clean = querySerial.trim();
      setFieldError(null);
      setViewState({ type: 'loading', serial: clean });
      lastQueriedSerialRef.current = clean;

      if (updateUrl) {
        setSearchParams({ serial: clean }, { replace: true });
      }

      try {
        const data = await warrantyLookupService.lookupBySerial(clean);
        setViewState({ type: 'success', data });
        saveRecentSerial(data.serialNumber);
      } catch (err: unknown) {
        if (err instanceof WarrantyLookupError) {
          if (err.kind === 'NOT_FOUND') {
            setViewState({
              type: 'empty',
              serial: clean,
              message: err.message,
            });
            return;
          }
          if (err.kind === 'VALIDATION') {
            setFieldError(err.message);
            setViewState({ type: 'idle' });
            inputRef.current?.focus();
            return;
          }
          setViewState({
            type: 'error',
            serial: clean,
            message: err.message,
            canRetry: err.kind === 'NETWORK' || err.kind === 'SERVER',
          });
          return;
        }

        setViewState({
          type: 'error',
          serial: clean,
          message: 'Đã xảy ra lỗi không xác định khi tra cứu bảo hành. Vui lòng thử lại.',
          canRetry: true,
        });
      }
    },
    [saveRecentSerial, setSearchParams]
  );

  // Auto-lookup when ?serial=... or ?sn=... is present in URL
  useEffect(() => {
    const urlSerial = (searchParams.get('serial') || searchParams.get('sn') || '').trim();
    if (urlSerial && urlSerial !== lastQueriedSerialRef.current) {
      setSerialInput(urlSerial);
      performLookup(urlSerial, false);
    }
  }, [searchParams, performLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(serialInput, true);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSerialInput(e.target.value);
    if (fieldError) {
      setFieldError(null);
    }
  };

  const handleSelectQuickSerial = (sn: string) => {
    setSerialInput(sn);
    setFieldError(null);
    performLookup(sn, true);
  };

  const handleClearRecent = () => {
    setRecentSerials([]);
    try {
      localStorage.removeItem(RECENT_SERIALS_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleCopySerial = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSerial(true);
    setTimeout(() => setCopiedSerial(false), 2000);
  };

  const handlePrintCertificate = (result: WarrantyLookupResult) => {
    const printWin = window.open('', '_blank', 'width=850,height=700');
    if (!printWin) return;
    printWin.opener = null;

    const statusMeta = getStatusMeta(result.warrantyStatus);

    printWin.document.write(`
      <html lang="vi">
        <head>
          <title>Phiếu Bảo Hành Điện Tử - ${escapeHtml(result.serialNumber)}</title>
          <style>
            body { font-family: Inter, Arial, sans-serif; color: #0f172a; padding: 32px; margin: 0; font-size: 13px; }
            .doc { border: 1px solid #cbd5e1; border-radius: 6px; padding: 28px; max-width: 720px; margin: 0 auto; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
            .brand { font-size: 18px; font-weight: 700; color: #0f172a; }
            .sub { font-size: 12px; color: #64748b; margin-top: 2px; }
            .badge { padding: 4px 10px; border-radius: 4px; font-weight: 600; font-size: 12px; background: ${statusMeta.printBg}; color: ${statusMeta.printColor}; border: 1px solid #cbd5e1; }
            .title { font-size: 16px; font-weight: 700; margin: 0 0 18px; color: #0f172a; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
            .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; }
            .label { font-size: 11px; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
            .val { font-size: 14px; font-weight: 600; color: #0f172a; font-variant-numeric: tabular-nums; }
            .mono { font-family: monospace; }
            .dates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
            .footer { margin-top: 20px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
          </style>
        </head>
        <body>
          <div class="doc">
            <div class="header">
              <div>
                <div class="brand">PCSTORE</div>
                <div class="sub">Thông tin bảo hành điện tử</div>
              </div>
              <div class="badge">${escapeHtml(statusMeta.label)}</div>
            </div>
            <h1 class="title">Xác nhận thông tin bảo hành sản phẩm</h1>
            <div class="grid">
              <div class="box">
                <div class="label">Sản phẩm</div>
                <div class="val">${escapeHtml(result.productName)}</div>
                <div class="sub">Mã SP: ${escapeHtml(result.productCode)} · Hãng: ${escapeHtml(result.brandName)}</div>
              </div>
              <div class="box">
                <div class="label">Số Serial (S/N)</div>
                <div class="val mono">${escapeHtml(result.serialNumber)}</div>
                <div class="sub">Đơn hàng: ${escapeHtml(result.maskedOrderCode || '—')}</div>
              </div>
            </div>
            <div class="dates">
              <div class="box">
                <div class="label">Ngày kích hoạt</div>
                <div class="val">${escapeHtml(formatDateVN(result.startDate))}</div>
              </div>
              <div class="box">
                <div class="label">Ngày hết hạn</div>
                <div class="val">${escapeHtml(formatDateVN(result.endDate))}</div>
              </div>
              <div class="box">
                <div class="label">Thời hạn còn lại</div>
                <div class="val">${
                  result.warrantyStatus === 'NO_WARRANTY'
                    ? 'Không có bảo hành'
                    : result.warrantyStatus === 'VOIDED'
                      ? 'Đã hủy'
                      : result.remainingDays > 0
                        ? `${result.remainingDays} ngày`
                        : 'Hết bảo hành'
                }</div>
              </div>
            </div>
            <div class="box">
              <div class="label">Chính sách áp dụng</div>
              <div class="val">${escapeHtml(result.policyName)}${result.durationDays > 0 ? ` (${result.durationMonths} tháng / ${result.durationDays} ngày)` : ''}</div>
              ${result.policyDescription ? `<div class="sub" style="margin-top:4px;">${escapeHtml(result.policyDescription)}</div>` : ''}
            </div>
            <div class="footer">
              <span>Trích xuất lúc: ${new Date().toLocaleString('vi-VN')}</span>
              <span>Hotline hỗ trợ: 0912.345.999</span>
            </div>
          </div>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const isLoading = viewState.type === 'loading';
  const result = viewState.type === 'success' ? viewState.data : null;

  return (
    <div className="max-w-[1250px] mx-auto px-4 py-6 space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 flex items-center gap-1.5">
        <Link to="/" className="hover:text-slate-900 transition-colors">
          Trang chủ
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-900 font-medium">Tra cứu bảo hành</span>
      </nav>

      {/* Top Search Panel */}
      <section className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Tra cứu bảo hành sản phẩm
          </h1>
          <p className="text-sm text-slate-600">
            Nhập mã số Serial (S/N) in trên tem sản phẩm, vỏ hộp hoặc hóa đơn để kiểm tra thời hạn và lịch sử bảo hành.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2.5">
            <div className="flex-1 min-w-0">
              <label htmlFor="warranty-serial-input" className="sr-only">
                Mã số Serial (S/N)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="warranty-serial-input"
                  ref={inputRef}
                  type="text"
                  value={serialInput}
                  onChange={handleInputChange}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? 'warranty-serial-error' : undefined}
                  placeholder="Nhập mã Serial (VD: SN-AMZ-MB-0441-001)"
                  autoComplete="off"
                  spellCheck={false}
                  className={`w-full h-10 pl-9 pr-9 rounded-md border text-sm font-mono tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-colors ${
                    fieldError
                      ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                  }`}
                />
                {serialInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSerialInput('');
                      setFieldError(null);
                      inputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                    aria-label="Xóa mã Serial"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {fieldError && (
                <p
                  id="warranty-serial-error"
                  role="alert"
                  className="mt-1.5 text-xs text-rose-600 font-medium"
                >
                  {fieldError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="h-10 px-5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Đang tra cứu...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Tra cứu</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Demo Sample Serials & Recent Serials */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-slate-500">Tra cứu mẫu:</span>
          {DEMO_SAMPLE_SERIALS.map((item) => (
            <button
              key={item.serial}
              type="button"
              onClick={() => handleSelectQuickSerial(item.serial)}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <span className="font-mono tabular-nums font-medium text-slate-900">{item.serial}</span>
              <span className="text-[11px] text-slate-500">({item.label})</span>
            </button>
          ))}
        </div>

        {/* Recent Serials */}
        {recentSerials.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
            <span className="text-slate-500">Gần đây:</span>
            {recentSerials.map((sn) => (
              <button
                key={sn}
                type="button"
                onClick={() => handleSelectQuickSerial(sn)}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-slate-700 font-mono tabular-nums transition-colors cursor-pointer"
              >
                {sn}
              </button>
            ))}
            <button
              type="button"
              onClick={handleClearRecent}
              className="text-slate-500 hover:text-slate-800 underline underline-offset-2 ml-1 cursor-pointer"
            >
              Xóa lịch sử
            </button>
          </div>
        )}
      </section>

      {/* Loading Skeleton */}
      {viewState.type === 'loading' && (
        <section
          aria-busy="true"
          aria-label="Đang tải dữ liệu bảo hành"
          className="bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-5 w-44 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-56 bg-slate-100 rounded animate-pulse" />
            </div>
            <div className="h-8 w-32 bg-slate-100 rounded animate-pulse" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="p-4 space-y-2">
                <div className="h-3.5 w-24 bg-slate-100 rounded animate-pulse" />
                <div className="h-6 w-28 bg-slate-200 rounded animate-pulse" />
              </div>
            ))}
          </div>
          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="h-4 w-36 bg-slate-200 rounded animate-pulse" />
              <div className="h-28 w-full bg-slate-100 rounded animate-pulse" />
            </div>
            <div className="lg:col-span-5 space-y-3">
              <div className="h-4 w-36 bg-slate-200 rounded animate-pulse" />
              <div className="h-28 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
        </section>
      )}

      {/* Empty / Not Found State */}
      {viewState.type === 'empty' && (
        <section className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
          <div className="flex items-start gap-3">
            <SearchX className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Không tìm thấy thông tin bảo hành cho mã{' '}
                <span className="font-mono tabular-nums">&ldquo;{viewState.serial}&rdquo;</span>
              </h2>
              <p className="text-sm text-slate-600">{viewState.message}</p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-medium text-slate-800">Kiểm tra lại trước khi thử lại:</div>
            <ul className="list-disc list-inside space-y-1">
              <li>Nhập đúng dãy ký tự chữ và số ngay dưới mã vạch (S/N), phân biệt chữ O và số 0.</li>
              <li>Không nhập mã vạch EAN/UPC hoặc tên model sản phẩm vào ô tra cứu Serial.</li>
              <li>Đơn hàng vừa hoàn tất có thể cần vài phút để đồng bộ dữ liệu kích hoạt bảo hành.</li>
            </ul>
          </div>
        </section>
      )}

      {/* Server / Network Error State */}
      {viewState.type === 'error' && (
        <section
          role="alert"
          className="bg-white border border-rose-200 rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Không thể tra cứu dữ liệu bảo hành
              </h2>
              <p className="text-sm text-slate-600">{viewState.message}</p>
            </div>
          </div>
          {viewState.canRetry && (
            <button
              type="button"
              onClick={() => performLookup(viewState.serial, false)}
              className="h-9 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
          )}
        </section>
      )}

      {/* Lookup Result */}
      {result && (() => {
        const statusMeta = getStatusMeta(result.warrantyStatus);
        return (
          <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
            {/* Result Header Bar */}
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                    {statusMeta.label}
                  </span>
                  {result.replacementSerial && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium">
                      <ArrowRightLeft className="w-3 h-3 text-slate-500" />
                      Serial thay thế
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Serial (S/N):</span>
                  <span className="font-mono tabular-nums text-base font-semibold text-slate-900 break-all">
                    {result.serialNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopySerial(result.serialNumber)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                  >
                    {copiedSerial ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {result.warrantyStatus !== 'NO_WARRANTY' && (
                <button
                  type="button"
                  onClick={() => handlePrintCertificate(result)}
                  className="h-9 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  <span>In phiếu bảo hành</span>
                </button>
              )}
            </div>

            {/* Contextual Status Banner for NO_WARRANTY / EXPIRED / VOIDED */}
            {result.warrantyStatus === 'NO_WARRANTY' && (
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
                <AlertCircle className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-900">Không có bảo hành được kích hoạt:</span>{' '}
                  Thiết bị này hiện chưa có gói bảo hành điện tử được kích hoạt trên hệ thống (chưa hoàn tất xuất bán hoặc thuộc sản phẩm không áp dụng bảo hành phần cứng).
                </div>
              </div>
            )}

            {result.warrantyStatus === 'EXPIRED' && (
              <div className="px-5 py-3 bg-rose-50/80 border-b border-rose-200 flex items-start gap-2.5 text-xs text-rose-900">
                <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold">Sản phẩm đã hết bảo hành:</span>{' '}
                  Thời hạn bảo hành chính hãng đã kết thúc vào ngày{' '}
                  <strong className="font-mono tabular-nums">{formatDateVN(result.endDate)}</strong>.
                  Toàn bộ thông tin bảo hành trước đây được hiển thị bên dưới; quý khách vẫn có thể mang thiết bị đến trung tâm kỹ thuật PCStore để được kiểm tra và sửa chữa dịch vụ.
                </div>
              </div>
            )}

            {result.warrantyStatus === 'VOIDED' && (
              <div className="px-5 py-3 bg-slate-100 border-b border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
                <AlertCircle className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-900">Gói bảo hành đã thu hồi:</span>{' '}
                  Hiệu lực bảo hành của mã Serial này đã bị hủy hoặc chấm dứt trên hệ thống.
                </div>
              </div>
            )}

            {/* Retired By 1:1 Exchange Notice */}
            {result.retiredByExchange && (
              <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800">
                <div>
                  <span className="font-semibold">Serial đã thu hồi (Đổi mới 1:1): </span>
                  Serial này đã được thu hồi lỗi NSX trong quy trình đổi mới 1:1 và không còn hiệu lực tiếp nhận bảo hành mới.
                  {result.currentActiveSerialNumber && (
                    <>
                      {' '}Serial đang còn hiệu lực thay thế:{' '}
                      <span className="font-mono font-semibold text-amber-950">{result.currentActiveSerialNumber}</span>.
                    </>
                  )}
                </div>
                {result.currentActiveSerialNumber && result.currentActiveSerialNumber !== result.serialNumber && (
                  <button
                    type="button"
                    onClick={() => handleSelectQuickSerial(result.currentActiveSerialNumber!)}
                    className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                  >
                    Tra cứu Serial mới
                  </button>
                )}
              </div>
            )}

            {/* Replacement Serial Notice */}
            {result.replacementSerial && (result.originalSerialNumber || result.replacedInRequestCode) && (
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Đây là linh kiện/thiết bị được cấp thay thế trong quá trình bảo hành.</span>
                  {result.originalSerialNumber && (
                    <span>
                      Serial gốc:{' '}
                      <button
                        type="button"
                        onClick={() => handleSelectQuickSerial(result.originalSerialNumber!)}
                        className="font-mono tabular-nums font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {result.originalSerialNumber}
                      </button>
                    </span>
                  )}
                  {result.replacedInRequestCode && (
                    <span>
                      Mã phiếu:{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {result.replacedInRequestCode}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Key Warranty Dates & Duration Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
              <div className="p-4">
                <div className="text-xs text-slate-500">Ngày kích hoạt</div>
                <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                  {result.warrantyStatus === 'NO_WARRANTY' ? 'Chưa kích hoạt' : formatDateVN(result.startDate)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Ngày hết hạn</div>
                <div
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    result.warrantyStatus === 'EXPIRED' ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {result.warrantyStatus === 'NO_WARRANTY' ? 'Không áp dụng' : formatDateVN(result.endDate)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Thời hạn còn lại</div>
                <div
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    result.warrantyStatus === 'EXPIRED'
                      ? 'text-rose-700'
                      : result.warrantyStatus === 'NO_WARRANTY' || result.warrantyStatus === 'VOIDED'
                        ? 'text-slate-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {result.warrantyStatus === 'NO_WARRANTY'
                    ? 'Không có bảo hành'
                    : result.warrantyStatus === 'VOIDED'
                      ? 'Đã hủy'
                      : result.warrantyStatus === 'EXPIRED' || result.remainingDays <= 0
                        ? 'Hết bảo hành'
                        : `${result.remainingDays} ngày`}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Số lượt bảo hành</div>
                <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                  {result.totalRequests} lần
                </div>
              </div>
            </div>

            {/* Main Details Grid */}
            <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Product Info, Policies, Specs */}
              <div className="lg:col-span-7 space-y-6 min-w-0">
                {/* Product Info */}
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">Thông tin thiết bị</h2>
                  <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-md border border-slate-200 bg-white">
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-md border border-slate-200 bg-slate-50 p-2 flex items-center justify-center shrink-0">
                      <img
                        src={result.productImage}
                        alt={result.productName}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>
                          Hãng: <strong className="font-medium text-slate-800">{result.brandName}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          Danh mục: <strong className="font-medium text-slate-800">{result.categoryName}</strong>
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          Mã SP: <strong className="font-medium text-slate-800">{result.productCode}</strong>
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 leading-snug">
                        {result.productName}
                      </h3>

                      {result.productPrice && result.productPrice > 0 && (
                        <div className="text-xs text-slate-500 tabular-nums">
                          Giá niêm yết:{' '}
                          <span className="font-semibold text-slate-900">
                            {result.productPrice.toLocaleString('vi-VN')}đ
                          </span>
                        </div>
                      )}

                      {result.productId && (
                        <div className="pt-1">
                          <Link
                            to={`/product/${result.productId}`}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
                          >
                            <span>Xem trang sản phẩm</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Applied Warranty Policies */}
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">Chính sách bảo hành áp dụng</h2>
                  {result.policies.length > 0 ? (
                    <div className="border border-slate-200 rounded-md overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="py-2.5 px-3 font-medium">Gói chính sách</th>
                            <th className="py-2.5 px-3 font-medium whitespace-nowrap">Thời hạn</th>
                            <th className="py-2.5 px-3 font-medium whitespace-nowrap">Hiệu lực</th>
                            <th className="py-2.5 px-3 font-medium whitespace-nowrap">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {result.policies.map((pol, idx) => {
                            const pMeta = getStatusMeta(pol.status);
                            return (
                              <tr key={pol.warrantyId || pol.policyId || idx} className="align-top">
                                <td className="py-2.5 px-3">
                                  <div className="font-medium text-slate-900">{pol.policyName}</div>
                                  {pol.policyDescription && (
                                    <p className="text-slate-500 mt-0.5 leading-relaxed">
                                      {pol.policyDescription}
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-700">
                                  {pol.durationDays > 0
                                    ? `${pol.durationMonths} tháng (${pol.durationDays} ngày)`
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-700">
                                  {formatDateVN(pol.startDate)} – {formatDateVN(pol.endDate)}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium ${pMeta.badgeClass}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                                    {pMeta.shortLabel}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : result.warrantyStatus === 'NO_WARRANTY' ? (
                    <div className="p-4 rounded-md border border-slate-200 bg-slate-50/60 text-xs space-y-1">
                      <div className="font-medium text-slate-900">Không có bảo hành được kích hoạt</div>
                      <p className="text-slate-600 leading-relaxed">
                        Không có gói chính sách bảo hành nào được kích hoạt cho thiết bị này trên hệ thống.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-md border border-slate-200 bg-slate-50/50 text-xs space-y-1">
                      <div className="font-medium text-slate-900">{result.policyName}</div>
                      {result.policyDescription && (
                        <p className="text-slate-600 leading-relaxed">{result.policyDescription}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Product Specifications */}
                {result.specifications.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold text-slate-900">Thông số kỹ thuật</h2>
                    <div className="border border-slate-200 rounded-md overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <tbody className="divide-y divide-slate-200">
                          {result.specifications.slice(0, 6).map((spec, idx) => (
                            <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                              <th className="py-2 px-3 font-medium text-slate-600 w-1/3 align-top">
                                {spec.key}
                              </th>
                              <td className="py-2 px-3 text-slate-900 align-top">
                                {spec.name}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Ownership Metadata & Timeline */}
              <div className="lg:col-span-5 space-y-6 min-w-0">
                {/* Ownership & Purchase Details */}
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">Chi tiết kích hoạt & đơn hàng</h2>
                  <dl className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Chính sách chuẩn</dt>
                      <dd className="font-medium text-slate-900 text-right">{result.policyName}</dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Thời hạn gói</dt>
                      <dd className="font-medium text-slate-900 tabular-nums text-right">
                        {result.durationDays > 0
                          ? `${result.durationMonths} tháng (${result.durationDays} ngày)`
                          : '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Ngày mua hàng</dt>
                      <dd className="font-medium text-slate-900 tabular-nums text-right">
                        {formatDateVN(result.purchaseDate)}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Mã đơn hàng</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 text-right">
                        {result.maskedOrderCode || '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Khách hàng</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {result.maskedCustomerName || '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500">Số điện thoại</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 text-right">
                        {result.maskedCustomerPhone || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Warranty Timeline */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Lịch sử bảo hành</h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {result.timeline.length} sự kiện
                    </span>
                  </div>

                  {result.timeline.length > 0 ? (
                    <ol className="relative border-l border-slate-200 ml-2 space-y-4 pl-5 py-1">
                      {result.timeline.map((event, idx) => (
                        <li key={event.id || idx} className="relative">
                          <span
                            className={`absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${getTimelineDotClass(
                              event.type,
                              event.badgeColor
                            )}`}
                          />
                          <div className="border border-slate-200 rounded-md p-3 bg-white space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-slate-900">
                                {event.title}
                              </span>
                              <time className="text-[11px] font-mono tabular-nums text-slate-500">
                                {formatDateTimeVN(event.timestamp)}
                              </time>
                            </div>
                            {event.description && (
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {event.description}
                              </p>
                            )}
                            {event.actor && (
                              <div className="text-[11px] text-slate-500">
                                Thực hiện: <span className="text-slate-700 font-medium">{event.actor}</span>
                              </div>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="border border-slate-200 rounded-md p-4 text-xs text-slate-500 bg-slate-50/50">
                      {result.warrantyStatus === 'NO_WARRANTY'
                        ? 'Thiết bị chưa được kích hoạt bảo hành và chưa phát sinh lịch sử bảo hành.'
                        : 'Chưa ghi nhận lịch sử tiếp nhận bảo hành cho mã Serial này.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Bottom Reference: How to Find Serial & Service Center */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <div className="md:col-span-7 bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Vị trí tìm mã Serial (S/N)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
            <div className="space-y-1">
              <div className="font-medium text-slate-900">1. Trên vỏ hộp</div>
              <p className="leading-relaxed">
                Tem mã vạch của nhà sản xuất ở mặt hông vỏ hộp, dòng ký hiệu <strong className="text-slate-800">S/N</strong> hoặc <strong className="text-slate-800">Serial No.</strong>
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-medium text-slate-900">2. Trên thân thiết bị</div>
              <p className="leading-relaxed">
                Tem dán trên backplate VGA, khe nguồn 24-pin mainboard, mặt sau màn hình/laptop hoặc thân SSD/RAM.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-medium text-slate-900">3. Trên phiếu xuất kho</div>
              <p className="leading-relaxed">
                Mã Serial được in trên phiếu xuất kho kiêm bảo hành hoặc trong mục chi tiết đơn hàng của tài khoản.
              </p>
            </div>
          </div>
        </div>

        <div className="md:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Trung tâm tiếp nhận bảo hành
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">08:30 – 20:30</span>
          </div>
          <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-medium text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>TT Bảo hành Hà Nội - Cơ sở 1</span>
              </div>
              <div className="text-slate-600 pl-5">123, Hà Nội</div>
            </div>
            <a
              href="tel:0912345999"
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium tabular-nums shrink-0 transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-slate-600" />
              <span>0912.345.999</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WarrantyLookup;
