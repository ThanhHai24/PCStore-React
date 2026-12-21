import { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Play,
  ArrowRight,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { adminMiningService } from '../../../../services/adminMiningService';
import {
  recommendationService,
  type RecommendationModelInfoResponse,
} from '../../../../services/recommendationService';
import type {
  AssociationRuleResponse,
  CustomerClusterSummaryResponse,
  MiningDataOrigin,
  MiningModelType,
  MiningRunResponse,
  PageResponseProductClusterSample,
  ProductClusterSummaryResponse,
  SequenceGranularity,
  SequentialPatternResponse,
} from '../../../../types/adminMining';
import { formatVND, formatNumber, formatPercent } from '../../../../utils/format';
import { formatDateTime as formatDateTimeUtil } from '../../../../utils/date';

type MiningTabId =
  | 'PRODUCT_CLUSTERING'
  | 'ASSOCIATION_RULE'
  | 'SEQUENTIAL_PATTERN'
  | 'RFM_CLUSTERING'
  | 'REGISTRY';

const TABS: Array<{ id: MiningTabId; label: string; subLabel: string }> = [
  { id: 'PRODUCT_CLUSTERING', label: 'Phân cụm sản phẩm', subLabel: 'K-Means' },
  { id: 'ASSOCIATION_RULE', label: 'Luật mua kèm', subLabel: 'FP-Growth' },
  { id: 'SEQUENTIAL_PATTERN', label: 'Chuỗi hành vi', subLabel: 'PrefixSpan' },
  { id: 'RFM_CLUSTERING', label: 'Phân cụm RFM', subLabel: 'K-Means' },
  { id: 'REGISTRY', label: 'Model Registry & Gợi ý', subLabel: 'Versioning' },
];

const MODEL_LABELS: Record<MiningModelType, string> = {
  PRODUCT_CLUSTERING: 'Phân cụm sản phẩm',
  ASSOCIATION_RULE: 'Luật mua kèm',
  SEQUENTIAL_PATTERN: 'Chuỗi hành vi',
  RFM_CLUSTERING: 'Phân cụm RFM',
};

const RCM_SYNCED_MODELS: ReadonlySet<MiningModelType> = new Set([
  'PRODUCT_CLUSTERING',
  'ASSOCIATION_RULE',
]);

const RUN_STATUS_META: Record<string, { label: string; dot: string }> = {
  SUCCESS: { label: 'Thành công', dot: 'bg-emerald-600' },
  RUNNING: { label: 'Đang chạy', dot: 'bg-blue-600' },
  SKIPPED_INSUFFICIENT_DATA: { label: 'Chưa đủ dữ liệu', dot: 'bg-amber-500' },
  FAILED: { label: 'Thất bại', dot: 'bg-red-600' },
};

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

const CLUSTER_DOTS = ['bg-blue-600', 'bg-emerald-600', 'bg-amber-500', 'bg-slate-600'];

const formatDateTime = (iso?: string | null): string => formatDateTimeUtil(iso, '---');

function TableSkeleton({ cols, rows = 5 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={`sk-${rIdx}`} className="border-b border-slate-100">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={`sk-${rIdx}-${cIdx}`} className="py-3 px-4">
              <div className="h-3.5 bg-slate-100 rounded animate-pulse w-full max-w-[160px]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function DataMiningPage() {
  const [activeTab, setActiveTab] = useState<MiningTabId>('PRODUCT_CLUSTERING');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingRules, setLoadingRules] = useState<boolean>(false);
  const [loadingRuns, setLoadingRuns] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Core data from BE (strictly no mock data)
  const [productClusters, setProductClusters] = useState<ProductClusterSummaryResponse | null>(null);
  const [productItemsPage, setProductItemsPage] = useState<PageResponseProductClusterSample | null>(null);
  const [loadingProductItems, setLoadingProductItems] = useState<boolean>(false);
  const [rules, setRules] = useState<AssociationRuleResponse[]>([]);
  const [patterns, setPatterns] = useState<SequentialPatternResponse[]>([]);
  const [rfmSummary, setRfmSummary] = useState<CustomerClusterSummaryResponse | null>(null);
  const [runs, setRuns] = useState<MiningRunResponse[]>([]);
  const [activeRunMeta, setActiveRunMeta] = useState<Partial<Record<MiningModelType, MiningRunResponse>>>({});
  const [rcmStatus, setRcmStatus] = useState<RecommendationModelInfoResponse | null>(null);

  // Filter & Parameter states
  const [productClusterFilterId, setProductClusterFilterId] = useState<number | undefined>(undefined);
  const [productKeyword, setProductKeyword] = useState<string>('');
  const debouncedProductKeyword = useDebouncedValue(productKeyword, 300);
  const [productPage, setProductPage] = useState<number>(0);

  const [ruleMinLift, setRuleMinLift] = useState<string>('');
  const [ruleMinConf, setRuleMinConf] = useState<string>('');
  const debouncedRuleMinLift = useDebouncedValue(ruleMinLift, 300);
  const debouncedRuleMinConf = useDebouncedValue(ruleMinConf, 300);

  const [rfmClusterFilterId, setRfmClusterFilterId] = useState<number | 'ALL'>('ALL');

  const [registryModelFilter, setRegistryModelFilter] = useState<MiningModelType | 'ALL'>('ALL');
  const [registryOriginFilter, setRegistryOriginFilter] = useState<MiningDataOrigin | 'ALL'>('ALL');

  // Run execution parameters — tách riêng theo từng thuật toán để không xung đột tham số
  const [prodK, setProdK] = useState<number>(4);

  const [assocOrigin, setAssocOrigin] = useState<MiningDataOrigin>('REAL');
  const [assocMinSupport, setAssocMinSupport] = useState<number>(0.025);
  const [assocMinConfidence, setAssocMinConfidence] = useState<number>(0.3);
  const [assocMinLift, setAssocMinLift] = useState<number>(1.2);

  const [seqOrigin, setSeqOrigin] = useState<MiningDataOrigin>('REAL');
  const [seqGranularity, setSeqGranularity] = useState<SequenceGranularity>('CATEGORY');
  const [seqMinSupport, setSeqMinSupport] = useState<number>(0.15);

  const [rfmOrigin, setRfmOrigin] = useState<MiningDataOrigin>('REAL');
  const [rfmK, setRfmK] = useState<number>(4);

  const [runningModel, setRunningModel] = useState<MiningModelType | null>(null);
  const [activatingRunId, setActivatingRunId] = useState<number | null>(null);
  const [refreshingRcm, setRefreshingRcm] = useState<boolean>(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, patRes, rfmRes, allRunsRes, rcmRes] = await Promise.allSettled([
        adminMiningService.getProductClusters(),
        adminMiningService.getSequentialPatterns({ limit: 50 }),
        adminMiningService.getCustomerClustersSummary(),
        adminMiningService.listRuns({ limit: 50 }),
        recommendationService.getModelStatus(),
      ]);

      setProductClusters(prodRes.status === 'fulfilled' ? prodRes.value : null);
      setPatterns(patRes.status === 'fulfilled' && Array.isArray(patRes.value) ? patRes.value : []);
      setRfmSummary(rfmRes.status === 'fulfilled' ? rfmRes.value : null);
      setRcmStatus(rcmRes.status === 'fulfilled' ? rcmRes.value : null);

      if (allRunsRes.status === 'fulfilled' && Array.isArray(allRunsRes.value)) {
        const activeMap: Partial<Record<MiningModelType, MiningRunResponse>> = {};
        for (const r of allRunsRes.value) {
          if (r.active && !activeMap[r.modelType]) {
            activeMap[r.modelType] = r;
          }
        }
        setActiveRunMeta(activeMap);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    try {
      const parsedLift = debouncedRuleMinLift.trim() ? Number(debouncedRuleMinLift) : undefined;
      const parsedConf = debouncedRuleMinConf.trim() ? Number(debouncedRuleMinConf) : undefined;
      const res = await adminMiningService.getAssociationRules({
        minLift: parsedLift !== undefined && Number.isFinite(parsedLift) ? parsedLift : undefined,
        minConfidence: parsedConf !== undefined && Number.isFinite(parsedConf) ? parsedConf : undefined,
        limit: 50,
      });
      setRules(Array.isArray(res) ? res : []);
    } catch {
      setRules([]);
    } finally {
      setLoadingRules(false);
    }
  }, [debouncedRuleMinLift, debouncedRuleMinConf]);

  const loadRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const res = await adminMiningService.listRuns({
        modelType: registryModelFilter === 'ALL' ? undefined : registryModelFilter,
        dataOrigin: registryOriginFilter === 'ALL' ? undefined : registryOriginFilter,
        limit: 30,
      });
      setRuns(Array.isArray(res) ? res : []);
    } catch {
      setRuns([]);
    } finally {
      setLoadingRuns(false);
    }
  }, [registryModelFilter, registryOriginFilter]);

  const loadProductClusterItems = useCallback(async () => {
    setLoadingProductItems(true);
    try {
      const res = await adminMiningService.getProductClusterItems({
        clusterId: productClusterFilterId,
        keyword: debouncedProductKeyword.trim() || undefined,
        page: productPage,
        size: 10,
      });
      setProductItemsPage(res);
    } catch {
      setProductItemsPage(null);
    } finally {
      setLoadingProductItems(false);
    }
  }, [productClusterFilterId, debouncedProductKeyword, productPage]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadOverview(), loadRules(), loadRuns(), loadProductClusterItems()]);
  }, [loadOverview, loadRules, loadRuns, loadProductClusterItems]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    loadProductClusterItems();
  }, [loadProductClusterItems]);

  const handleRunAlgorithm = async (modelType: MiningModelType) => {
    setRunningModel(modelType);
    setNotice(null);
    try {
      const payload =
        modelType === 'PRODUCT_CLUSTERING'
          ? {
              modelType,
              dataOrigin: 'REAL' as MiningDataOrigin,
              k: prodK,
              activateOnSuccess: true,
            }
          : modelType === 'ASSOCIATION_RULE'
            ? {
                modelType,
                dataOrigin: assocOrigin,
                minSupport: assocMinSupport,
                minConfidence: assocMinConfidence,
                minLift: assocMinLift,
                activateOnSuccess: true,
              }
            : modelType === 'SEQUENTIAL_PATTERN'
              ? {
                  modelType,
                  dataOrigin: seqOrigin,
                  granularity: seqGranularity,
                  minSupport: seqMinSupport,
                  activateOnSuccess: true,
                }
              : {
                  modelType,
                  dataOrigin: rfmOrigin,
                  k: rfmK,
                  activateOnSuccess: true,
                };

      const res = await adminMiningService.runMining(payload);
      const statusUpper = String(res.status).toUpperCase();
      const statusMeta = RUN_STATUS_META[statusUpper];
      const noticeType: 'success' | 'warning' | 'error' =
        statusUpper === 'SUCCESS'
          ? 'success'
          : statusUpper === 'FAILED'
            ? 'error'
            : 'warning';

      setNotice({
        type: noticeType,
        text: `Đã chạy ${MODEL_LABELS[modelType]} (Run #${res.id} · ${statusMeta?.label ?? res.status}): ${formatNumber(res.recordCount)} bản ghi${res.note ? ` — ${res.note}` : ''}`,
      });
      await refreshAll();
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || `Không thể thực thi ${MODEL_LABELS[modelType]}.`,
      });
    } finally {
      setRunningModel(null);
    }
  };

  const handleActivateRun = async (runId: number) => {
    setActivatingRunId(runId);
    setNotice(null);
    try {
      const res = await adminMiningService.activateRun(runId);
      const syncsRcm = RCM_SYNCED_MODELS.has(res.modelType);
      setNotice({
        type: 'success',
        text: syncsRcm
          ? `Đã kích hoạt Run #${res.id} (${MODEL_LABELS[res.modelType]}) làm phiên bản active và tự động đồng bộ cache gợi ý.`
          : `Đã kích hoạt Run #${res.id} (${MODEL_LABELS[res.modelType]}) làm phiên bản active (chỉ dùng cho phân tích quản trị, không ảnh hưởng cache gợi ý).`,
      });
      await refreshAll();
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || `Không thể kích hoạt Run #${runId}.`,
      });
    } finally {
      setActivatingRunId(null);
    }
  };

  const handleRefreshRecommendation = async () => {
    setRefreshingRcm(true);
    setNotice(null);
    try {
      const info = await recommendationService.refreshModel();
      setRcmStatus(info);
      setNotice({
        type: 'success',
        text: `Đã làm mới bộ chỉ mục gợi ý (${formatNumber(info.indexedProducts)} sản phẩm · ${info.buildTimeMs ?? 0}ms).`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || 'Không thể làm mới cache Recommendation.',
      });
    } finally {
      setRefreshingRcm(false);
    }
  };

  const prodClusterGroups = productClusters?.clusters || [];
  const rfmClusterGroups = rfmSummary?.clusters || [];

  const rfmChartData = rfmClusterGroups.map((g) => ({
    name: g.clusterLabel || `Cụm ${g.clusterId}`,
    customers: g.customerCount,
  }));

  const prodChartData = prodClusterGroups.map((g) => ({
    name: g.clusterLabel || `Cụm ${g.clusterId}`,
    products: g.productCount,
  }));

  const rfmMembers = rfmClusterGroups.flatMap((g) =>
    rfmClusterFilterId === 'ALL' || rfmClusterFilterId === g.clusterId
      ? (g.members || []).map((m) => ({
          ...m,
          clusterId: g.clusterId,
          clusterLabel: g.clusterLabel,
        }))
      : []
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] space-y-4 pb-8 font-sans">
      {/* ==================== PAGE HEADER ==================== */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">Phân tích &amp; Khai phá</span>
            <span className="text-slate-300">/</span>
            <span>Khai phá dữ liệu (SPMF)</span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight mt-1">
            Khai phá dữ liệu &amp; Hệ thống gợi ý (SPMF)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Điều phối 4 thuật toán khai phá dữ liệu SPMF (K-Means, FP-Growth, PrefixSpan), quản lý phiên bản mô hình và đồng bộ cache gợi ý.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới dữ liệu</span>
        </button>
      </div>

      {/* ==================== INLINE FEEDBACK BANNER ==================== */}
      {notice && (
        <div
          className={`px-4 py-2.5 rounded-md border text-xs flex items-start justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : notice.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-medium underline shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* ==================== FLAT 4-COLUMN KPI STRIP ==================== */}
      <div className="bg-white border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 flex flex-col justify-between gap-1 tabular-nums">
          <span className="text-xs font-medium text-slate-500">Phân cụm sản phẩm (K-Means)</span>
          <p className="text-2xl font-semibold text-slate-900 tracking-tight">
            {formatNumber(productClusters?.totalProducts ?? 0)}
          </p>
          <span className="text-xs text-slate-500">
            {prodClusterGroups.length} cụm · Silhouette{' '}
            {productClusters ? Number(productClusters.globalSilhouetteScore || 0).toFixed(3) : '---'}
          </span>
        </div>

        <div className="p-4 flex flex-col justify-between gap-1 tabular-nums">
          <span className="text-xs font-medium text-slate-500">Luật mua kèm (FP-Growth)</span>
          <p className="text-2xl font-semibold text-slate-900 tracking-tight">
            {formatNumber(activeRunMeta.ASSOCIATION_RULE?.recordCount ?? rules.length)}
          </p>
          <span className="text-xs text-slate-500">
            {activeRunMeta.ASSOCIATION_RULE
              ? `Active (${activeRunMeta.ASSOCIATION_RULE.dataOrigin}) · Gợi ý: ${rcmStatus?.miningRuleOrigin || 'NONE'}`
              : `Chưa có phiên active · Gợi ý: ${rcmStatus?.miningRuleOrigin || 'NONE'}`}
          </span>
        </div>

        <div className="p-4 flex flex-col justify-between gap-1 tabular-nums">
          <span className="text-xs font-medium text-slate-500">Chuỗi hành vi (PrefixSpan)</span>
          <p className="text-2xl font-semibold text-slate-900 tracking-tight">
            {formatNumber(activeRunMeta.SEQUENTIAL_PATTERN?.recordCount ?? patterns.length)}
          </p>
          <span className="text-xs text-slate-500">
            {activeRunMeta.SEQUENTIAL_PATTERN
              ? `Mẫu hành trình (${activeRunMeta.SEQUENTIAL_PATTERN.dataOrigin})`
              : 'Mẫu hành trình mua nối tiếp'}
          </span>
        </div>

        <div className="p-4 flex flex-col justify-between gap-1 tabular-nums">
          <span className="text-xs font-medium text-slate-500">Phân cụm khách hàng (RFM)</span>
          <p className="text-2xl font-semibold text-slate-900 tracking-tight">
            {formatNumber(rfmSummary?.totalCustomers ?? 0)}
          </p>
          <span className="text-xs text-slate-500">
            {rfmClusterGroups.length} cụm · Silhouette{' '}
            {rfmSummary ? Number(rfmSummary.globalSilhouetteScore || 0).toFixed(3) : '---'}
          </span>
        </div>
      </div>

      {/* ==================== 5-TAB NAVIGATION BAR ==================== */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div
          role="tablist"
          aria-label="Các phân hệ khai phá dữ liệu SPMF"
          className="flex overflow-x-auto overflow-y-hidden no-scrollbar border-b border-slate-200 px-3"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-3 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px cursor-pointer ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded font-normal ${
                    isActive ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {tab.subLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* ==================== TAB 1: PRODUCT CLUSTERING ==================== */}
        {activeTab === 'PRODUCT_CLUSTERING' && (
          <div className="p-5 space-y-5">
            {/* Compact Execution Bar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Phân khúc sản phẩm theo giá &amp; cấu hình (SPMF AlgoKMeans)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {productClusters?.runId
                    ? `Run #${productClusters.runId} · Hoàn tất ${formatDateTime(productClusters.finishedAt)} · Global Silhouette ${Number(productClusters.globalSilhouetteScore || 0).toFixed(3)}`
                    : 'Chưa có phiên phân cụm sản phẩm active (luôn chạy trên 100% catalog thật).'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span>Số cụm K:</span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={prodK}
                    onChange={(e) => setProdK(Math.min(10, Math.max(2, Number(e.target.value) || 4)))}
                    className="w-14 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs text-slate-900 tabular-nums text-right focus:outline-none focus:border-blue-600"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleRunAlgorithm('PRODUCT_CLUSTERING')}
                  disabled={runningModel !== null}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{runningModel === 'PRODUCT_CLUSTERING' ? 'Đang chạy...' : 'Chạy K-Means'}</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-32 bg-slate-50 border border-slate-200 rounded-md animate-pulse" />
                ))}
              </div>
            ) : prodClusterGroups.length > 0 ? (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Cluster cards */}
                  <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {prodClusterGroups.map((g, idx) => {
                      const isSelected = productClusterFilterId === g.clusterId;
                      return (
                        <button
                          key={g.clusterId}
                          type="button"
                          onClick={() => {
                            setProductClusterFilterId(isSelected ? undefined : g.clusterId);
                            setProductPage(0);
                          }}
                          className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  CLUSTER_DOTS[idx % CLUSTER_DOTS.length]
                                }`}
                              />
                              <span className="truncate">{g.clusterLabel}</span>
                            </span>
                            <span className="text-[11px] font-medium text-slate-600 tabular-nums shrink-0">
                              {formatNumber(g.productCount)} SP
                            </span>
                          </div>
                          <div className="mt-2.5 space-y-1 text-[11px] text-slate-600 tabular-nums">
                            <div className="flex justify-between">
                              <span>Giá trung bình:</span>
                              <span className="font-semibold text-slate-900">{formatVND(g.avgPriceVnd)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Biên độ giá:</span>
                              <span>
                                {formatVND(g.minPriceVnd)} – {formatVND(g.maxPriceVnd)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Spec Score TB:</span>
                              <span>{Number(g.avgSpecScore || 0).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Silhouette cụm:</span>
                              <span className="font-medium text-blue-700">
                                {Number(g.avgSilhouette || 0).toFixed(3)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Distribution Chart */}
                  <div className="border border-slate-200 rounded-md p-4 flex flex-col justify-between">
                    <div className="mb-2">
                      <h3 className="text-xs font-semibold text-slate-900">Phân bổ sản phẩm theo cụm</h3>
                      <p className="text-[11px] text-slate-500">Số lượng SKU thuộc từng phân khúc</p>
                    </div>
                    <div className="h-[190px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={prodChartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip
                            formatter={(val: any) => [`${formatNumber(Number(val || 0))} SP`, 'Số lượng'] as any}
                            contentStyle={{ borderRadius: '6px', borderColor: '#E2E8F0', fontSize: '12px' }}
                          />
                          <Bar dataKey="products" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={36} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Server-side Paginated Items Table */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        Chi tiết sản phẩm đã phân cụm
                        {productClusterFilterId !== undefined
                          ? ` — ${prodClusterGroups.find((c) => c.clusterId === productClusterFilterId)?.clusterLabel}`
                          : ''}
                      </span>
                      {productClusterFilterId !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            setProductClusterFilterId(undefined);
                            setProductPage(0);
                          }}
                          className="text-blue-600 hover:underline font-medium cursor-pointer"
                        >
                          Xem tất cả
                        </button>
                      )}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Tìm theo tên hoặc mã SP..."
                        value={productKeyword}
                        onChange={(e) => {
                          setProductKeyword(e.target.value);
                          setProductPage(0);
                        }}
                        className="w-full h-7 pl-8 pr-3 bg-white border border-slate-200 rounded-md text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4 min-w-[240px]">Sản phẩm</th>
                          <th className="py-2.5 px-4 whitespace-nowrap">Danh mục</th>
                          <th className="py-2.5 px-4 whitespace-nowrap">Cụm phân khúc</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Giá bán</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Spec Score</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Silhouette</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800">
                        {loadingProductItems ? (
                          <TableSkeleton cols={6} rows={5} />
                        ) : productItemsPage && productItemsPage.content.length > 0 ? (
                          productItemsPage.content.map((item) => (
                            <tr key={item.productId} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-4">
                                <div className="font-medium text-slate-900 truncate max-w-[340px]">
                                  {item.productName}
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums">{item.productCode}</div>
                              </td>
                              <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                                {item.categoryName || '---'}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                  {item.clusterLabel}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                {formatVND(item.priceVnd)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-slate-700">
                                {Number(item.specScore || 0).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-blue-700 font-medium">
                                {Number(item.silhouetteSample || 0).toFixed(3)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              Không tìm thấy sản phẩm phân cụm nào khớp điều kiện lọc.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {productItemsPage && productItemsPage.totalPages > 1 && (
                    <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-500">
                        Trang{' '}
                        <strong className="font-medium text-slate-900">
                          {(productItemsPage.pageNumber ?? 0) + 1}
                        </strong>{' '}
                        / {productItemsPage.totalPages} ({formatNumber(productItemsPage.totalElements)} SP)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProductPage((p) => Math.max(0, p - 1))}
                          disabled={(productItemsPage.pageNumber ?? 0) === 0}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                          aria-label="Trang trước"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setProductPage((p) => p + 1)}
                          disabled={productItemsPage.last}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                          aria-label="Trang sau"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-md text-xs text-slate-500">
                Chưa có kết quả phân cụm sản phẩm. Nhấn <strong className="text-slate-800">Chạy K-Means</strong> để khai phá trực tiếp từ catalog hiện tại.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: ASSOCIATION RULES ==================== */}
        {activeTab === 'ASSOCIATION_RULE' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Luật kết hợp mua kèm (SPMF FP-Growth + Agrawal94)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tìm các cặp/nhóm sản phẩm có tương quan mua cùng nhau mạnh để phục vụ gợi ý bán chéo.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={assocOrigin}
                  onChange={(e) => setAssocOrigin(e.target.value as MiningDataOrigin)}
                  aria-label="Nguồn dữ liệu"
                  className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                >
                  <option value="REAL">REAL</option>
                  <option value="DEMO_BENCHMARK">DEMO_BENCHMARK</option>
                </select>
                <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                  <span>Sup:</span>
                  <input
                    type="number"
                    step="0.005"
                    min={0.001}
                    max={1}
                    value={assocMinSupport}
                    onChange={(e) => setAssocMinSupport(Number(e.target.value) || 0.025)}
                    className="w-16 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs tabular-nums text-right"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                  <span>Conf:</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    max={1}
                    value={assocMinConfidence}
                    onChange={(e) => setAssocMinConfidence(Number(e.target.value) || 0.3)}
                    className="w-16 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs tabular-nums text-right"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                  <span>Lift:</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.5}
                    value={assocMinLift}
                    onChange={(e) => setAssocMinLift(Number(e.target.value) || 1.2)}
                    className="w-16 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs tabular-nums text-right"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleRunAlgorithm('ASSOCIATION_RULE')}
                  disabled={runningModel !== null}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{runningModel === 'ASSOCIATION_RULE' ? 'Đang chạy...' : 'Chạy FP-Growth'}</span>
                </button>
              </div>
            </div>

            {activeRunMeta.ASSOCIATION_RULE?.dataOrigin === 'DEMO_BENCHMARK' &&
              (rcmStatus?.activeMiningRules ?? 0) === 0 && (
                <div className="px-3.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Phiên active hiện tại thuộc nguồn <strong>DEMO_BENCHMARK</strong>. Hệ thống gợi ý đang ở chế độ bảo vệ dữ liệu thật nên chỉ nạp luật nguồn <strong>REAL</strong> (trừ khi bật <code>app.recommendation.use-demo-mining-rules=true</code> ở BE).
                  </span>
                </div>
              )}

            {/* Query Filter Bar */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Lọc kết quả:</span>
              <input
                type="number"
                step="0.1"
                placeholder="Min Lift (vd: 1.5)"
                value={ruleMinLift}
                onChange={(e) => setRuleMinLift(e.target.value)}
                className="w-36 h-7 px-2.5 bg-white border border-slate-200 rounded-md text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.05"
                placeholder="Min Conf (vd: 0.4)"
                value={ruleMinConf}
                onChange={(e) => setRuleMinConf(e.target.value)}
                className="w-36 h-7 px-2.5 bg-white border border-slate-200 rounded-md text-xs tabular-nums"
              />
              {(ruleMinLift || ruleMinConf) && (
                <button
                  type="button"
                  onClick={() => {
                    setRuleMinLift('');
                    setRuleMinConf('');
                  }}
                  className="text-blue-600 hover:underline font-medium cursor-pointer"
                >
                  Đặt lại
                </button>
              )}
              <span className="ml-auto text-slate-500 tabular-nums">
                Hiển thị <strong className="text-slate-900">{formatNumber(rules.length)}</strong> luật
              </span>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 w-10">#</th>
                      <th className="py-2.5 px-4 min-w-[240px]">Nếu khách mua (Antecedents)</th>
                      <th className="py-2.5 px-4 min-w-[220px]">Thường mua kèm (Consequents)</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Support</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Confidence</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Lift</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Số lần</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {loadingRules ? (
                      <TableSkeleton cols={7} rows={5} />
                    ) : rules.length > 0 ? (
                      rules.map((rule, idx) => (
                        <tr key={rule.id ?? idx} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-4 text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap gap-1">
                              {rule.antecedents.map((item) => (
                                <span
                                  key={item.id}
                                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-medium"
                                >
                                  {item.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap items-center gap-1">
                              <ArrowRight className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              {rule.consequents.map((item) => (
                                <span
                                  key={item.id}
                                  className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium"
                                >
                                  {item.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-slate-600">
                            {formatPercent(rule.support)}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums font-medium text-emerald-700">
                            {formatPercent(rule.confidence)}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-blue-700">
                            {Number(rule.lift || 0).toFixed(2)}x
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-slate-700">
                            {formatNumber(rule.occurrenceCount)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          Chưa có luật kết hợp nào khớp điều kiện. Hãy chạy FP-Growth hoặc nới lỏng ngưỡng lọc.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: SEQUENTIAL PATTERNS ==================== */}
        {activeTab === 'SEQUENTIAL_PATTERN' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Chuỗi hành vi mua nối tiếp (SPMF PrefixSpan)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Phát hiện trình tự nâng cấp linh kiện theo thời gian của khách hàng.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={seqOrigin}
                  onChange={(e) => setSeqOrigin(e.target.value as MiningDataOrigin)}
                  aria-label="Nguồn dữ liệu PrefixSpan"
                  className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                >
                  <option value="REAL">REAL</option>
                  <option value="DEMO_BENCHMARK">DEMO_BENCHMARK</option>
                </select>
                <select
                  value={seqGranularity}
                  onChange={(e) => {
                    const nextGran = e.target.value as SequenceGranularity;
                    setSeqGranularity(nextGran);
                    setSeqMinSupport(nextGran === 'CATEGORY' ? 0.15 : 0.08);
                  }}
                  aria-label="Cấp độ chuỗi"
                  className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                >
                  <option value="CATEGORY">Cấp Danh mục (CATEGORY)</option>
                  <option value="PRODUCT">Cấp Sản phẩm (PRODUCT)</option>
                </select>
                <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                  <span>Sup:</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    max={1}
                    value={seqMinSupport}
                    onChange={(e) =>
                      setSeqMinSupport(Number(e.target.value) || (seqGranularity === 'CATEGORY' ? 0.15 : 0.08))
                    }
                    className="w-16 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs tabular-nums text-right"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleRunAlgorithm('SEQUENTIAL_PATTERN')}
                  disabled={runningModel !== null}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{runningModel === 'SEQUENTIAL_PATTERN' ? 'Đang chạy...' : 'Chạy PrefixSpan'}</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 w-10">#</th>
                      <th className="py-2.5 px-4 min-w-[360px]">Chuỗi hành trình mua sắm</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Cấp độ</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Số khách hàng</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Tỷ lệ hỗ trợ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {loading ? (
                      <TableSkeleton cols={5} rows={5} />
                    ) : patterns.length > 0 ? (
                      patterns.map((p, idx) => (
                        <tr key={p.id ?? idx} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-4 text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-4">
                            {p.steps && p.steps.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {p.steps.map((step, sIdx) => (
                                  <div key={sIdx} className="inline-flex items-center gap-1.5">
                                    {sIdx > 0 && <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-medium">
                                      {step.map((item) => item.name).join(' + ')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="font-medium text-slate-800">{p.readableJourney}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                              {p.granularity}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums font-medium text-slate-900">
                            {formatNumber(p.supportCount)}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-blue-700">
                            {formatPercent(p.supportRatio)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          Chưa có mẫu chuỗi hành vi nào. Nhấn Chạy PrefixSpan để khai phá.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: RFM CLUSTERING ==================== */}
        {activeTab === 'RFM_CLUSTERING' && (
          <div className="p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Phân cụm khách hàng RFM (SPMF AlgoKMeans)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {rfmSummary?.runId
                    ? `Run #${rfmSummary.runId} (${rfmSummary.dataOrigin}) · Hoàn tất ${formatDateTime(rfmSummary.finishedAt)} · Global Silhouette ${Number(rfmSummary.globalSilhouetteScore || 0).toFixed(3)}`
                    : 'Phân nhóm khách hàng theo Recency, Frequency và Monetary.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={rfmOrigin}
                  onChange={(e) => setRfmOrigin(e.target.value as MiningDataOrigin)}
                  aria-label="Nguồn dữ liệu RFM"
                  className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                >
                  <option value="REAL">REAL</option>
                  <option value="DEMO_BENCHMARK">DEMO_BENCHMARK</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span>K:</span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={rfmK}
                    onChange={(e) => setRfmK(Math.min(10, Math.max(2, Number(e.target.value) || 4)))}
                    className="w-14 h-8 px-2 bg-white border border-slate-200 rounded-md text-xs tabular-nums text-right"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleRunAlgorithm('RFM_CLUSTERING')}
                  disabled={runningModel !== null}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{runningModel === 'RFM_CLUSTERING' ? 'Đang chạy...' : 'Chạy K-Means RFM'}</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-32 bg-slate-50 border border-slate-200 rounded-md animate-pulse" />
                ))}
              </div>
            ) : rfmClusterGroups.length > 0 ? (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {rfmClusterGroups.map((g, idx) => {
                      const isSelected = rfmClusterFilterId === g.clusterId;
                      return (
                        <button
                          key={g.clusterId}
                          type="button"
                          onClick={() => setRfmClusterFilterId(isSelected ? 'ALL' : g.clusterId)}
                          className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  CLUSTER_DOTS[idx % CLUSTER_DOTS.length]
                                }`}
                              />
                              <span className="truncate">{g.clusterLabel}</span>
                            </span>
                            <span className="text-[11px] font-medium text-slate-600 tabular-nums shrink-0">
                              {formatNumber(g.customerCount)} KH
                            </span>
                          </div>
                          <div className="mt-2.5 space-y-1 text-[11px] text-slate-600 tabular-nums">
                            <div className="flex justify-between">
                              <span>Doanh thu cụm:</span>
                              <span className="font-semibold text-slate-900">{formatVND(g.totalRevenueVnd)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Recency TB / Frequency TB:</span>
                              <span>
                                {Number(g.avgRecencyDays || 0).toFixed(1)}d · {Number(g.avgFrequency || 0).toFixed(1)} đơn
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Monetary TB:</span>
                              <span>{formatVND(g.avgMonetaryVnd)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Silhouette cụm:</span>
                              <span className="font-medium text-blue-700">
                                {Number(g.avgSilhouette || 0).toFixed(3)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="border border-slate-200 rounded-md p-4 flex flex-col justify-between">
                    <div className="mb-2">
                      <h3 className="text-xs font-semibold text-slate-900">Phân bổ khách hàng theo cụm</h3>
                      <p className="text-[11px] text-slate-500">Số lượng khách hàng trong mỗi phân khúc RFM</p>
                    </div>
                    <div className="h-[190px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={rfmChartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip
                            formatter={(val: any) => [`${formatNumber(Number(val || 0))} KH`, 'Số lượng'] as any}
                            contentStyle={{ borderRadius: '6px', borderColor: '#E2E8F0', fontSize: '12px' }}
                          />
                          <Bar dataKey="customers" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={36} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Members Table */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Thành viên trong{' '}
                      {rfmClusterFilterId === 'ALL'
                        ? 'tất cả các cụm RFM'
                        : rfmClusterGroups.find((c) => c.clusterId === rfmClusterFilterId)?.clusterLabel}
                    </span>
                    {rfmClusterFilterId !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setRfmClusterFilterId('ALL')}
                        className="text-blue-600 hover:underline font-medium cursor-pointer"
                      >
                        Xem tất cả
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white sticky top-0 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">Khách hàng</th>
                          <th className="py-2.5 px-4">Cụm RFM</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Recency (ngày)</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Frequency</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Monetary</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Silhouette</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800">
                        {rfmMembers.length > 0 ? (
                          rfmMembers.map((m, idx) => (
                            <tr key={`${m.userId}-${idx}`} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-4">
                                <div className="font-medium text-slate-900">{m.fullName}</div>
                                <div className="text-[11px] text-slate-500">@{m.username}</div>
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                  {m.clusterLabel}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums">{formatNumber(m.recencyDays)}</td>
                              <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                                {formatNumber(m.frequency)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                                {formatVND(m.monetaryVnd)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-blue-700 font-medium">
                                {Number(m.silhouetteSample || 0).toFixed(3)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              Không có khách hàng nào trong cụm đã chọn.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-md text-xs text-slate-500">
                Chưa có kết quả phân cụm RFM. Nhấn <strong className="text-slate-800">Chạy K-Means RFM</strong> để khởi chạy.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: MODEL REGISTRY & RECOMMENDATION ==================== */}
        {activeTab === 'REGISTRY' && (
          <div className="p-5 space-y-5">
            {/* Recommendation Engine Status Strip */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Trạng thái Recommendation Engine ({rcmStatus?.modelName || 'Chưa tải'})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Cập nhật lần cuối: {formatDateTime(rcmStatus?.lastBuiltAt)} · Thời gian build:{' '}
                    {rcmStatus?.buildTimeMs !== undefined ? `${rcmStatus.buildTimeMs}ms` : '---'} · Nguồn luật:{' '}
                    <strong className="text-slate-700">{rcmStatus?.miningRuleOrigin || 'NONE'}</strong> ·{' '}
                    {rcmStatus?.excludeSeedOrders === false ? 'Gồm đơn seed' : 'Tách bỏ đơn seed'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRefreshRecommendation}
                  disabled={refreshingRcm}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-medium disabled:opacity-50 self-start sm:self-auto cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingRcm ? 'animate-spin' : ''}`} />
                  <span>{refreshingRcm ? 'Đang đồng bộ...' : 'Làm mới cache gợi ý'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs tabular-nums">
                <div className="p-3">
                  <div className="text-slate-500">SP đã lập chỉ mục</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {formatNumber(rcmStatus?.indexedProducts)}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">SP còn hàng</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {formatNumber(rcmStatus?.inStockProducts)}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">SP đã gắn cụm</div>
                  <div className="text-base font-semibold text-blue-700 mt-0.5">
                    {formatNumber(rcmStatus?.activeProductClusters)}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">Cặp mua kèm</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {formatNumber(rcmStatus?.coPurchasePairs)}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">Luật Mining nạp</div>
                  <div className="text-base font-semibold text-blue-700 mt-0.5">
                    {formatNumber(rcmStatus?.activeMiningRules)}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">Adaptive Alpha</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {rcmStatus?.adaptiveMiningAlpha !== undefined
                      ? Number(rcmStatus.adaptiveMiningAlpha).toFixed(2)
                      : '---'}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-slate-500">Warm Users</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {formatNumber(rcmStatus?.warmUsers)}
                  </div>
                </div>
              </div>
            </div>

            {/* Model Registry Table */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Lịch sử phiên chạy &amp; Kích hoạt (Zero-Downtime Rollback)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Kích hoạt lại phiên chạy thành công bất kỳ. Riêng <strong>Phân cụm sản phẩm</strong> và <strong>Luật mua kèm</strong> sẽ tự động đồng bộ cache sang Recommendation Engine.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={registryModelFilter}
                    onChange={(e) => setRegistryModelFilter(e.target.value as MiningModelType | 'ALL')}
                    aria-label="Lọc theo mô hình"
                    className="h-7 px-2 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                  >
                    <option value="ALL">Tất cả mô hình</option>
                    <option value="PRODUCT_CLUSTERING">Phân cụm SP</option>
                    <option value="ASSOCIATION_RULE">Luật mua kèm</option>
                    <option value="SEQUENTIAL_PATTERN">Chuỗi hành vi</option>
                    <option value="RFM_CLUSTERING">Phân cụm RFM</option>
                  </select>
                  <select
                    value={registryOriginFilter}
                    onChange={(e) => setRegistryOriginFilter(e.target.value as MiningDataOrigin | 'ALL')}
                    aria-label="Lọc theo nguồn dữ liệu"
                    className="h-7 px-2 bg-white border border-slate-200 rounded-md text-xs text-slate-700"
                  >
                    <option value="ALL">Tất cả nguồn</option>
                    <option value="REAL">REAL</option>
                    <option value="DEMO_BENCHMARK">DEMO_BENCHMARK</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 whitespace-nowrap">Run ID</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Mô hình / Thuật toán</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Nguồn</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Bản ghi</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Trạng thái</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Hoàn tất lúc</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {loadingRuns ? (
                      <TableSkeleton cols={7} rows={5} />
                    ) : runs.length > 0 ? (
                      runs.map((run) => {
                        const statusUpper = String(run.status).toUpperCase();
                        const isSuccess = statusUpper === 'SUCCESS';
                        const statusMeta = RUN_STATUS_META[statusUpper] ?? {
                          label: run.status,
                          dot: 'bg-slate-400',
                        };
                        return (
                          <tr key={run.id} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-4 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              #{run.id}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-medium text-slate-900">
                                  {MODEL_LABELS[run.modelType] || run.modelType}
                                </span>
                                {RCM_SYNCED_MODELS.has(run.modelType) && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-medium">
                                    Đồng bộ gợi ý
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">{run.algorithmName}</div>
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                                {run.dataOrigin}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                              {formatNumber(run.recordCount)}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-1.5 whitespace-nowrap">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                <span className="font-medium text-slate-700">{statusMeta.label}</span>
                                {run.active && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                    ACTIVE
                                  </span>
                                )}
                              </div>
                              {run.note && (
                                <div className="text-[11px] text-slate-500 mt-0.5 max-w-[280px] break-words">
                                  {run.note}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                              {formatDateTime(run.finishedAt || run.startedAt)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              {run.active ? (
                                <span className="text-[11px] text-slate-400">Đang hoạt động</span>
                              ) : isSuccess ? (
                                <button
                                  type="button"
                                  onClick={() => handleActivateRun(run.id)}
                                  disabled={activatingRunId === run.id}
                                  className="inline-flex items-center gap-1 h-7 px-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-md text-[11px] font-medium disabled:opacity-50 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{activatingRunId === run.id ? 'Đang bật...' : 'Kích hoạt'}</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">---</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          Chưa có phiên chạy khai phá dữ liệu nào được ghi nhận.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
