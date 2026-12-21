import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
    RotateCcw,
    Download,
    BarChart3,
    Layers,
    Award,
    Clock,
    FileSpreadsheet,
    Eye,
    Cpu,
    Printer,
    RefreshCw,
    CreditCard,
    Loader2,
} from 'lucide-react';
import {
    ResponsiveContainer,
    ComposedChart,
    BarChart,
    AreaChart,
    Bar,
    Line,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
} from 'recharts';
import { DataTable, type Column } from '../../../../components/admin/common/table';
import { AdminModal, AdminModalFooter } from '../../../../components/admin/common/modal';
import { useToast } from '../../../../components/admin/common/toast';
import { SelectDropdown } from '../../../../components/admin/common/selectDropdown';
import { adminAnalyticsService } from '../../../../services/adminAnalyticsService';
import { adminCategoryService } from '../../../../services/adminCategoryService';
import { adminBrandService } from '../../../../services/adminBrandService';
import type {
    GroupByTime,
    ComparePeriod,
    TimeSeriesPointDto,
    PeriodComparisonDto,
    BrandBreakdownDto,
    CategoryBreakdownDto,
    PaymentMethodBreakdownDto,
    ProductMatrixDto,
    DashboardKpiResponse,
} from '../../../../types/adminAnalytics';
import type { CategoryResponse } from '../../../../types/adminCategory';
import type { BrandResponse } from '../../../../types/adminBrand';
import { formatVND, formatCompactVND, formatNumber } from '../../../../utils/format';
import { formatDateVN as formatDateVNUtil } from '../../../../utils/date';

const formatDateVN = (isoDate: string): string => formatDateVNUtil(isoDate, '');

type ChartMode = 'COMPOSED' | 'BAR' | 'AREA';
type PeriodGrouping = 'DAY' | 'MONTH' | 'QUARTER' | 'YEAR';
type ReportDimensionTab = 'TIME' | 'CATEGORY' | 'BRAND' | 'PAYMENT_METHOD' | 'PRODUCT';

interface AggregatedRevenueRow {
    id: string;
    name: string;
    subLabel?: string;
    badgeText?: string;
    completedOrders: number | null;
    unitsSold: number | null;
    netRevenue: number;
    cogs: number | null;
    grossProfit: number | null;
    grossMarginPercent: number | null;
    sharePercent: number;
    currentStock?: number;
    warrantyCount?: number;
    sortOrder?: string | number;
}

interface TimeSeriesChartPoint {
    key: string;
    periodLabel: string;
    sortKey: string;
    netRevenue: number;
    cogs: number;
    grossProfit: number;
    grossMarginPercent: number;
    completedOrders: number;
}

function getQuarterKeyAndLabel(timeBucket: string): { key: string; label: string; sortKey: string } {
    const match = /^(\d{4})-(\d{2})/.exec(timeBucket);
    if (!match) {
        return { key: timeBucket, label: timeBucket, sortKey: timeBucket };
    }
    const year = match[1];
    const month = Number(match[2]);
    const quarter = Math.ceil(month / 3);
    const key = `${year}-Q${quarter}`;
    return { key, label: `Quý ${quarter}/${year}`, sortKey: key };
}

