import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../../context/AuthContext';
import { hasRolePermission, PERMISSIONS } from '../../../config/rbac';
import { adminMiningService } from '../../../services/adminMiningService';
import { recommendationService } from '../../../services/recommendationService';
import AdminConfirmModal, { useConfirmModal } from '../../../components/admin/common/confirmModal';
import { extractApiErrorMessage, useToast } from '../../../components/admin/common/toast';
import type {
  AssociationRuleResponse,
  CustomerClusterSummaryResponse,
  MiningDataOrigin,
  MiningModelType,
  MiningPageResponse,
  MiningRunRequest,
  MiningRunResponse,
  MiningRunStatus,
  ProductClusterSample,
  ProductClusterSummaryResponse,
  SequenceGranularity,
  SequentialPatternResponse,
} from '../../../types/adminMining';
import type { RecommendationModelInfoResponse } from '../../../types/recommendation';

type MiningTabKey = 'products' | 'rules' | 'sequences' | 'rfm';

const MODEL_TYPE_OPTIONS: Array<{ value: MiningModelType; label: string; tab: MiningTabKey }> = [
  {
    value: 'PRODUCT_CLUSTERING',
    label: 'Phân cụm Sản phẩm (SPMF K-Means)',
    tab: 'products',
  },
  {
    value: 'ASSOCIATION_RULE',
    label: 'Luật kết hợp mua kèm (SPMF FP-Growth + Agrawal94)',
    tab: 'rules',
  },
  {
    value: 'SEQUENTIAL_PATTERN',
    label: 'Chuỗi hành trình mua (SPMF PrefixSpan)',
    tab: 'sequences',
  },
  {
    value: 'RFM_CLUSTERING',
    label: 'Phân cụm Khách hàng RFM (SPMF K-Means)',
    tab: 'rfm',
  },
];

const MODEL_TYPE_LABELS: Record<MiningModelType, string> = {
  PRODUCT_CLUSTERING: 'Phân cụm Sản phẩm',
  ASSOCIATION_RULE: 'Luật kết hợp',
  SEQUENTIAL_PATTERN: 'Chuỗi hành vi mua',
  RFM_CLUSTERING: 'Phân cụm RFM',
};

const TAB_TO_MODEL_TYPE: Record<MiningTabKey, MiningModelType> = {
  products: 'PRODUCT_CLUSTERING',
  rules: 'ASSOCIATION_RULE',
  sequences: 'SEQUENTIAL_PATTERN',
  rfm: 'RFM_CLUSTERING',
};

const MODEL_TYPE_TO_TAB: Record<MiningModelType, MiningTabKey> = {
  PRODUCT_CLUSTERING: 'products',
  ASSOCIATION_RULE: 'rules',
  SEQUENTIAL_PATTERN: 'sequences',
  RFM_CLUSTERING: 'rfm',
};

function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatNumber(num: number): string {
  return new Intl.NumberFormat('vi-VN').format(num || 0);
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getRunStatusMeta(status: MiningRunStatus): { label: string; className: string } {
  switch (status) {
    case 'SUCCESS':
      return {
        label: 'SUCCESS',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'RUNNING':
      return {
        label: 'RUNNING',
        className: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    case 'SKIPPED_INSUFFICIENT_DATA':
      return {
        label: 'SKIPPED (CHƯA ĐỦ DATA)',
        className: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'FAILED':
    default:
      return {
        label: 'FAILED',
        className: 'bg-red-50 text-red-700 border-red-200',
      };
  }
}

function formatMetricsSummary(metrics: Record<string, unknown>): string {
  if (!metrics || Object.keys(metrics).length === 0) return '—';
  const parts: string[] = [];
  if (typeof metrics.globalSilhouetteScore === 'number') {
    parts.push(`Sil: ${metrics.globalSilhouetteScore.toFixed(4)}`);
  }
  if (typeof metrics.avgLift === 'number') {
    parts.push(`Avg Lift: ${metrics.avgLift.toFixed(2)}`);
  }
  if (typeof metrics.avgConfidence === 'number') {
    parts.push(`Avg Conf: ${(metrics.avgConfidence * 100).toFixed(1)}%`);
  }
  if (typeof metrics.runtimeMs === 'number') {
    parts.push(`${metrics.runtimeMs} ms`);
  }
  return parts.length > 0 ? parts.join(' • ') : '—';
}

function resolveTabParam(raw: string | null): MiningTabKey {
  if (raw === 'rules' || raw === 'sequences' || raw === 'rfm' || raw === 'products') {
    return raw;
  }
  return 'products';
}

export default function DataMiningDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { confirm, confirmModalProps } = useConfirmModal();
  const [searchParams, setSearchParams] = useSearchParams();

  const canRunMining = hasRolePermission(user?.role, PERMISSIONS.DATA_MINING_RUN);

  const [activeTab, setActiveTab] = useState<MiningTabKey>(() =>
    resolveTabParam(searchParams.get('tab'))
  );

  // Sync URL query param -> activeTab
  useEffect(() => {
    const paramTab = resolveTabParam(searchParams.get('tab'));
    if (paramTab !== activeTab) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleSelectTab = (tab: MiningTabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // ==================== 1. ONLINE RECOMMENDATION STATUS ====================
  const [modelStatus, setModelStatus] = useState<RecommendationModelInfoResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);
  const [refreshingModel, setRefreshingModel] = useState<boolean>(false);

  const loadModelStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const status = await recommendationService.getModelStatus();
      setModelStatus(status);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể tải trạng thái mô hình gợi ý'));
    } finally {
      setLoadingStatus(false);
    }
  }, [toast]);

  const handleRefreshRecommendationModel = async () => {
    setRefreshingModel(true);
    try {
      const updated = await recommendationService.refreshModel();
      setModelStatus(updated);
      toast.success(
        `Đã làm mới chỉ mục ${formatNumber(updated.indexedProducts)} sản phẩm (${updated.buildTimeMs} ms).`
      );
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Làm mới chỉ mục thất bại'));
    } finally {
      setRefreshingModel(false);
    }
  };

  // ==================== 2. RUN SPMF PIPELINE FORM ====================
  const [runModelType, setRunModelType] = useState<MiningModelType>('PRODUCT_CLUSTERING');
  const [runDataOrigin, setRunDataOrigin] = useState<MiningDataOrigin>('REAL');
  const [runK, setRunK] = useState<number>(4);
  const [runMinSupport, setRunMinSupport] = useState<number>(0.025);
  const [runMinConfidence, setRunMinConfidence] = useState<number>(0.3);
  const [runMinLift, setRunMinLift] = useState<number>(1.2);
  const [runGranularity, setRunGranularity] = useState<SequenceGranularity>('CATEGORY');
  const [runActivateOnSuccess, setRunActivateOnSuccess] = useState<boolean>(true);
  const [isExecutingRun, setIsExecutingRun] = useState<boolean>(false);

  const handleRunModelTypeChange = (nextType: MiningModelType) => {
    setRunModelType(nextType);
    if (nextType === 'PRODUCT_CLUSTERING') {
      setRunDataOrigin('REAL');
      setRunK(4);
    } else if (nextType === 'RFM_CLUSTERING') {
      setRunK(4);
    } else if (nextType === 'ASSOCIATION_RULE') {
      setRunMinSupport(0.025);
      setRunMinConfidence(0.3);
      setRunMinLift(1.2);
    } else if (nextType === 'SEQUENTIAL_PATTERN') {
      setRunGranularity('CATEGORY');
      setRunMinSupport(0.15);
    }
  };

  // ==================== 3. INSPECTED RUN IDS PER TAB ====================
  const [inspectedRunIds, setInspectedRunIds] = useState<Partial<Record<MiningModelType, number>>>({});

  // ==================== 4. TAB DATA STATES ====================
  // Tab 1: Product Clustering
  const [productClusters, setProductClusters] = useState<ProductClusterSummaryResponse | null>(null);
  const [loadingProductClusters, setLoadingProductClusters] = useState<boolean>(false);
  const [productClusterItems, setProductClusterItems] =
    useState<MiningPageResponse<ProductClusterSample> | null>(null);
  const [loadingProductItems, setLoadingProductItems] = useState<boolean>(false);
  const [selectedProductClusterId, setSelectedProductClusterId] = useState<string>('');
  const [productKeywordInput, setProductKeywordInput] = useState<string>('');
  const [debouncedProductKeyword, setDebouncedProductKeyword] = useState<string>('');
  const [productItemsPage, setProductItemsPage] = useState<number>(0);

  // Tab 2: Association Rules
  const [associationRules, setAssociationRules] = useState<AssociationRuleResponse[]>([]);
  const [loadingRules, setLoadingRules] = useState<boolean>(false);
  const [ruleMinLift, setRuleMinLift] = useState<string>('1.0');
  const [ruleMinConfidence, setRuleMinConfidence] = useState<string>('0.2');

  // Tab 3: Sequential Patterns
  const [sequentialPatterns, setSequentialPatterns] = useState<SequentialPatternResponse[]>([]);
  const [loadingSequences, setLoadingSequences] = useState<boolean>(false);

  // Tab 4: Customer RFM Clustering
  const [customerClusters, setCustomerClusters] = useState<CustomerClusterSummaryResponse | null>(null);
  const [loadingRfm, setLoadingRfm] = useState<boolean>(false);
  const [selectedRfmClusterId, setSelectedRfmClusterId] = useState<number | null>(null);

  // ==================== 5. MODEL REGISTRY (RUNS HISTORY) ====================
  const [runs, setRuns] = useState<MiningRunResponse[]>([]);
  const [loadingRuns, setLoadingRuns] = useState<boolean>(false);
  const [filterRunModelType, setFilterRunModelType] = useState<MiningModelType | ''>('');
  const [filterRunOrigin, setFilterRunOrigin] = useState<MiningDataOrigin | ''>('');
  const [activatingRunId, setActivatingRunId] = useState<number | null>(null);

  // Debounce keyword search for product cluster items
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedProductKeyword(productKeywordInput.trim());
      setProductItemsPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [productKeywordInput]);

  const loadRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const list = await adminMiningService.listRuns({
        modelType: filterRunModelType,
        dataOrigin: filterRunOrigin,
        limit: 30,
      });
      setRuns(list);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể tải lịch sử phiên chạy'));
    } finally {
      setLoadingRuns(false);
    }
  }, [filterRunModelType, filterRunOrigin, toast]);

  const loadProductClusters = useCallback(
    async (overrideRunId?: number) => {
      setLoadingProductClusters(true);
      try {
        const res = await adminMiningService.getProductClusters(
          overrideRunId ?? inspectedRunIds.PRODUCT_CLUSTERING
        );
        setProductClusters(res);
      } catch (err) {
        toast.error(extractApiErrorMessage(err, 'Không thể tải phân cụm sản phẩm'));
      } finally {
        setLoadingProductClusters(false);
      }
    },
    [inspectedRunIds.PRODUCT_CLUSTERING, toast]
  );

  const loadProductClusterItems = useCallback(async () => {
    setLoadingProductItems(true);
    try {
      const res = await adminMiningService.getProductClusterItems({
        runId: inspectedRunIds.PRODUCT_CLUSTERING,
        clusterId:
          selectedProductClusterId !== '' ? Number(selectedProductClusterId) : undefined,
        keyword: debouncedProductKeyword || undefined,
        page: productItemsPage,
        size: 10,
      });
      setProductClusterItems(res);
    } catch {
      setProductClusterItems(null);
    } finally {
      setLoadingProductItems(false);
    }
  }, [
    inspectedRunIds.PRODUCT_CLUSTERING,
    selectedProductClusterId,
    debouncedProductKeyword,
    productItemsPage,
  ]);

  const loadAssociationRules = useCallback(
    async (overrideRunId?: number) => {
      setLoadingRules(true);
      try {
        const minL = ruleMinLift !== '' ? Number(ruleMinLift) : undefined;
        const minC = ruleMinConfidence !== '' ? Number(ruleMinConfidence) : undefined;
        const list = await adminMiningService.getAssociationRules({
          runId: overrideRunId ?? inspectedRunIds.ASSOCIATION_RULE,
          minLift: minL !== undefined && !Number.isNaN(minL) ? minL : undefined,
          minConfidence: minC !== undefined && !Number.isNaN(minC) ? minC : undefined,
          limit: 50,
        });
        setAssociationRules(list);
      } catch (err) {
        toast.error(extractApiErrorMessage(err, 'Không thể tải luật kết hợp'));
      } finally {
        setLoadingRules(false);
      }
    },
    [inspectedRunIds.ASSOCIATION_RULE, ruleMinLift, ruleMinConfidence, toast]
  );

  const loadSequentialPatterns = useCallback(
    async (overrideRunId?: number) => {
      setLoadingSequences(true);
      try {
        const list = await adminMiningService.getSequentialPatterns({
          runId: overrideRunId ?? inspectedRunIds.SEQUENTIAL_PATTERN,
          limit: 50,
        });
        setSequentialPatterns(list);
      } catch (err) {
        toast.error(extractApiErrorMessage(err, 'Không thể tải chuỗi hành vi mua'));
      } finally {
        setLoadingSequences(false);
      }
    },
    [inspectedRunIds.SEQUENTIAL_PATTERN, toast]
  );

  const loadCustomerClusters = useCallback(
    async (overrideRunId?: number) => {
      setLoadingRfm(true);
      try {
        const res = await adminMiningService.getCustomerClustersSummary(
          overrideRunId ?? inspectedRunIds.RFM_CLUSTERING
        );
        setCustomerClusters(res);
        setSelectedRfmClusterId(null);
      } catch (err) {
        toast.error(extractApiErrorMessage(err, 'Không thể tải phân cụm khách hàng RFM'));
      } finally {
        setLoadingRfm(false);
      }
    },
    [inspectedRunIds.RFM_CLUSTERING, toast]
  );

  // Initial load
  useEffect(() => {
    void loadModelStatus();
  }, [loadModelStatus]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    if (activeTab === 'products') {
      void loadProductClusters();
    } else if (activeTab === 'rules') {
      void loadAssociationRules();
    } else if (activeTab === 'sequences') {
      void loadSequentialPatterns();
    } else if (activeTab === 'rfm') {
      void loadCustomerClusters();
    }
  }, [
    activeTab,
    loadProductClusters,
    loadAssociationRules,
    loadSequentialPatterns,
    loadCustomerClusters,
  ]);

  useEffect(() => {
    if (activeTab === 'products') {
      void loadProductClusterItems();
    }
  }, [activeTab, loadProductClusterItems]);

  // Execute Mining Run
  const handleExecuteMining = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRunMining) return;

    const payload: MiningRunRequest = {
      modelType: runModelType,
      dataOrigin: runModelType === 'PRODUCT_CLUSTERING' ? 'REAL' : runDataOrigin,
      activateOnSuccess: runActivateOnSuccess,
    };

    if (runModelType === 'PRODUCT_CLUSTERING' || runModelType === 'RFM_CLUSTERING') {
      payload.k = Math.min(10, Math.max(2, Number(runK) || 4));
    } else if (runModelType === 'ASSOCIATION_RULE') {
      payload.minSupport = Number(runMinSupport);
      payload.minConfidence = Number(runMinConfidence);
      payload.minLift = Number(runMinLift);
    } else if (runModelType === 'SEQUENTIAL_PATTERN') {
      payload.granularity = runGranularity;
      payload.minSupport = Number(runMinSupport);
    }

    setIsExecutingRun(true);
    try {
      const res = await adminMiningService.runMining(payload);
      if (res.status === 'SUCCESS') {
        toast.success(
          res.note ||
            `Hoàn tất ${MODEL_TYPE_LABELS[res.modelType]} (${formatNumber(res.recordCount)} bản ghi).`
        );
      } else if (res.status === 'SKIPPED_INSUFFICIENT_DATA') {
        toast.warning(
          res.note || 'Chưa đủ dữ liệu giao dịch thật đạt ngưỡng để thực thi thuật toán.'
        );
      } else {
        toast.error(res.note || 'Phiên chạy thuật toán thất bại.');
      }

      // Reset inspected run for that type so active/latest is shown, switch to target tab
      const targetTab = MODEL_TYPE_TO_TAB[res.modelType];
      setInspectedRunIds((prev) => {
        const next = { ...prev };
        delete next[res.modelType];
        return next;
      });
      handleSelectTab(targetTab);

      await Promise.all([loadRuns(), loadModelStatus()]);
      if (res.modelType === 'PRODUCT_CLUSTERING') {
        setProductItemsPage(0);
        await Promise.all([loadProductClusters(), loadProductClusterItems()]);
      } else if (res.modelType === 'ASSOCIATION_RULE') {
        await loadAssociationRules();
      } else if (res.modelType === 'SEQUENTIAL_PATTERN') {
        await loadSequentialPatterns();
      } else if (res.modelType === 'RFM_CLUSTERING') {
        await loadCustomerClusters();
      }
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Lỗi khi chạy thuật toán khai phá dữ liệu'));
    } finally {
      setIsExecutingRun(false);
    }
  };

  // Activate / Rollback Run
  const handleActivateRun = async (run: MiningRunResponse) => {
    const confirmed = await confirm(
      {
        title: `Kích hoạt phiên bản #${run.id}?`,
        message: `Mô hình "${MODEL_TYPE_LABELS[run.modelType]}" (${run.dataOrigin}) sẽ được đặt làm phiên bản active.`,
        description:
          'RecommendationService sẽ tự động làm mới bộ nhớ đệm mà không gây gián đoạn hệ thống (Zero-Downtime Rollback).',
        confirmText: 'Xác nhận kích hoạt',
        cancelText: 'Hủy',
        variant: 'primary',
        itemPreview: {
          title: run.algorithmName,
          subtitle: `${formatNumber(run.recordCount)} bản ghi • ${formatMetricsSummary(run.metrics)}`,
          badge: `Run #${run.id}`,
        },
      },
      async () => {
        setActivatingRunId(run.id);
        try {
          await adminMiningService.activateRun(run.id);
          toast.success(`Đã kích hoạt phiên chạy #${run.id} thành công.`);
          setInspectedRunIds((prev) => {
            const next = { ...prev };
            delete next[run.modelType];
            return next;
          });
          await Promise.all([loadRuns(), loadModelStatus()]);
          if (run.modelType === 'PRODUCT_CLUSTERING') {
            await Promise.all([loadProductClusters(), loadProductClusterItems()]);
          } else if (run.modelType === 'ASSOCIATION_RULE') {
            await loadAssociationRules();
          } else if (run.modelType === 'SEQUENTIAL_PATTERN') {
            await loadSequentialPatterns();
          } else if (run.modelType === 'RFM_CLUSTERING') {
            await loadCustomerClusters();
          }
        } catch (err) {
          toast.error(extractApiErrorMessage(err, `Không thể kích hoạt phiên #${run.id}`));
          throw err;
        } finally {
          setActivatingRunId(null);
        }
      }
    );
    void confirmed;
  };

  // Inspect specific historical run
  const handleInspectRun = (run: MiningRunResponse) => {
    const tab = MODEL_TYPE_TO_TAB[run.modelType];
    setInspectedRunIds((prev) => ({ ...prev, [run.modelType]: run.id }));
    setProductItemsPage(0);
    handleSelectTab(tab);
  };

  const handleResetToActiveRun = (type: MiningModelType) => {
    setInspectedRunIds((prev) => {
      const next = { ...prev };
      delete next[type];
      return next;
    });
    setProductItemsPage(0);
  };

  // Chart data for Product Clustering
  const productChartData = useMemo(() => {
    if (!productClusters?.clusters) return [];
    return productClusters.clusters.map((c) => ({
      name: c.clusterLabel.replace('Phân khúc ', ''),
      productCount: c.productCount,
      avgPriceMillion: Math.round((c.avgPriceVnd / 1_000_000) * 10) / 10,
      avgSpecScore: c.avgSpecScore,
    }));
  }, [productClusters]);

  // Visible RFM members (optionally filtered by clicked cluster card)
  const displayedRfmMembers = useMemo(() => {
    if (!customerClusters?.clusters) return [];
    const groups =
      selectedRfmClusterId !== null
        ? customerClusters.clusters.filter((c) => c.clusterId === selectedRfmClusterId)
        : customerClusters.clusters;

    return groups.flatMap((g) =>
      g.members.map((m) => ({
        ...m,
        clusterId: g.clusterId,
        clusterLabel: g.clusterLabel,
      }))
    );
  }, [customerClusters, selectedRfmClusterId]);

  const currentModelForActiveTab = TAB_TO_MODEL_TYPE[activeTab];
  const inspectedRunForActiveTab = inspectedRunIds[currentModelForActiveTab];

  return (
    <div className="min-h-screen bg-[#F8FAFC] space-y-5 pb-10">
      {/* ==================== PAGE HEADER ==================== */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">Phân tích &amp; Khai phá dữ liệu</span>
            <span className="text-slate-300">/</span>
            <span>SPMF Data Mining &amp; Recommendation</span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight mt-1 flex items-center gap-2">
            <Cpu className="w-6 h-6 text-blue-600 shrink-0" />
            <span>Khai phá Dữ liệu SPMF &amp; Mô hình Gợi ý</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản trị 4 thuật toán SPMF (K-Means sản phẩm, FP-Growth, PrefixSpan, RFM) và giám sát chỉ mục Hybrid Recommendation thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadModelStatus();
              void loadRuns();
            }}
            disabled={loadingStatus || loadingRuns}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Tải lại trạng thái</span>
          </button>

          {canRunMining && (
            <button
              type="button"
              onClick={() => void handleRefreshRecommendationModel()}
              disabled={refreshingModel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 ${refreshingModel ? 'animate-spin' : ''}`} />
              <span>{refreshingModel ? 'Đang làm mới...' : 'Làm mới chỉ mục gợi ý'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ==================== ONLINE RECOMMENDATION STATUS STRIP ==================== */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-semibold text-slate-900">
              {modelStatus?.modelName || 'Unified Hybrid Content-Based TF-IDF + SPMF Mining Model'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
                modelStatus?.excludeSeedOrders !== false
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <CheckCircle2 className="w-3 h-3" />
              {modelStatus?.excludeSeedOrders !== false
                ? 'Cách ly đơn mẫu (100% Real Catalog)'
                : 'Đang bao gồm dữ liệu seed'}
            </span>
            <span className="text-slate-500 tabular-nums">
              Cập nhật: <strong className="text-slate-700">{formatDateTime(modelStatus?.lastBuiltAt)}</strong>
              {modelStatus?.buildTimeMs ? ` (${modelStatus.buildTimeMs} ms)` : ''}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">SP đã vector hóa</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? formatNumber(modelStatus.indexedProducts) : '—'}
            </p>
            <span className="text-[11px] text-emerald-600 font-medium">
              {modelStatus ? `${formatNumber(modelStatus.inStockProducts)} SP còn hàng` : '—'}
            </span>
          </div>

          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">Từ điển TF-IDF</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? formatNumber(modelStatus.vocabularySize) : '—'}
            </p>
            <span className="text-[11px] text-slate-500">Đặc trưng kỹ thuật</span>
          </div>

          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">Phân cụm SPMF</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? formatNumber(modelStatus.activeProductClusters) : '—'}
            </p>
            <span className="text-[11px] text-slate-500">SP gắn nhãn phân khúc</span>
          </div>

          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">Luật kết hợp SPMF</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? formatNumber(modelStatus.activeMiningRules) : '—'}
            </p>
            <span className="text-[11px] text-slate-500">
              Nguồn: {modelStatus?.miningRuleOrigin || 'NONE'}
            </span>
          </div>

          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">Trọng số thích nghi α</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? modelStatus.adaptiveMiningAlpha.toFixed(2) : '0.00'}
            </p>
            <span className="text-[11px] text-slate-500">
              {modelStatus?.adaptiveMiningAlpha === 0 ? 'Chế độ Catalog-First' : 'Chế độ Hybrid'}
            </span>
          </div>

          <div className="p-4 space-y-1 tabular-nums">
            <span className="text-[11px] font-medium text-slate-500">Khách có tương tác</span>
            <p className="text-xl font-semibold text-slate-900">
              {modelStatus ? formatNumber(modelStatus.warmUsers) : '—'}
            </p>
            <span className="text-[11px] text-slate-500">
              {modelStatus ? `${formatNumber(modelStatus.coPurchasePairs)} cặp mua kèm` : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* ==================== RUN SPMF PIPELINE CONTROL PANEL ==================== */}
      {canRunMining && (
        <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Thực thi Pipeline Khai phá Dữ liệu SPMF
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chạy thủ công 1 trong 4 thuật toán SPMF. Hệ thống có khóa đơn luồng tránh chạy chồng lấn và Production Guard bảo vệ dữ liệu thật.
              </p>
            </div>
          </div>

          <form onSubmit={handleExecuteMining} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Model Type */}
              <div className="lg:col-span-2 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Thuật toán khai phá
                </label>
                <select
                  value={runModelType}
                  onChange={(e) => handleRunModelTypeChange(e.target.value as MiningModelType)}
                  className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  {MODEL_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Data Origin */}
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Nguồn dữ liệu
                </label>
                <select
                  value={runModelType === 'PRODUCT_CLUSTERING' ? 'REAL' : runDataOrigin}
                  disabled={runModelType === 'PRODUCT_CLUSTERING'}
                  onChange={(e) => setRunDataOrigin(e.target.value as MiningDataOrigin)}
                  className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500 cursor-pointer"
                >
                  <option value="REAL">REAL (Dữ liệu vận hành thật)</option>
                  <option value="DEMO_BENCHMARK">DEMO_BENCHMARK (Tập đơn V3)</option>
                </select>
              </div>

              {/* Dynamic parameters */}
              {(runModelType === 'PRODUCT_CLUSTERING' || runModelType === 'RFM_CLUSTERING') && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Số cụm K (2..10)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={runK}
                    onChange={(e) => setRunK(Number(e.target.value))}
                    className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              {runModelType === 'ASSOCIATION_RULE' && (
                <>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Min Support (0..1)
                    </label>
                    <input
                      type="number"
                      step="0.005"
                      min={0.001}
                      max={1}
                      value={runMinSupport}
                      onChange={(e) => setRunMinSupport(Number(e.target.value))}
                      className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Min Confidence / Min Lift
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        step="0.05"
                        min={0.01}
                        max={1}
                        value={runMinConfidence}
                        onChange={(e) => setRunMinConfidence(Number(e.target.value))}
                        title="minConfidence"
                        className="w-full h-9 px-2 bg-white border border-slate-200 rounded-md text-xs text-slate-800 tabular-nums focus:outline-none focus:border-blue-600"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min={0.5}
                        value={runMinLift}
                        onChange={(e) => setRunMinLift(Number(e.target.value))}
                        title="minLift"
                        className="w-full h-9 px-2 bg-white border border-slate-200 rounded-md text-xs text-slate-800 tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </>
              )}

              {runModelType === 'SEQUENTIAL_PATTERN' && (
                <>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Mức độ chi tiết (Granularity)
                    </label>
                    <select
                      value={runGranularity}
                      onChange={(e) => {
                        const g = e.target.value as SequenceGranularity;
                        setRunGranularity(g);
                        setRunMinSupport(g === 'CATEGORY' ? 0.15 : 0.08);
                      }}
                      className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                    >
                      <option value="CATEGORY">CATEGORY (Theo danh mục)</option>
                      <option value="PRODUCT">PRODUCT (Theo sản phẩm)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Min Support (0..1)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.005}
                      max={1}
                      value={runMinSupport}
                      onChange={(e) => setRunMinSupport(Number(e.target.value))}
                      className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </>
              )}

              {/* Submit button */}
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={isExecutingRun}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isExecutingRun ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{isExecutingRun ? 'Đang chạy SPMF...' : 'Chạy thuật toán'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={runActivateOnSuccess}
                  onChange={(e) => setRunActivateOnSuccess(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Tự động kích hoạt mô hình (is_active = 1) và làm mới cache Recommendation nếu chạy thành công</span>
              </label>

              {runModelType !== 'PRODUCT_CLUSTERING' && runDataOrigin === 'DEMO_BENCHMARK' && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Chế độ DEMO_BENCHMARK dùng đơn mẫu V3 để kiểm chứng thuật toán — không trộn vào gợi ý Production khi use-demo-mining-rules = false.
                  </span>
                </div>
              )}
            </div>
          </form>
        </section>
      )}

      {/* ==================== 4 MINING RESULT TABS ==================== */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Tab Bar */}
        <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { key: 'products' as const, label: 'Phân cụm Sản phẩm', icon: Layers },
              { key: 'rules' as const, label: 'Luật kết hợp', icon: GitBranch },
              { key: 'sequences' as const, label: 'Chuỗi hành trình mua', icon: Database },
              { key: 'rfm' as const, label: 'Phân cụm Khách hàng RFM', icon: Users },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => handleSelectTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-blue-600 text-blue-600 bg-white rounded-t-md'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {inspectedRunForActiveTab !== undefined && (
            <div className="flex items-center gap-2 pb-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-medium tabular-nums">
                Đang xem lịch sử Run #{inspectedRunForActiveTab}
              </span>
              <button
                type="button"
                onClick={() => handleResetToActiveRun(currentModelForActiveTab)}
                className="text-blue-600 hover:underline font-medium cursor-pointer"
              >
                Quay về phiên Active
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: PRODUCT CLUSTERING */}
        {activeTab === 'products' && (
          <div className="p-5 space-y-5">
            {loadingProductClusters ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                Đang tải kết quả phân cụm sản phẩm...
              </div>
            ) : !productClusters || productClusters.clusters.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có phiên phân cụm sản phẩm nào đang kích hoạt
                </p>
                <p className="text-xs text-slate-500">
                  Hãy chạy pipeline <strong>PRODUCT_CLUSTERING</strong> phía trên để phân khúc toàn bộ sản phẩm thật theo giá &amp; cấu hình kỹ thuật.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md px-4 py-3 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Phiên bản: <strong className="text-slate-900">Run #{productClusters.runId}</strong>
                    </span>
                    <span>
                      Tổng sản phẩm: <strong className="text-slate-900">{formatNumber(productClusters.totalProducts)}</strong>
                    </span>
                    <span>
                      Global Silhouette Score:{' '}
                      <strong className="text-blue-700">{productClusters.globalSilhouetteScore.toFixed(4)}</strong>
                    </span>
                  </div>
                  <span className="text-slate-500">
                    Hoàn tất: {formatDateTime(productClusters.finishedAt)}
                  </span>
                </div>

                {/* BarChart: Số lượng SP & Giá TB theo phân khúc */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-md p-4">
                    <h3 className="text-xs font-semibold text-slate-800 mb-3">
                      Phân bổ số lượng sản phẩm theo 4 phân khúc
                    </h3>
                    <div className="h-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={productChartData} margin={{ top: 6, right: 12, left: -12, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip
                            formatter={(val: unknown) => [formatNumber(Number(val || 0)) + ' SP', 'Số lượng']}
                            contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                          />
                          <Bar dataKey="productCount" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={44} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-md p-4">
                    <h3 className="text-xs font-semibold text-slate-800 mb-3">
                      Chỉ số cấu hình trung bình (Spec Score) theo phân khúc
                    </h3>
                    <div className="h-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={productChartData} margin={{ top: 6, right: 12, left: -12, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip
                            formatter={(val: unknown) => [Number(val || 0).toFixed(2) + ' điểm', 'Spec Score TB']}
                            contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                          />
                          <Bar dataKey="avgSpecScore" fill="#0EA5E9" radius={[3, 3, 0, 0]} maxBarSize={44} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Cluster summary table */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">Phân khúc</th>
                        <th className="py-2.5 px-4 text-right">Số lượng SP</th>
                        <th className="py-2.5 px-4 text-right">Giá thấp nhất</th>
                        <th className="py-2.5 px-4 text-right">Giá trung bình</th>
                        <th className="py-2.5 px-4 text-right">Giá cao nhất</th>
                        <th className="py-2.5 px-4 text-right">Spec Score TB</th>
                        <th className="py-2.5 px-4 text-right">Silhouette TB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
                      {productClusters.clusters.map((g) => (
                        <tr key={g.clusterId} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            [{g.clusterId}] {g.clusterLabel}
                          </td>
                          <td className="py-3 px-4 text-right font-medium">
                            {formatNumber(g.productCount)}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-600">
                            {formatVND(g.minPriceVnd)}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-blue-700">
                            {formatVND(g.avgPriceVnd)}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-600">
                            {formatVND(g.maxPriceVnd)}
                          </td>
                          <td className="py-3 px-4 text-right">{g.avgSpecScore.toFixed(2)}</td>
                          <td className="py-3 px-4 text-right font-medium">
                            {g.avgSilhouette.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Paged Product Cluster Items Lookup */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">
                        Tra cứu chi tiết toàn bộ sản phẩm đã phân cụm
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Tổng {formatNumber(productClusterItems?.totalElements ?? 0)} sản phẩm khớp bộ lọc
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedProductClusterId}
                        onChange={(e) => {
                          setSelectedProductClusterId(e.target.value);
                          setProductItemsPage(0);
                        }}
                        className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer"
                      >
                        <option value="">Tất cả phân khúc</option>
                        {productClusters.clusters.map((g) => (
                          <option key={g.clusterId} value={String(g.clusterId)}>
                            [{g.clusterId}] {g.clusterLabel}
                          </option>
                        ))}
                      </select>

                      <div className="relative w-56">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={productKeywordInput}
                          onChange={(e) => setProductKeywordInput(e.target.value)}
                          placeholder="Tìm tên hoặc mã sản phẩm..."
                          className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">ID / Mã SP</th>
                          <th className="py-2.5 px-4 min-w-[240px]">Tên sản phẩm</th>
                          <th className="py-2.5 px-4">Danh mục</th>
                          <th className="py-2.5 px-4">Phân khúc</th>
                          <th className="py-2.5 px-4 text-right">Giá bán</th>
                          <th className="py-2.5 px-4 text-right">Spec Score</th>
                          <th className="py-2.5 px-4 text-right">Silhouette</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
                        {loadingProductItems ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Đang tải danh sách sản phẩm...
                            </td>
                          </tr>
                        ) : productClusterItems && productClusterItems.content.length > 0 ? (
                          productClusterItems.content.map((item) => (
                            <tr key={item.productId} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4">
                                <span className="font-medium text-slate-900">#{item.productId}</span>
                                <div className="text-[11px] text-slate-500">{item.productCode}</div>
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900">
                                {item.productName}
                              </td>
                              <td className="py-2.5 px-4 text-slate-600">{item.categoryName}</td>
                              <td className="py-2.5 px-4">
                                <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                                  {item.clusterLabel || `Cụm #${item.clusterId ?? 0}`}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-slate-900">
                                {formatVND(item.priceVnd)}
                              </td>
                              <td className="py-2.5 px-4 text-right">{item.specScore.toFixed(1)}</td>
                              <td className="py-2.5 px-4 text-right">
                                {item.silhouetteSample.toFixed(4)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Không tìm thấy sản phẩm nào khớp bộ lọc
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {productClusterItems && productClusterItems.totalPages > 1 && (
                    <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                      <span>
                        Trang {productClusterItems.pageNumber + 1} / {productClusterItems.totalPages}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={productClusterItems.first}
                          onClick={() => setProductItemsPage((p) => Math.max(0, p - 1))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={productClusterItems.last}
                          onClick={() => setProductItemsPage((p) => p + 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <span>Sau</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: ASSOCIATION RULES */}
        {activeTab === 'rules' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Min Lift
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={ruleMinLift}
                    onChange={(e) => setRuleMinLift(e.target.value)}
                    className="w-24 h-8 px-2.5 border border-slate-200 rounded-md text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Min Confidence
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={ruleMinConfidence}
                    onChange={(e) => setRuleMinConfidence(e.target.value)}
                    className="w-28 h-8 px-2.5 border border-slate-200 rounded-md text-xs tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAssociationRules()}
                  className="mt-4 h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium cursor-pointer"
                >
                  Áp dụng bộ lọc
                </button>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                Hiển thị <strong>{formatNumber(associationRules.length)}</strong> luật kết hợp
              </span>
            </div>

            {loadingRules ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                Đang tải danh sách luật kết hợp...
              </div>
            ) : associationRules.length === 0 ? (
              <div className="py-10 px-4 text-center bg-slate-50 rounded-md border border-slate-200 space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có luật kết hợp nào được kích hoạt
                </p>
                <p className="text-xs text-slate-500 max-w-xl mx-auto">
                  Ở chế độ <strong>REAL</strong>, Production Guard yêu cầu tối thiểu <strong>50 đơn hàng hoàn tất thật (&gt;= 2 sản phẩm/đơn)</strong> trước khi sinh luật FP-Growth. Trong lúc chờ đủ dữ liệu thật, hệ thống tự động dùng <strong>6 luật tương thích phần cứng PC</strong>. Bạn có thể chọn nguồn <strong>DEMO_BENCHMARK</strong> ở bảng chạy để kiểm chứng thuật toán trên tập đơn V3.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">#</th>
                      <th className="py-2.5 px-4 min-w-[220px]">Nếu khách mua (Antecedents)</th>
                      <th className="py-2.5 px-4 w-8"></th>
                      <th className="py-2.5 px-4 min-w-[220px]">Thì mua kèm (Consequents)</th>
                      <th className="py-2.5 px-4 text-right">Support</th>
                      <th className="py-2.5 px-4 text-right">Confidence</th>
                      <th className="py-2.5 px-4 text-right">Lift</th>
                      <th className="py-2.5 px-4 text-right">Số đơn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
                    {associationRules.map((rule, idx) => (
                      <tr key={rule.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {rule.antecedents.map((item) => (
                              <span
                                key={item.id}
                                className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100 text-[11px] font-medium"
                              >
                                {item.name}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-slate-400">
                          <ArrowRight className="w-4 h-4" />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {rule.consequents.map((item) => (
                              <span
                                key={item.id}
                                className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-100 text-[11px] font-medium"
                              >
                                {item.name}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">{(rule.support * 100).toFixed(2)}%</td>
                        <td className="py-3 px-4 text-right font-medium">
                          {(rule.confidence * 100).toFixed(1)}%
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-blue-700">
                          {rule.lift.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">{formatNumber(rule.occurrenceCount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: SEQUENTIAL PATTERNS */}
        {activeTab === 'sequences' && (
          <div className="p-5 space-y-4">
            {loadingSequences ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                Đang tải chuỗi hành vi mua nối tiếp...
              </div>
            ) : sequentialPatterns.length === 0 ? (
              <div className="py-10 px-4 text-center bg-slate-50 rounded-md border border-slate-200 space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có chuỗi hành trình mua nào được kích hoạt
                </p>
                <p className="text-xs text-slate-500 max-w-xl mx-auto">
                  SPMF AlgoPrefixSpan yêu cầu tối thiểu <strong>20 khách hàng thật</strong> có từ 2 đơn hàng nối tiếp trở lên ở chế độ <strong>REAL</strong> (hoặc chạy với nguồn <strong>DEMO_BENCHMARK</strong> để kiểm chứng trên tập đơn V3).
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 w-12">#</th>
                      <th className="py-2.5 px-4">Mức độ</th>
                      <th className="py-2.5 px-4 min-w-[340px]">Chuỗi hành trình nâng cấp / mua nối tiếp</th>
                      <th className="py-2.5 px-4 text-right">Số khách (Support)</th>
                      <th className="py-2.5 px-4 text-right">Tỷ lệ hỗ trợ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
                    {sequentialPatterns.map((sp, idx) => (
                      <tr key={sp.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            {sp.granularity === 'CATEGORY' ? 'Danh mục' : 'Sản phẩm'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sp.steps.map((step, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-100 text-[11px] font-medium">
                                  {step.map((it) => it.name).join(' + ')}
                                </span>
                                {sIdx < sp.steps.length - 1 && (
                                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {formatNumber(sp.supportCount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {(sp.supportRatio * 100).toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: CUSTOMER RFM CLUSTERING */}
        {activeTab === 'rfm' && (
          <div className="p-5 space-y-5">
            {loadingRfm ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                Đang tải kết quả phân cụm khách hàng RFM...
              </div>
            ) : !customerClusters || customerClusters.clusters.length === 0 ? (
              <div className="py-10 px-4 text-center bg-slate-50 rounded-md border border-slate-200 space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Chưa có kết quả phân cụm khách hàng RFM nào được kích hoạt
                </p>
                <p className="text-xs text-slate-500 max-w-xl mx-auto">
                  Chế độ <strong>REAL</strong> yêu cầu tối thiểu <strong>20 khách hàng thật</strong> có đơn hàng hoàn tất. Bạn có thể chọn <strong>RFM_CLUSTERING</strong> + <strong>DEMO_BENCHMARK</strong> để kiểm chứng thuật toán trên tập V3.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md px-4 py-3 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Phiên bản: <strong className="text-slate-900">Run #{customerClusters.runId}</strong>
                    </span>
                    <span>
                      Tổng khách hàng: <strong className="text-slate-900">{formatNumber(customerClusters.totalCustomers)}</strong>
                    </span>
                    <span>
                      Global Silhouette Score:{' '}
                      <strong className="text-blue-700">{customerClusters.globalSilhouetteScore.toFixed(4)}</strong>
                    </span>
                  </div>
                  {selectedRfmClusterId !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedRfmClusterId(null)}
                      className="text-blue-600 hover:underline font-medium cursor-pointer"
                    >
                      Hiển thị tất cả cụm
                    </button>
                  )}
                </div>

                {/* 4 RFM cluster cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {customerClusters.clusters.map((c) => {
                    const activeCard = selectedRfmClusterId === c.clusterId;
                    return (
                      <button
                        key={c.clusterId}
                        type="button"
                        onClick={() =>
                          setSelectedRfmClusterId((prev) =>
                            prev === c.clusterId ? null : c.clusterId
                          )
                        }
                        className={`text-left p-4 rounded-md border transition-colors cursor-pointer space-y-2 tabular-nums ${
                          activeCard
                            ? 'border-blue-600 bg-blue-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {c.clusterLabel}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            {c.customerCount} KH
                          </span>
                        </div>
                        <p className="text-lg font-semibold text-blue-700">
                          {formatVND(c.totalRevenueVnd)}
                        </p>
                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          <div>R TB: {c.avgRecencyDays} ngày • F TB: {c.avgFrequency} đơn</div>
                          <div>M TB: {formatVND(c.avgMonetaryVnd)} • Sil: {c.avgSilhouette.toFixed(3)}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Members table */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">Khách hàng</th>
                        <th className="py-2.5 px-4">Nhóm RFM</th>
                        <th className="py-2.5 px-4 text-right">Recency (ngày)</th>
                        <th className="py-2.5 px-4 text-right">Frequency (đơn)</th>
                        <th className="py-2.5 px-4 text-right">Monetary (chi tiêu)</th>
                        <th className="py-2.5 px-4 text-right">Silhouette</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
                      {displayedRfmMembers.map((m) => (
                        <tr key={m.userId} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{m.fullName || m.username}</div>
                            <div className="text-[11px] text-slate-500">@{m.username} (#{m.userId})</div>
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                              {m.clusterLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">{m.recencyDays}</td>
                          <td className="py-2.5 px-4 text-right font-medium">{m.frequency}</td>
                          <td className="py-2.5 px-4 text-right font-semibold text-slate-900">
                            {formatVND(m.monetaryVnd)}
                          </td>
                          <td className="py-2.5 px-4 text-right">{m.silhouetteSample.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* ==================== MODEL REGISTRY & ROLLBACK HISTORY ==================== */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Lịch sử Phiên chạy &amp; Quản trị Phiên bản (Model Registry)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cho phép xem lại kết quả từng phiên và Rollback Zero-Downtime về phiên bản SUCCESS trước đó.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterRunModelType}
              onChange={(e) => setFilterRunModelType(e.target.value as MiningModelType | '')}
              className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer"
            >
              <option value="">Tất cả loại mô hình</option>
              {MODEL_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {MODEL_TYPE_LABELS[opt.value]}
                </option>
              ))}
            </select>

            <select
              value={filterRunOrigin}
              onChange={(e) => setFilterRunOrigin(e.target.value as MiningDataOrigin | '')}
              className="h-8 px-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer"
            >
              <option value="">Tất cả nguồn</option>
              <option value="REAL">REAL</option>
              <option value="DEMO_BENCHMARK">DEMO_BENCHMARK</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">Run ID</th>
                <th className="py-2.5 px-4">Mô hình / Thuật toán</th>
                <th className="py-2.5 px-4">Nguồn</th>
                <th className="py-2.5 px-4">Trạng thái</th>
                <th className="py-2.5 px-4 text-right">Bản ghi</th>
                <th className="py-2.5 px-4">Metrics</th>
                <th className="py-2.5 px-4 min-w-[200px]">Ghi chú</th>
                <th className="py-2.5 px-4">Thời gian</th>
                <th className="py-2.5 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800 tabular-nums">
              {loadingRuns ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Đang tải lịch sử phiên chạy...
                  </td>
                </tr>
              ) : runs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Chưa có phiên chạy khai phá dữ liệu nào được ghi nhận
                  </td>
                </tr>
              ) : (
                runs.map((run) => {
                  const statusMeta = getRunStatusMeta(run.status);
                  return (
                    <tr key={run.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        #{run.id}
                        {run.active && (
                          <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {MODEL_TYPE_LABELS[run.modelType]}
                        </div>
                        <div className="text-[11px] text-slate-500">{run.algorithmName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                            run.dataOrigin === 'REAL'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {run.dataOrigin}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-medium">
                        {formatNumber(run.recordCount)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        {formatMetricsSummary(run.metrics)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 max-w-[260px]">
                        <span className="line-clamp-2" title={run.note || ''}>
                          {run.note || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDateTime(run.finishedAt || run.startedAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {run.status === 'SUCCESS' && run.recordCount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleInspectRun(run)}
                              className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                            >
                              Xem
                            </button>
                          )}
                          {canRunMining && run.status === 'SUCCESS' && !run.active && (
                            <button
                              type="button"
                              disabled={activatingRunId === run.id}
                              onClick={() => void handleActivateRun(run)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Kích hoạt</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AdminConfirmModal {...confirmModalProps} />
    </div>
  );
}