export default function RevenueReportPage() {
    const { toast } = useToast();

    const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
    const currentYear = useMemo(() => new Date().getFullYear(), []);
    const startOfYearStr = `${currentYear}-01-01`;

    // ==================== 1. FILTER BAR STATES ====================
    const [fromDate, setFromDate] = useState<string>(startOfYearStr);
    const [toDate, setToDate] = useState<string>(todayStr);
    const [periodGroup, setPeriodGroup] = useState<PeriodGrouping>('MONTH');
    const [compareWith, setCompareWith] = useState<ComparePeriod>('PREVIOUS_PERIOD');
    const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
    const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
    const [selectedProduct, setSelectedProduct] = useState<string>('ALL');

    // Quick preset date ranges
    const [activeDatePreset, setActiveDatePreset] = useState<string>('THIS_YEAR');

    // Filter options from Backend
    const [categories, setCategories] = useState<CategoryResponse[]>([]);
    const [brands, setBrands] = useState<BrandResponse[]>([]);

    // ==================== 2. CHART & TABLE STATES ====================
    const [chartMode, setChartMode] = useState<ChartMode>('COMPOSED');
    const [activeDimensionTab, setActiveDimensionTab] = useState<ReportDimensionTab>('TIME');
    const [tableSearchQuery, setTableSearchQuery] = useState<string>('');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(10);

    // Drill-down modal state
    const [drilldownRow, setDrilldownRow] = useState<AggregatedRevenueRow | null>(null);

    // Backend Analytics Live API States
    const [backendKpi, setBackendKpi] = useState<DashboardKpiResponse | null>(null);
    const [backendTrend, setBackendTrend] = useState<TimeSeriesPointDto[]>([]);
    const [backendComparison, setBackendComparison] = useState<PeriodComparisonDto | null>(null);
    const [backendCategoryList, setBackendCategoryList] = useState<CategoryBreakdownDto[]>([]);
    const [backendBrandList, setBackendBrandList] = useState<BrandBreakdownDto[]>([]);
    const [backendPaymentMethods, setBackendPaymentMethods] = useState<PaymentMethodBreakdownDto[]>([]);
    const [backendMatrix, setBackendMatrix] = useState<ProductMatrixDto[]>([]);
    const [isApiLoading, setIsApiLoading] = useState<boolean>(true);

    // Load real Category & Brand options for filter dropdowns once on mount
    useEffect(() => {
        let isMounted = true;
        const loadFilterOptions = async () => {
            const [catRes, brandRes] = await Promise.allSettled([
                adminCategoryService.getAllCategories({ size: 200 }),
                adminBrandService.getAllBrands({ size: 200 }),
            ]);
            if (!isMounted) return;
            if (catRes.status === 'fulfilled') {
                setCategories(catRes.value.content || []);
            }
            if (brandRes.status === 'fulfilled') {
                setBrands(brandRes.value.content || []);
            }
        };
        loadFilterOptions();
        return () => {
            isMounted = false;
        };
    }, []);

    // Fetch all live analytics endpoints immediately on mount & whenever filters change
    const fetchBackendAnalytics = useCallback(async () => {
        setIsApiLoading(true);
        try {
            const backendGroupBy: GroupByTime =
                periodGroup === 'QUARTER' ? 'MONTH' : (periodGroup as GroupByTime);
            const categoryId = selectedCategory !== 'ALL' ? Number(selectedCategory) : undefined;
            const brandId = selectedBrand !== 'ALL' ? Number(selectedBrand) : undefined;

            const filter = {
                startDate: fromDate,
                endDate: toDate,
                groupBy: backendGroupBy,
                categoryId: Number.isFinite(categoryId) ? categoryId : undefined,
                brandId: Number.isFinite(brandId) ? brandId : undefined,
            };

            const [kpiRes, trendRes, compRes, catRes, brandRes, payRes, matrixRes] =
                await Promise.allSettled([
                    adminAnalyticsService.getDashboardKpis(filter),
                    adminAnalyticsService.getRevenueTrend(filter),
                    adminAnalyticsService.compareRevenue({ ...filter, compareWith }),
                    adminAnalyticsService.getRevenueByCategory(filter),
                    adminAnalyticsService.getRevenueByBrand(filter, 50),
                    adminAnalyticsService.getRevenueByPaymentMethod(filter),
                    adminAnalyticsService.getProductPerformanceMatrix(filter),
                ]);

            if (kpiRes.status === 'fulfilled') setBackendKpi(kpiRes.value);
            else setBackendKpi(null);

            if (trendRes.status === 'fulfilled') setBackendTrend(trendRes.value || []);
            else setBackendTrend([]);

            if (compRes.status === 'fulfilled') setBackendComparison(compRes.value);
            else setBackendComparison(null);

            if (catRes.status === 'fulfilled') setBackendCategoryList(catRes.value || []);
            else setBackendCategoryList([]);

            if (brandRes.status === 'fulfilled') setBackendBrandList(brandRes.value || []);
            else setBackendBrandList([]);

            if (payRes.status === 'fulfilled') setBackendPaymentMethods(payRes.value || []);
            else setBackendPaymentMethods([]);

            if (matrixRes.status === 'fulfilled') setBackendMatrix(matrixRes.value || []);
            else setBackendMatrix([]);
        } finally {
            setIsApiLoading(false);
        }
    }, [fromDate, toDate, periodGroup, compareWith, selectedCategory, selectedBrand]);

    useEffect(() => {
        fetchBackendAnalytics();
    }, [fetchBackendAnalytics]);

    // Filter product matrix by selectedProduct (client-side SKU filter)
    const filteredMatrix = useMemo(() => {
        if (selectedProduct === 'ALL') return backendMatrix;
        return backendMatrix.filter((m) => String(m.productId) === selectedProduct);
    }, [backendMatrix, selectedProduct]);

    // Quick preset date ranges (dynamic relative to today)
    const handleApplyDatePreset = (preset: string) => {
        setActiveDatePreset(preset);
        setCurrentPage(1);
        const now = new Date();
        const end = now.toISOString().slice(0, 10);
        setToDate(end);

        if (preset === 'LAST_30_DAYS') {
            setFromDate(new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10));
            setPeriodGroup('DAY');
        } else if (preset === 'THIS_QUARTER') {
            const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
            const qStart = new Date(now.getFullYear(), qStartMonth, 1);
            const y = qStart.getFullYear();
            const m = String(qStart.getMonth() + 1).padStart(2, '0');
            setFromDate(`${y}-${m}-01`);
            setPeriodGroup('DAY');
        } else if (preset === 'LAST_6_MONTHS') {
            const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
            const y = sixMonthsAgo.getFullYear();
            const m = String(sixMonthsAgo.getMonth() + 1).padStart(2, '0');
            setFromDate(`${y}-${m}-01`);
            setPeriodGroup('MONTH');
        } else if (preset === 'THIS_YEAR') {
            setFromDate(`${now.getFullYear()}-01-01`);
            setPeriodGroup('MONTH');
        } else if (preset === 'ALL_TIME') {
            setFromDate(`${now.getFullYear() - 1}-01-01`);
            setPeriodGroup('QUARTER');
        }
    };

    const handleResetFilters = () => {
        setFromDate(startOfYearStr);
        setToDate(todayStr);
        setPeriodGroup('MONTH');
        setCompareWith('PREVIOUS_PERIOD');
        setSelectedCategory('ALL');
        setSelectedBrand('ALL');
        setSelectedProduct('ALL');
        setActiveDatePreset('THIS_YEAR');
        setTableSearchQuery('');
        setCurrentPage(1);
        toast.info('Đã đặt lại toàn bộ bộ lọc báo cáo doanh thu về mặc định.');
    };

    // ==================== 3. KPI METRICS CALCULATION ====================
    const kpiMetrics = useMemo(() => {
        // Nếu người dùng chọn lọc 1 SKU cụ thể, tính KPI tổng hợp từ SKU đó
        if (selectedProduct !== 'ALL') {
            const selectedSku = backendMatrix.find((m) => String(m.productId) === selectedProduct);
            const netActualRevenue = selectedSku?.revenue ?? 0;
            const cogs = selectedSku?.cogs ?? 0;
            const grossProfit = selectedSku?.grossProfit ?? Math.max(0, netActualRevenue - cogs);
            const grossMarginPercentage =
                selectedSku?.grossMarginPercentage ??
                (netActualRevenue > 0 ? (grossProfit / netActualRevenue) * 100 : 0);
            const totalUnitsSold = selectedSku?.quantitySold ?? 0;
            const cogsRate = netActualRevenue > 0 ? (cogs / netActualRevenue) * 100 : 0;

            return {
                netActualRevenue,
                cogs,
                cogsRate,
                grossProfit,
                grossMarginPercentage,
                completedOrdersCount: 0,
                processingOrderCount: backendKpi?.processingOrderCount ?? 0,
                totalUnitsSold,
                avgOrderValue: 0,
                prevNetRevenue: 0,
                growthDiff: 0,
                growthPercent: 0,
                comparedPeriodLabel: 'Không áp dụng khi lọc 1 SKU',
            };
        }

        const netActualRevenue = backendKpi?.totalRevenue ?? backendComparison?.currentRevenue ?? 0;
        const grossProfit = backendKpi?.grossProfit ?? 0;
        const cogs = Math.max(0, netActualRevenue - grossProfit);
        const grossMarginPercentage =
            backendKpi?.grossMarginPercentage ??
            (netActualRevenue > 0 ? (grossProfit / netActualRevenue) * 100 : 0);
        const cogsRate = netActualRevenue > 0 ? (cogs / netActualRevenue) * 100 : 0;
        const completedOrdersCount = Number(backendKpi?.totalPaidInvoices ?? 0);
        const processingOrderCount = Number(backendKpi?.processingOrderCount ?? 0);
        const totalUnitsSold = Number(backendKpi?.totalProductsSold ?? 0);
        const avgOrderValue =
            completedOrdersCount > 0 ? netActualRevenue / completedOrdersCount : 0;

        const prevNetRevenue = backendComparison?.comparedRevenue ?? 0;
        const growthDiff = backendComparison?.growthAmount ?? netActualRevenue - prevNetRevenue;
        const growthPercent = backendComparison?.growthRatePercentage ?? 0;
        const comparedPeriodLabel =
            backendComparison?.comparedPeriodLabel ||
            (compareWith === 'SAME_PERIOD_LAST_YEAR' ? 'Cùng kỳ năm trước' : 'Kỳ liền trước');

        return {
            netActualRevenue,
            cogs,
            cogsRate,
            grossProfit,
            grossMarginPercentage,
            completedOrdersCount,
            processingOrderCount,
            totalUnitsSold,
            avgOrderValue,
            prevNetRevenue,
            growthDiff,
            growthPercent,
            comparedPeriodLabel,
        };
    }, [backendKpi, backendComparison, backendMatrix, selectedProduct, compareWith]);

    // ==================== 4. MAIN TIME-SERIES CHART DATA ====================
    const timeSeriesChartData = useMemo<TimeSeriesChartPoint[]>(() => {
        if (backendTrend.length === 0) return [];

        if (periodGroup === 'QUARTER') {
            const quarterMap = new Map<string, TimeSeriesChartPoint>();
            backendTrend.forEach((p) => {
                const { key, label, sortKey } = getQuarterKeyAndLabel(p.timeBucket);
                const existing = quarterMap.get(key) || {
                    key,
                    periodLabel: label,
                    sortKey,
                    netRevenue: 0,
                    cogs: 0,
                    grossProfit: 0,
                    grossMarginPercent: 0,
                    completedOrders: 0,
                };
                const rev = Number(p.revenue || 0);
                const cogsVal = Number(p.cogs || 0);
                const gpVal =
                    p.grossProfit !== undefined && p.grossProfit !== null
                        ? Number(p.grossProfit)
                        : Math.max(0, rev - cogsVal);

                existing.netRevenue += rev;
                existing.cogs += cogsVal;
                existing.grossProfit += gpVal;
                existing.completedOrders += Number(p.orderCount || 0);
                existing.grossMarginPercent =
                    existing.netRevenue > 0
                        ? (existing.grossProfit / existing.netRevenue) * 100
                        : 0;
                quarterMap.set(key, existing);
            });
            return Array.from(quarterMap.values()).sort((a, b) =>
                a.sortKey.localeCompare(b.sortKey)
            );
        }

        return backendTrend.map((p) => {
            const rev = Number(p.revenue || 0);
            const cogsVal = Number(p.cogs || 0);
            const gpVal =
                p.grossProfit !== undefined && p.grossProfit !== null
                    ? Number(p.grossProfit)
                    : Math.max(0, rev - cogsVal);

            return {
                key: p.timeBucket,
                periodLabel: p.label,
                sortKey: p.timeBucket,
                netRevenue: rev,
                cogs: cogsVal,
                grossProfit: gpVal,
                grossMarginPercent: rev > 0 ? (gpVal / rev) * 100 : 0,
                completedOrders: Number(p.orderCount || 0),
            };
        });
    }, [backendTrend, periodGroup]);

    // Pre-aggregate matrix by Category name & Brand name so CATEGORY & BRAND tabs also show Units, COGS, Gross Profit
    const matrixStatsByCategory = useMemo(() => {
        const map = new Map<string, { units: number; cogs: number; grossProfit: number; skuCount: number }>();
        filteredMatrix.forEach((m) => {
            const key = (m.categoryName || '').trim().toLowerCase();
            if (!key) return;
            const prev = map.get(key) || { units: 0, cogs: 0, grossProfit: 0, skuCount: 0 };
            prev.units += Number(m.quantitySold || 0);
            prev.cogs += Number(m.cogs || 0);
            prev.grossProfit += Number(m.grossProfit || 0);
            prev.skuCount += 1;
            map.set(key, prev);
        });
        return map;
    }, [filteredMatrix]);

    const matrixStatsByBrand = useMemo(() => {
        const map = new Map<string, { units: number; cogs: number; grossProfit: number; skuCount: number }>();
        filteredMatrix.forEach((m) => {
            const key = (m.brandName || '').trim().toLowerCase();
            if (!key) return;
            const prev = map.get(key) || { units: 0, cogs: 0, grossProfit: 0, skuCount: 0 };
            prev.units += Number(m.quantitySold || 0);
            prev.cogs += Number(m.cogs || 0);
            prev.grossProfit += Number(m.grossProfit || 0);
            prev.skuCount += 1;
            map.set(key, prev);
        });
        return map;
    }, [filteredMatrix]);

    // ==================== 5. MULTI-DIMENSIONAL DATATABLE AGGREGATION ====================
    const aggregatedTableRows = useMemo<AggregatedRevenueRow[]>(() => {
        const totalNetAll =
            kpiMetrics.netActualRevenue ||
            timeSeriesChartData.reduce((s, p) => s + p.netRevenue, 0) ||
            1;

        if (activeDimensionTab === 'TIME') {
            const periodLabelText =
                periodGroup === 'DAY'
                    ? 'Chu kỳ Ngày'
                    : periodGroup === 'MONTH'
                      ? 'Chu kỳ Tháng'
                      : periodGroup === 'QUARTER'
                        ? 'Chu kỳ Quý'
                        : 'Chu kỳ Năm';

            return [...timeSeriesChartData]
                .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
                .map((p) => ({
                    id: p.key,
                    name: p.periodLabel,
                    subLabel: `${periodLabelText} · ${p.key}`,
                    badgeText: periodLabelText,
                    completedOrders: p.completedOrders,
                    unitsSold: null,
                    netRevenue: p.netRevenue,
                    cogs: p.cogs,
                    grossProfit: p.grossProfit,
                    grossMarginPercent: p.grossMarginPercent,
                    sharePercent:
                        totalNetAll > 0
                            ? Number(((p.netRevenue / totalNetAll) * 100).toFixed(2))
                            : 0,
                    sortOrder: p.sortKey,
                }));
        }

        if (activeDimensionTab === 'CATEGORY') {
            return [...backendCategoryList]
                .sort((a, b) => b.value - a.value)
                .map((c) => {
                    const stats = matrixStatsByCategory.get(c.categoryName.trim().toLowerCase());
                    const revenue = Number(c.value || 0);
                    const cogs = stats ? stats.cogs : null;
                    const grossProfit = stats ? stats.grossProfit : null;
                    const margin =
                        grossProfit !== null && revenue > 0 ? (grossProfit / revenue) * 100 : null;
                    return {
                        id: String(c.categoryId ?? c.categoryName),
                        name: c.categoryName,
                        subLabel: stats
                            ? `${formatNumber(stats.skuCount)} SKU có phát sinh bán hàng`
                            : 'Danh mục linh kiện',
                        badgeText: 'Danh mục',
                        completedOrders: null,
                        unitsSold: stats ? stats.units : null,
                        netRevenue: revenue,
                        cogs,
                        grossProfit,
                        grossMarginPercent: margin,
                        sharePercent: Number(c.percentage || 0),
                        sortOrder: revenue,
                    };
                });
        }

        if (activeDimensionTab === 'BRAND') {
            return [...backendBrandList]
                .sort((a, b) => b.revenue - a.revenue)
                .map((b) => {
                    const stats = matrixStatsByBrand.get(b.brandName.trim().toLowerCase());
                    const revenue = Number(b.revenue || 0);
                    const cogs = stats ? stats.cogs : null;
                    const grossProfit = stats ? stats.grossProfit : null;
                    const margin =
                        grossProfit !== null && revenue > 0 ? (grossProfit / revenue) * 100 : null;
                    return {
                        id: String(b.brandId ?? b.brandName),
                        name: b.brandName,
                        subLabel: stats
                            ? `${formatNumber(stats.skuCount)} SKU có phát sinh bán hàng`
                            : 'Thương hiệu chính hãng',
                        badgeText: 'Thương hiệu',
                        completedOrders: null,
                        unitsSold: stats ? stats.units : null,
                        netRevenue: revenue,
                        cogs,
                        grossProfit,
                        grossMarginPercent: margin,
                        sharePercent: Number(b.percentage || 0),
                        sortOrder: revenue,
                    };
                });
        }

        if (activeDimensionTab === 'PAYMENT_METHOD') {
            return [...backendPaymentMethods]
                .sort((a, b) => b.amount - a.amount)
                .map((pm) => ({
                    id: String(pm.methodId ?? pm.methodName),
                    name: pm.methodName,
                    subLabel: 'Phương thức thanh toán ghi nhận doanh thu',
                    badgeText: 'Thanh toán',
                    completedOrders: null,
                    unitsSold: null,
                    netRevenue: Number(pm.amount || 0),
                    cogs: null,
                    grossProfit: null,
                    grossMarginPercent: null,
                    sharePercent: Number(pm.percentage || 0),
                    sortOrder: Number(pm.amount || 0),
                }));
        }

        // PRODUCT tab
        return [...filteredMatrix]
            .sort((a, b) => b.revenue - a.revenue)
            .map((m) => ({
                id: String(m.productId),
                name: m.productName,
                subLabel: `SKU: ${m.productCode} · ${m.brandName} · ${m.categoryName} · Tồn: ${formatNumber(m.currentStock)} · BH: ${formatNumber(m.warrantyCount)}`,
                badgeText: `${m.brandName} • ${m.categoryName}`,
                completedOrders: null,
                unitsSold: Number(m.quantitySold || 0),
                netRevenue: Number(m.revenue || 0),
                cogs: Number(m.cogs || 0),
                grossProfit: Number(m.grossProfit || 0),
                grossMarginPercent: Number(m.grossMarginPercentage || 0),
                sharePercent:
                    totalNetAll > 0 ? Number(((m.revenue / totalNetAll) * 100).toFixed(2)) : 0,
                currentStock: m.currentStock,
                warrantyCount: m.warrantyCount,
                sortOrder: Number(m.revenue || 0),
            }));
    }, [
        activeDimensionTab,
        periodGroup,
        timeSeriesChartData,
        backendCategoryList,
        backendBrandList,
        backendPaymentMethods,
        filteredMatrix,
        matrixStatsByCategory,
        matrixStatsByBrand,
        kpiMetrics.netActualRevenue,
    ]);

    // Lọc theo từ khóa tìm kiếm trên DataTable
    const searchedTableRows = useMemo(() => {
        const q = tableSearchQuery.trim().toLowerCase();
        if (!q) return aggregatedTableRows;
        return aggregatedTableRows.filter(
            (r) =>
                r.name.toLowerCase().includes(q) ||
                (r.subLabel && r.subLabel.toLowerCase().includes(q)) ||
                (r.badgeText && r.badgeText.toLowerCase().includes(q))
        );
    }, [aggregatedTableRows, tableSearchQuery]);

    // Phân trang
    const totalPages = Math.max(1, Math.ceil(searchedTableRows.length / pageSize));
    const paginatedTableRows = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return searchedTableRows.slice(start, start + pageSize);
    }, [searchedTableRows, currentPage, pageSize]);

    // Drill-down matching SKUs from backendMatrix
    const drilldownProducts = useMemo<ProductMatrixDto[]>(() => {
        if (!drilldownRow) return [];
        const target = drilldownRow.name.trim().toLowerCase();
        if (activeDimensionTab === 'CATEGORY') {
            return filteredMatrix.filter(
                (m) => (m.categoryName || '').trim().toLowerCase() === target
            );
        }
        if (activeDimensionTab === 'BRAND') {
            return filteredMatrix.filter(
                (m) => (m.brandName || '').trim().toLowerCase() === target
            );
        }
        if (activeDimensionTab === 'PRODUCT') {
            return filteredMatrix.filter((m) => String(m.productId) === drilldownRow.id);
        }
        return [];
    }, [drilldownRow, activeDimensionTab, filteredMatrix]);

    // ==================== 6. EXPORT CSV / EXCEL ====================
    const handleExportCSV = () => {
        if (searchedTableRows.length === 0) {
            toast.warning('Không có dữ liệu thống kê để xuất báo cáo.');
            return;
        }

        const dimensionHeader =
            activeDimensionTab === 'TIME'
                ? 'Mốc thời gian'
                : activeDimensionTab === 'CATEGORY'
                  ? 'Danh mục sản phẩm'
                  : activeDimensionTab === 'BRAND'
                    ? 'Thương hiệu'
                    : activeDimensionTab === 'PAYMENT_METHOD'
                      ? 'Phương thức thanh toán'
                      : 'Sản phẩm (SKU)';

        const headers = [
            dimensionHeader,
            'Thông tin bổ sung',
            'Số đơn hoàn tất',
            'Sản lượng bán (SP)',
            'Doanh thu thuần (VNĐ)',
            'Giá vốn COGS (VNĐ)',
            'Lợi nhuận gộp (VNĐ)',
            'Biên LN (%)',
            'Tỷ trọng (%)',
        ];

        const rows = searchedTableRows.map((r) => [
            `"${r.name.replace(/"/g, '""')}"`,
            `"${(r.subLabel || '').replace(/"/g, '""')}"`,
            r.completedOrders ?? '',
            r.unitsSold ?? '',
            r.netRevenue,
            r.cogs ?? '',
            r.grossProfit ?? '',
            r.grossMarginPercent !== null ? `${r.grossMarginPercent.toFixed(1)}%` : '',
            `${r.sharePercent}%`,
        ]);

        const csvContent =
            '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Bao_Cao_Doanh_Thu_${activeDimensionTab}_${fromDate}_${toDate}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        toast.success(
            `Đã xuất báo cáo doanh thu (${searchedTableRows.length} dòng) ra file CSV chuẩn Excel.`
        );
    };

    // ==================== 7. DATATABLE COLUMNS DEFINITION ====================
    const dimensionLabelMap: Record<ReportDimensionTab, string> = {
        TIME: 'Mốc thời gian',
        CATEGORY: 'Tên danh mục linh kiện',
        BRAND: 'Thương hiệu (Hãng)',
        PAYMENT_METHOD: 'Phương thức thanh toán',
        PRODUCT: 'Tên sản phẩm & Mã SKU',
    };

    const columns: Column<AggregatedRevenueRow>[] = useMemo(
        () => [
            {
                key: 'name',
                header: dimensionLabelMap[activeDimensionTab],
                sortable: true,
                sortValue: (item) =>
                    activeDimensionTab === 'TIME' ? String(item.sortOrder || item.name) : item.name,
                render: (item, idx) => {
                    const rankNumber = (currentPage - 1) * pageSize + idx + 1;
                    return (
                        <div className="flex items-start gap-2.5 max-w-md">
                            {activeDimensionTab !== 'TIME' && (
                                <span className="font-mono text-[11px] font-medium text-slate-400 tabular-nums shrink-0 mt-0.5 w-6">
                                    #{rankNumber}
                                </span>
                            )}
                            <div className="min-w-0 space-y-0.5">
                                <div className="font-medium text-slate-900 text-xs leading-snug line-clamp-2 hover:text-blue-600 transition-colors">
                                    {item.name}
                                </div>
                                {item.subLabel && (
                                    <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                                        {item.subLabel}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                },
            },
            {
                key: 'completedOrders',
                header: 'Số đơn',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.completedOrders ?? -1,
                render: (item) => (
                    <span className="font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {item.completedOrders !== null ? `${formatNumber(item.completedOrders)} đơn` : '—'}
                    </span>
                ),
            },
            {
                key: 'unitsSold',
                header: 'Sản lượng',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.unitsSold ?? -1,
                render: (item) => (
                    <span className="font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {item.unitsSold !== null ? `${formatNumber(item.unitsSold)} SP` : '—'}
                    </span>
                ),
            },
            {
                key: 'netRevenue',
                header: 'Doanh thu thuần',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.netRevenue,
                render: (item) => (
                    <span className="font-semibold text-slate-900 font-mono text-xs tabular-nums whitespace-nowrap">
                        {formatVND(item.netRevenue)}
                    </span>
                ),
            },
            {
                key: 'cogs',
                header: 'Giá vốn (COGS)',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.cogs ?? -1,
                render: (item) => (
                    <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {item.cogs !== null ? formatVND(item.cogs) : '—'}
                    </span>
                ),
            },
            {
                key: 'grossProfit',
                header: 'Lợi nhuận gộp',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.grossProfit ?? -1,
                render: (item) =>
                    item.grossProfit !== null ? (
                        <div className="text-right tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-emerald-700 font-mono text-xs">
                                {formatVND(item.grossProfit)}
                            </div>
                            {item.grossMarginPercent !== null && (
                                <div className="text-[11px] text-slate-500 font-mono">
                                    Biên {item.grossMarginPercent.toFixed(1)}%
                                </div>
                            )}
                        </div>
                    ) : (
                        <span className="font-mono text-xs text-slate-400">—</span>
                    ),
            },
            {
                key: 'sharePercent',
                header: 'Tỷ trọng',
                align: 'right',
                sortable: true,
                sortValue: (item) => item.sharePercent,
                render: (item) => (
                    <div className="w-24 ml-auto space-y-1 tabular-nums">
                        <div className="text-right text-xs font-mono font-medium text-slate-700">
                            {item.sharePercent.toFixed(1)}%
                        </div>
                        <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-blue-600 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(2, item.sharePercent))}%` }}
                            />
                        </div>
                    </div>
                ),
            },
            {
                key: 'actions',
                header: 'Chi tiết',
                align: 'right',
                render: (item) => (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setDrilldownRow(item);
                        }}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        title="Xem chi tiết số liệu cấu thành"
                    >
                        <Eye className="w-4 h-4" />
                    </button>
                ),
            },
        ],
        [activeDimensionTab, currentPage, pageSize]
    );

    // Dòng tổng cộng (Summary Row) dưới cùng của DataTable
    const tableSummaryRow = useMemo(() => {
        if (searchedTableRows.length === 0) return null;
        const hasOrders = searchedTableRows.some((r) => r.completedOrders !== null);
        const hasUnits = searchedTableRows.some((r) => r.unitsSold !== null);
        const hasCogs = searchedTableRows.some((r) => r.cogs !== null);
        const hasProfit = searchedTableRows.some((r) => r.grossProfit !== null);

        const totCompleted = searchedTableRows.reduce((s, r) => s + (r.completedOrders || 0), 0);
        const totUnits = searchedTableRows.reduce((s, r) => s + (r.unitsSold || 0), 0);
        const totNet = searchedTableRows.reduce((s, r) => s + r.netRevenue, 0);
        const totCogs = searchedTableRows.reduce((s, r) => s + (r.cogs || 0), 0);
        const totProfit = searchedTableRows.reduce((s, r) => s + (r.grossProfit || 0), 0);
        const totMargin = totNet > 0 ? (totProfit / totNet) * 100 : 0;
        const totShare = searchedTableRows.reduce((s, r) => s + r.sharePercent, 0);

        return (
            <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900 tabular-nums">
                <td className="px-4 py-3 text-xs uppercase tracking-wider text-slate-700">
                    Tổng cộng ({searchedTableRows.length} mục)
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 whitespace-nowrap">
                    {hasOrders ? `${formatNumber(totCompleted)} đơn` : '—'}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 whitespace-nowrap">
                    {hasUnits ? `${formatNumber(totUnits)} SP` : '—'}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-blue-600 whitespace-nowrap">
                    {formatVND(totNet)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                    {hasCogs ? formatVND(totCogs) : '—'}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 whitespace-nowrap">
                    {hasProfit ? (
                        <div>
                            <div>{formatVND(totProfit)}</div>
                            <div className="text-[11px] text-slate-500 font-normal">
                                Biên {totMargin.toFixed(1)}%
                            </div>
                        </div>
                    ) : (
                        '—'
                    )}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 whitespace-nowrap">
                    {Math.min(100, totShare).toFixed(1)}%
                </td>
                <td className="px-4 py-3 text-right text-xs text-slate-400">—</td>
            </tr>
        );
    }, [searchedTableRows]);

    // Custom Tooltip cho biểu đồ Recharts
    const renderCustomChartTooltip = ({ active, payload, label }: any) => {
        if (!active || !payload || !payload.length) return null;
        const dataPoint = payload[0]?.payload as TimeSeriesChartPoint | undefined;
        return (
            <div className="bg-white border border-slate-200 rounded-md shadow-sm p-3 min-w-[240px] text-xs space-y-2 tabular-nums">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 gap-3">
                    <span className="font-semibold text-slate-900">{label}</span>
                    <span className="text-[11px] text-slate-500 font-medium">
                        {formatNumber(dataPoint?.completedOrders || 0)} hóa đơn
                    </span>
                </div>
                <div className="space-y-1">
                    <div className="flex items-center justify-between gap-4">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-xs bg-blue-600 inline-block" />
                            Doanh thu thuần
                        </span>
                        <span className="font-semibold text-blue-600 font-mono">
                            {formatVND(dataPoint?.netRevenue || 0)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-xs bg-slate-400 inline-block" />
                            Giá vốn (COGS)
                        </span>
                        <span className="font-medium text-slate-700 font-mono">
                            {formatVND(dataPoint?.cogs || 0)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                        <span className="font-semibold text-emerald-700 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" />
                            Lợi nhuận gộp
                        </span>
                        <span className="font-semibold text-emerald-700 font-mono">
                            {formatVND(dataPoint?.grossProfit || 0)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500">
                        <span>Biên lợi nhuận gộp</span>
                        <span className="font-mono text-slate-700">
                            {(dataPoint?.grossMarginPercent || 0).toFixed(1)}%
                        </span>
                    </div>
                </div>
            </div>
        );
    };

    const dimensionTabs: {
        id: ReportDimensionTab;
        label: string;
        icon: React.ElementType;
        count: number;
    }[] = [
        {
            id: 'TIME',
            label: 'Theo Thời gian',
            icon: Clock,
            count: timeSeriesChartData.length,
        },
        {
            id: 'CATEGORY',
            label: 'Theo Danh mục',
            icon: Layers,
            count: backendCategoryList.length,
        },
        {
            id: 'BRAND',
            label: 'Theo Thương hiệu',
            icon: Award,
            count: backendBrandList.length,
        },
        {
            id: 'PAYMENT_METHOD',
            label: 'Phương thức thanh toán',
            icon: CreditCard,
            count: backendPaymentMethods.length,
        },
        {
            id: 'PRODUCT',
            label: 'Theo Sản phẩm (SKU)',
            icon: Cpu,
            count: filteredMatrix.length,
        },
    ];

    return (
        <div className="space-y-5 pb-8">
            {/* ==================== PAGE HEADER ==================== */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Báo cáo doanh thu
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                        Kỳ báo cáo: {formatDateVN(fromDate)} — {formatDateVN(toDate)} ·{' '}
                        {formatNumber(kpiMetrics.completedOrdersCount)} hóa đơn hoàn tất ·{' '}
                        {formatNumber(kpiMetrics.processingOrderCount)} đơn đang xử lý
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={fetchBackendAnalytics}
                        disabled={isApiLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                        <RefreshCw className={`w-4 h-4 text-slate-500 ${isApiLoading ? 'animate-spin' : ''}`} />
                        <span>Làm mới</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                        <Printer className="w-4 h-4 text-slate-500" />
                        <span>In báo cáo</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1"
                    >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>Xuất Excel / CSV</span>
                    </button>
                </div>
            </div>

            {/* ==================== 1. MULTI-DIMENSIONAL FILTER BAR ==================== */}
            <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
                {/* Top Row: Quick Date Presets & Period Grouping */}
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[
                            { id: 'LAST_30_DAYS', label: '30 ngày qua' },
                            { id: 'THIS_QUARTER', label: 'Quý này' },
                            { id: 'LAST_6_MONTHS', label: '6 tháng gần nhất' },
                            { id: 'THIS_YEAR', label: `Năm ${currentYear}` },
                            { id: 'ALL_TIME', label: `2 năm (${currentYear - 1} - ${currentYear})` },
                        ].map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => handleApplyDatePreset(preset.id)}
                                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                    activeDatePreset === preset.id
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                                }`}
                            >
                                {preset.label}
                            </button>
                        ))}
                    </div>

                    {/* Chu kỳ gộp: Ngày / Tháng / Quý / Năm */}
                    <div className="flex items-center gap-2 self-start xl:self-auto">
                        <span className="text-xs text-slate-500">Chu kỳ:</span>
                        <div className="inline-flex p-0.5 rounded-md bg-slate-100 border border-slate-200">
                            {(
                                [
                                    { id: 'DAY', label: 'Ngày' },
                                    { id: 'MONTH', label: 'Tháng' },
                                    { id: 'QUARTER', label: 'Quý' },
                                    { id: 'YEAR', label: 'Năm' },
                                ] as { id: PeriodGrouping; label: string }[]
                            ).map((g) => (
                                <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => {
                                        setPeriodGroup(g.id);
                                        setCurrentPage(1);
                                    }}
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                        periodGroup === g.id
                                            ? 'bg-white text-slate-900 border border-slate-200'
                                            : 'text-slate-600 hover:text-slate-900 border border-transparent'
                                    }`}
                                >
                                    {g.label}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={handleResetFilters}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Đặt lại bộ lọc"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Đặt lại</span>
                        </button>
                    </div>
                </div>

                {/* Main Filter Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">Từ ngày</label>
                        <input
                            type="date"
                            value={fromDate}
                            max={toDate}
                            onChange={(e) => {
                                setFromDate(e.target.value);
                                setActiveDatePreset('CUSTOM');
                                setCurrentPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">Đến ngày</label>
                        <input
                            type="date"
                            value={toDate}
                            min={fromDate}
                            onChange={(e) => {
                                setToDate(e.target.value);
                                setActiveDatePreset('CUSTOM');
                                setCurrentPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">So sánh tăng trưởng</label>
                        <SelectDropdown
                            value={compareWith}
                            onChange={(e) => {
                                setCompareWith(e.target.value as ComparePeriod);
                                setCurrentPage(1);
                            }}
                            options={[
                                { label: 'So với kỳ liền trước', value: 'PREVIOUS_PERIOD' },
                                { label: 'So với cùng kỳ năm trước', value: 'SAME_PERIOD_LAST_YEAR' },
                            ]}
                            size="sm"
                            className="w-full"
                            triggerClassName="bg-white border-slate-200 rounded-md text-xs font-medium text-slate-800"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">Danh mục</label>
                        <SelectDropdown
                            value={selectedCategory}
                            onChange={(e) => {
                                setSelectedCategory(e.target.value);
                                setSelectedProduct('ALL');
                                setCurrentPage(1);
                            }}
                            options={[
                                { label: `Tất cả danh mục (${categories.length})`, value: 'ALL' },
                                ...categories.map((c) => ({ label: c.name, value: String(c.id) })),
                            ]}
                            size="sm"
                            searchable
                            className="w-full"
                            triggerClassName="bg-white border-slate-200 rounded-md text-xs font-medium text-slate-800"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">Thương hiệu</label>
                        <SelectDropdown
                            value={selectedBrand}
                            onChange={(e) => {
                                setSelectedBrand(e.target.value);
                                setSelectedProduct('ALL');
                                setCurrentPage(1);
                            }}
                            options={[
                                { label: `Tất cả thương hiệu (${brands.length})`, value: 'ALL' },
                                ...brands.map((b) => ({ label: b.name, value: String(b.id) })),
                            ]}
                            size="sm"
                            searchable
                            className="w-full"
                            triggerClassName="bg-white border-slate-200 rounded-md text-xs font-medium text-slate-800"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 block">Sản phẩm (SKU)</label>
                        <SelectDropdown
                            value={selectedProduct}
                            onChange={(e) => {
                                setSelectedProduct(e.target.value);
                                setCurrentPage(1);
                            }}
                            options={[
                                { label: `Tất cả sản phẩm (${backendMatrix.length})`, value: 'ALL' },
                                ...backendMatrix.map((prod) => ({
                                    label: `[${prod.productCode}] ${prod.productName}`,
                                    value: String(prod.productId),
                                })),
                            ]}
                            size="sm"
                            searchable
                            className="w-full"
                            triggerClassName="bg-white border-slate-200 rounded-md text-xs font-medium text-slate-800"
                        />
                    </div>
                </div>
            </div>

            {/* ==================== 2. FLAT KPI METRIC STRIP (DIVIDE-X) ==================== */}
            <div className="bg-white border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-4 space-y-1 tabular-nums bg-slate-50/60">
                    <p className="text-xs font-medium text-blue-700">Doanh thu thuần thực tế</p>
                    <p className="text-xl font-semibold text-blue-600 font-mono">
                        {formatVND(kpiMetrics.netActualRevenue)}
                    </p>
                    <p className="text-xs text-slate-600">
                        {formatNumber(kpiMetrics.completedOrdersCount)} hóa đơn ·{' '}
                        {formatNumber(kpiMetrics.totalUnitsSold)} SP
                        {kpiMetrics.avgOrderValue > 0 && (
                            <> · TB {formatCompactVND(kpiMetrics.avgOrderValue)}/đơn</>
                        )}
                    </p>
                </div>

                <div className="p-4 space-y-1 tabular-nums">
                    <p className="text-xs font-medium text-slate-500">Lợi nhuận gộp</p>
                    <p className="text-xl font-semibold text-emerald-600 font-mono">
                        {formatVND(kpiMetrics.grossProfit)}
                    </p>
                    <p className="text-xs text-slate-500">
                        Biên lợi nhuận gộp:{' '}
                        <span className="font-mono font-medium text-slate-700">
                            {kpiMetrics.grossMarginPercentage.toFixed(1)}%
                        </span>
                    </p>
                </div>

                <div className="p-4 space-y-1 tabular-nums">
                    <p className="text-xs font-medium text-slate-500">Giá vốn hàng bán (COGS)</p>
                    <p className="text-xl font-semibold text-slate-900 font-mono">
                        {formatVND(kpiMetrics.cogs)}
                    </p>
                    <p className="text-xs text-slate-500">
                        Chiếm{' '}
                        <span className="font-mono font-medium text-slate-700">
                            {kpiMetrics.cogsRate.toFixed(1)}%
                        </span>{' '}
                        doanh thu thuần
                    </p>
                </div>

                <div className="p-4 space-y-1 tabular-nums">
                    <p className="text-xs font-medium text-slate-500">Tăng trưởng so với kỳ đối chiếu</p>
                    <div className="flex items-baseline gap-2">
                        <p
                            className={`text-xl font-semibold font-mono ${
                                kpiMetrics.growthPercent >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                        >
                            {kpiMetrics.growthPercent >= 0 ? '+' : ''}
                            {kpiMetrics.growthPercent.toFixed(2)}%
                        </p>
                        <span
                            className={`text-xs font-mono ${
                                kpiMetrics.growthDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                        >
                            ({kpiMetrics.growthDiff >= 0 ? '+' : ''}
                            {formatCompactVND(kpiMetrics.growthDiff)})
                        </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate" title={kpiMetrics.comparedPeriodLabel}>
                        {kpiMetrics.comparedPeriodLabel}:{' '}
                        <span className="font-mono text-slate-700">
                            {formatVND(kpiMetrics.prevNetRevenue)}
                        </span>
                    </p>
                </div>
            </div>

            {/* ==================== 3. MAIN REVENUE CHART (RECHARTS) ==================== */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-200">
                    <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                            Biến động doanh thu thuần, giá vốn &amp; lợi nhuận gộp (
                            {periodGroup === 'DAY'
                                ? 'Theo ngày'
                                : periodGroup === 'MONTH'
                                  ? 'Theo tháng'
                                  : periodGroup === 'QUARTER'
                                    ? 'Theo quý'
                                    : 'Theo năm'}
                            )
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Theo dõi doanh thu thuần thực tế, giá vốn hàng bán (COGS) và lợi nhuận gộp qua từng kỳ
                        </p>
                    </div>

                    {/* Chuyển kiểu biểu đồ */}
                    <div className="inline-flex p-0.5 rounded-md bg-slate-100 border border-slate-200 self-start sm:self-auto">
                        <button
                            type="button"
                            onClick={() => setChartMode('COMPOSED')}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                chartMode === 'COMPOSED'
                                    ? 'bg-white text-slate-900 border border-slate-200'
                                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                            }`}
                        >
                            Cột &amp; Đường
                        </button>
                        <button
                            type="button"
                            onClick={() => setChartMode('BAR')}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                chartMode === 'BAR'
                                    ? 'bg-white text-slate-900 border border-slate-200'
                                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                            }`}
                        >
                            Biểu đồ cột
                        </button>
                        <button
                            type="button"
                            onClick={() => setChartMode('AREA')}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                chartMode === 'AREA'
                                    ? 'bg-white text-slate-900 border border-slate-200'
                                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                            }`}
                        >
                            Xu hướng
                        </button>
                    </div>
                </div>

                {isApiLoading && timeSeriesChartData.length === 0 ? (
                    <div className="h-72 flex flex-col items-center justify-center text-slate-400 bg-slate-50 rounded-md border border-dashed border-slate-200">
                        <Loader2 className="w-7 h-7 mb-2 text-blue-600 animate-spin" />
                        <p className="text-xs font-medium text-slate-500">
                            Đang tải dữ liệu báo cáo doanh thu...
                        </p>
                    </div>
                ) : timeSeriesChartData.length === 0 ? (
                    <div className="h-72 flex flex-col items-center justify-center text-slate-400 bg-slate-50 rounded-md border border-dashed border-slate-200">
                        <BarChart3 className="w-8 h-8 mb-2 text-slate-300" />
                        <p className="text-xs font-medium text-slate-500">
                            Không có dữ liệu giao dịch trong khoảng thời gian và bộ lọc đã chọn.
                        </p>
                    </div>
                ) : (
                    <div className="h-[340px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            {chartMode === 'COMPOSED' ? (
                                <ComposedChart
                                    data={timeSeriesChartData}
                                    margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
                                >
                                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                                    <XAxis
                                        dataKey="periodLabel"
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={{ stroke: '#E2E8F0' }}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        tickFormatter={formatCompactVND}
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={false}
                                        tickLine={false}
                                        width={64}
                                    />
                                    <Tooltip content={renderCustomChartTooltip} />
                                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                                    <Bar
                                        dataKey="netRevenue"
                                        name="Doanh thu thuần"
                                        fill="#2563EB"
                                        radius={[3, 3, 0, 0]}
                                        maxBarSize={32}
                                    />
                                    <Bar
                                        dataKey="cogs"
                                        name="Giá vốn (COGS)"
                                        fill="#CBD5E1"
                                        radius={[3, 3, 0, 0]}
                                        maxBarSize={32}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="grossProfit"
                                        name="Lợi nhuận gộp"
                                        stroke="#059669"
                                        strokeWidth={2}
                                        dot={{ r: 3, fill: '#059669', strokeWidth: 1.5, stroke: '#FFFFFF' }}
                                        activeDot={{ r: 5 }}
                                    />
                                </ComposedChart>
                            ) : chartMode === 'BAR' ? (
                                <BarChart
                                    data={timeSeriesChartData}
                                    margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
                                >
                                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                                    <XAxis
                                        dataKey="periodLabel"
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={{ stroke: '#E2E8F0' }}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        tickFormatter={formatCompactVND}
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={false}
                                        tickLine={false}
                                        width={64}
                                    />
                                    <Tooltip content={renderCustomChartTooltip} />
                                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                                    <Bar
                                        dataKey="netRevenue"
                                        name="Doanh thu thuần"
                                        fill="#2563EB"
                                        radius={[3, 3, 0, 0]}
                                        maxBarSize={36}
                                    />
                                    <Bar
                                        dataKey="grossProfit"
                                        name="Lợi nhuận gộp"
                                        fill="#059669"
                                        radius={[3, 3, 0, 0]}
                                        maxBarSize={36}
                                    />
                                </BarChart>
                            ) : (
                                <AreaChart
                                    data={timeSeriesChartData}
                                    margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
                                >
                                    <defs>
                                        <linearGradient id="netRevGrad" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                                            <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                                    <XAxis
                                        dataKey="periodLabel"
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={{ stroke: '#E2E8F0' }}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        tickFormatter={formatCompactVND}
                                        tick={{ fontSize: 11, fill: '#64748B' }}
                                        axisLine={false}
                                        tickLine={false}
                                        width={64}
                                    />
                                    <Tooltip content={renderCustomChartTooltip} />
                                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                                    <Area
                                        type="monotone"
                                        dataKey="netRevenue"
                                        name="Doanh thu thuần"
                                        stroke="#2563EB"
                                        strokeWidth={2}
                                        fillOpacity={1}
                                        fill="url(#netRevGrad)"
                                        dot={{ r: 3, fill: '#2563EB', stroke: '#fff', strokeWidth: 1.5 }}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="grossProfit"
                                        name="Lợi nhuận gộp"
                                        stroke="#059669"
                                        strokeWidth={2}
                                        dot={{ r: 2.5, fill: '#059669' }}
                                    />
                                </AreaChart>
                            )}
                        </ResponsiveContainer>
                    </div>
                )}
            </div>

            {/* ==================== 4. DETAILED DATATABLE WITH 5 PERSPECTIVE TABS ==================== */}
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                {/* Perspective Tabs */}
                <div className="px-4 pt-3.5 border-b border-slate-200 bg-white space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-slate-900">
                            Chi tiết doanh thu đa chiều
                        </h2>
                        <span className="text-xs text-slate-500">
                            Nhấn vào một dòng để xem chi tiết số liệu cấu thành
                        </span>
                    </div>

                    <div className="flex items-center gap-5 overflow-x-auto overflow-y-hidden no-scrollbar">
                        {dimensionTabs.map((tab) => {
                            const isActive = activeDimensionTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveDimensionTab(tab.id);
                                        setTableSearchQuery('');
                                        setCurrentPage(1);
                                    }}
                                    className={`flex items-center gap-2 pb-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:text-blue-600 ${
                                        isActive
                                            ? 'border-blue-600 text-blue-600'
                                            : 'border-transparent text-slate-500 hover:text-slate-900'
                                    }`}
                                >
                                    <span>{tab.label}</span>
                                    <span
                                        className={`px-1.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${
                                            isActive
                                                ? 'bg-blue-50 text-blue-700'
                                                : 'bg-slate-100 text-slate-600'
                                        }`}
                                    >
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Reusable DataTable Component */}
                <DataTable
                    columns={columns}
                    data={paginatedTableRows}
                    rowKey="id"
                    loading={isApiLoading && aggregatedTableRows.length === 0}
                    searchable={true}
                    searchQuery={tableSearchQuery}
                    onSearchChange={(val) => {
                        setTableSearchQuery(val);
                        setCurrentPage(1);
                    }}
                    searchPlaceholder={`Tìm kiếm trong ${dimensionLabelMap[activeDimensionTab].toLowerCase()}...`}
                    defaultSortKey={activeDimensionTab === 'TIME' ? 'name' : 'netRevenue'}
                    defaultSortDirection="desc"
                    summaryRow={tableSummaryRow}
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalItems={searchedTableRows.length}
                    pageSize={pageSize}
                    pageSizeOptions={[5, 10, 15, 25]}
                    onPageChange={(p) => setCurrentPage(p)}
                    onPageSizeChange={(s) => {
                        setPageSize(s);
                        setCurrentPage(1);
                    }}
                    itemUnitName="dòng thống kê"
                    onRowClick={(item) => setDrilldownRow(item)}
                    className="border-0 rounded-none shadow-none"
                    toolbarRight={
                        <button
                            type="button"
                            onClick={handleExportCSV}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                            <Download className="w-3.5 h-3.5 text-slate-500" />
                            <span>Tải CSV tab hiện tại</span>
                        </button>
                    }
                />
            </div>

            {/* ==================== DRILL-DOWN MODAL: CHI TIẾT SỐ LIỆU CẤU THÀNH ==================== */}
            <AdminModal
                isOpen={!!drilldownRow}
                onClose={() => setDrilldownRow(null)}
                title={`Chi tiết doanh thu: ${drilldownRow?.name || ''}`}
                subtitle={drilldownRow?.subLabel || 'Thông tin chi tiết nhóm thống kê trong kỳ báo cáo'}
                size="xl"
                footer={
                    <AdminModalFooter
                        onCancel={() => setDrilldownRow(null)}
                        cancelText="Đóng"
                    />
                }
            >
                {drilldownRow && (
                    <div className="space-y-4">
                        {/* Crisp 4-column metadata summary grid */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 border border-slate-200 rounded-md text-xs tabular-nums">
                            <div>
                                <div className="text-blue-700 font-medium">Doanh thu thuần</div>
                                <div className="text-base font-semibold text-blue-600 font-mono mt-0.5">
                                    {formatVND(drilldownRow.netRevenue)}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500">Giá vốn (COGS)</div>
                                <div className="text-base font-semibold text-slate-900 font-mono mt-0.5">
                                    {drilldownRow.cogs !== null ? formatVND(drilldownRow.cogs) : '—'}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500">Lợi nhuận gộp</div>
                                <div className="text-base font-semibold text-emerald-700 font-mono mt-0.5">
                                    {drilldownRow.grossProfit !== null
                                        ? formatVND(drilldownRow.grossProfit)
                                        : '—'}
                                </div>
                            </div>
                            <div className="md:text-right">
                                <div className="text-slate-500">Tỷ trọng / Biên LN</div>
                                <div className="text-base font-semibold text-slate-900 font-mono mt-0.5">
                                    {drilldownRow.sharePercent.toFixed(1)}%
                                    {drilldownRow.grossMarginPercent !== null && (
                                        <span className="text-xs font-normal text-slate-500">
                                            {' '}
                                            · Biên {drilldownRow.grossMarginPercent.toFixed(1)}%
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* SKU breakdown table for CATEGORY / BRAND / PRODUCT */}
                        {drilldownProducts.length > 0 ? (
                            <div className="border border-slate-200 rounded-md overflow-hidden">
                                <div className="overflow-x-auto max-h-[420px]">
                                    <table className="w-full text-left text-sm">
                                        <thead className="bg-slate-50 text-slate-600 text-xs font-medium border-b border-slate-200 sticky top-0">
                                            <tr>
                                                <th className="px-3 py-2">Mã SKU</th>
                                                <th className="px-3 py-2">Sản phẩm</th>
                                                <th className="px-3 py-2 text-right">SL bán</th>
                                                <th className="px-3 py-2 text-right">Doanh thu</th>
                                                <th className="px-3 py-2 text-right">Giá vốn</th>
                                                <th className="px-3 py-2 text-right">Lợi nhuận gộp</th>
                                                <th className="px-3 py-2 text-right">Tồn kho</th>
                                                <th className="px-3 py-2 text-right">Bảo hành</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200">
                                            {drilldownProducts.map((sku) => (
                                                <tr key={sku.productId} className="hover:bg-slate-50/70">
                                                    <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                                        {sku.productCode}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div className="font-medium text-slate-900 text-xs line-clamp-1">
                                                            {sku.productName}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 font-mono">
                                                            {sku.brandName} · {sku.categoryName}
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                                        {formatNumber(sku.quantitySold)}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-blue-600 tabular-nums whitespace-nowrap">
                                                        {formatVND(sku.revenue)}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                                        {formatVND(sku.cogs)}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                                                        <div>{formatVND(sku.grossProfit)}</div>
                                                        <div className="text-[10px] font-normal text-slate-500">
                                                            {sku.grossMarginPercentage.toFixed(1)}%
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs text-slate-700 tabular-nums">
                                                        {formatNumber(sku.currentStock)}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-mono text-xs text-slate-700 tabular-nums">
                                                        {formatNumber(sku.warrantyCount)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : (
                            <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                                <p className="font-medium text-slate-800">Thông tin tổng hợp</p>
                                <p>
                                    {drilldownRow.completedOrders !== null
                                        ? `Tổng số hóa đơn hoàn tất ghi nhận trong mục này: ${formatNumber(drilldownRow.completedOrders)} đơn.`
                                        : 'Số liệu được tổng hợp trực tiếp từ API phân tích doanh thu theo kỳ đã chọn.'}
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </AdminModal>
        </div>
    );
}
