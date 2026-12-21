import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Cpu,
  Layers,
  Laptop,
  Search,
  Plus,
  Trash2,
  Check,
  X,
  ExternalLink,
  RefreshCw,
  HardDrive,
  ShieldCheck,
  Code,
  Sliders,
  DollarSign,
  Package,
  Sparkles,
  Edit2,
  ListFilter,
  Loader2
} from 'lucide-react';
import type { ProductType } from '../../types/adminProduct';
import type { CategoryResponse } from '../../types/adminCategory';
import {
  PC_STANDARD_PARTS,
  LAPTOP_STANDARD_FIELDS,
  COMPONENT_SPEC_TEMPLATES,
  detectComponentTemplate,
  detectProductTypeFromCategory,
  getSpecTemplateForCategory,
  mergeSpecsWithTemplate,
  type SpecItemData,
  type ComponentTemplate
} from '../../config/specTemplates';
import { adminProductService } from '../../services/adminProductService';
import {
  AdminModalHeader,
  AdminInput,
  AdminButton,
  FormField,
  getFieldBorderClass,
} from './common/modal';

export interface DynamicSpecFormProps {
  label?: React.ReactNode;
  required?: boolean;
  error?: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  productType?: ProductType | string;
  categoryName?: string;
  readOnly?: boolean;
  availableProducts?: any[];
  categories?: CategoryResponse[];
  onSelectComponentProduct?: (slotKey: string, product: any) => void;
}

const SLOT_CATEGORY_EXCLUSIONS: Record<string, string[]> = {
  cpu: ['tản nhiệt', 'tan nhiet', 'cooler', 'fan', 'quạt', 'quat', 'keo'],
  case: ['fan', 'quạt', 'quat', 'casefan'],
  cooler: ['quạt case', 'quat case', 'case fan', 'fan case', 'casefan', 'quạt tản nhiệt', 'quat tan nhiet'],
  vga: ['pc ', 'máy tính', 'may tinh', 'máy bộ', 'may bo', 'laptop'],
};

const matchesKeyword = (text: string, keyword: string): boolean => {
  const kw = keyword.toLowerCase().trim();
  if (!kw) return false;
  if (/^[a-z0-9]+$/.test(kw) && kw.length <= 5) {
    const regex = new RegExp(`(^|[^a-z0-9])${kw}([^a-z0-9]|$)`, 'i');
    return regex.test(text);
  }
  return text.includes(kw);
};

const getMatchingCategoriesForSlot = (
  slotKey: string | null,
  categories: CategoryResponse[]
): { categoryIds: Set<number>; categoryNames: string[] } => {
  const empty = { categoryIds: new Set<number>(), categoryNames: [] as string[] };
  if (!slotKey || !categories || categories.length === 0) return empty;

  const partDef = PC_STANDARD_PARTS.find((p) => p.key.toUpperCase() === slotKey.toUpperCase());
  if (!partDef) return empty;

  const exclusions = SLOT_CATEGORY_EXCLUSIONS[partDef.id] || [];
  const matchedIds = new Set<number>();
  const rootMatchedNames: string[] = [];

  for (const cat of categories) {
    const combined = `${cat.name || ''} ${(cat.slug || '').replace(/-/g, ' ')}`.toLowerCase();
    if (exclusions.some((ex) => combined.includes(ex))) continue;

    const isMatch = partDef.categoryKeywords.some((kw) => matchesKeyword(combined, kw));
    if (isMatch) {
      matchedIds.add(cat.id);
      if (cat.name) rootMatchedNames.push(cat.name);
    }
  }

  // Include all descendant subcategories of matched parent categories
  let added = true;
  while (added) {
    added = false;
    for (const cat of categories) {
      if (cat.parentId && matchedIds.has(cat.parentId) && !matchedIds.has(cat.id)) {
        matchedIds.add(cat.id);
        added = true;
      }
    }
  }

  return { categoryIds: matchedIds, categoryNames: rootMatchedNames };
};

export const DynamicSpecForm: React.FC<DynamicSpecFormProps> = ({
  label,
  required,
  error,
  hint,
  value,
  onChange,
  productType = 'COMPONENT',
  categoryName = '',
  readOnly = false,
  availableProducts = [],
  categories = [],
  onSelectComponentProduct,
}) => {
  // Category Spec Info (Auto detected from categoryName)
  const categorySpecInfo = useMemo(() => getSpecTemplateForCategory(categoryName), [categoryName]);

  // Mode selection: directly determined by category / productType ('PC' | 'LAPTOP' | 'COMPONENT')
  const activeMode: 'PC' | 'LAPTOP' | 'COMPONENT' = useMemo(() => {
    const pt = (productType || '').toUpperCase();
    if (pt === 'PC' || pt === 'LAPTOP') return pt as 'PC' | 'LAPTOP';
    return categorySpecInfo.mode;
  }, [productType, categorySpecInfo.mode]);

  const [isRawMode, setIsRawMode] = useState<boolean>(false);

  // Selected template for COMPONENT mode
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    categorySpecInfo.template?.id || 'vga'
  );

  // Track fields where user opted to enter custom text instead of select dropdown
  const [customModeFields, setCustomModeFields] = useState<Record<string, boolean>>({});

  // Active component template definition
  const currentComponentTemplate = useMemo(() => {
    if (categorySpecInfo.template) return categorySpecInfo.template;
    return COMPONENT_SPEC_TEMPLATES.find((t) => t.id === selectedTemplateId) || null;
  }, [categorySpecInfo.template, selectedTemplateId]);

  // Parse incoming value string (supports JSON array/object, double-encoded JSON,
  // newline / semicolon / pipe / comma-separated "Key: Value" pairs)
  const parseValueToItems = useCallback((valStr: string): SpecItemData[] => {
    if (!valStr || !valStr.trim()) return [];
    let trimmed = valStr.trim();

    const splitPlainTextSpecs = (text: string): SpecItemData[] => {
      let segments = text
        .split(/[\r\n;|]+/)
        .map((l) => l.trim())
        .filter(Boolean);

      // If still a single segment with multiple comma-separated "Key: Value" pairs, split before each next key
      if (segments.length === 1 && (segments[0].match(/[^,:]+:\s*[^,]+/g)?.length || 0) > 1) {
        const commaSplit = segments[0]
          .split(/,\s*(?=[^,:;|\r\n]{1,40}:\s*)/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (commaSplit.length > 1) {
          segments = commaSplit;
        }
      }

      const parsedLines: SpecItemData[] = [];
      for (const segment of segments) {
        const cleanLine = segment.replace(/^[-*•]\s*/, '');
        if (!cleanLine) continue;
        const colonIdx = cleanLine.indexOf(':');
        if (colonIdx > 0) {
          const k = cleanLine.slice(0, colonIdx).trim();
          const v = cleanLine.slice(colonIdx + 1).trim();
          if (k) {
            parsedLines.push({
              key: k,
              name: v,
              warranty: undefined,
            });
            continue;
          }
        }
        parsedLines.push({
          key: 'Thông số',
          name: cleanLine,
          warranty: undefined,
        });
      }
      return parsedLines;
    };

    const flattenJsonObject = (obj: Record<string, unknown>, prefix = ''): SpecItemData[] => {
      const result: SpecItemData[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const fullKey = prefix ? `${prefix} - ${k}` : k;
        if (v === null || v === undefined) continue;
        if (Array.isArray(v)) {
          const joined = v
            .map((el) => (typeof el === 'object' && el !== null ? JSON.stringify(el) : String(el)))
            .join(', ');
          result.push({ key: fullKey, name: joined, warranty: undefined });
        } else if (typeof v === 'object') {
          result.push(...flattenJsonObject(v as Record<string, unknown>, fullKey));
        } else {
          result.push({ key: fullKey, name: String(v), warranty: undefined });
        }
      }
      return result;
    };

    // 1. JSON parse (including double-encoded JSON strings)
    if (trimmed.startsWith('[') || trimmed.startsWith('{') || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
      try {
        let parsed: unknown = JSON.parse(trimmed);
        if (typeof parsed === 'string') {
          const inner = parsed.trim();
          if (inner.startsWith('[') || inner.startsWith('{')) {
            parsed = JSON.parse(inner);
          } else {
            trimmed = inner;
            parsed = null;
          }
        }
        if (Array.isArray(parsed)) {
          const mapped: SpecItemData[] = [];
          for (const item of parsed as any[]) {
            if (typeof item === 'string') {
              mapped.push(...splitPlainTextSpecs(item));
              continue;
            }
            const rawImg = item.productImage || item.imageUrl || item.image || '';
            const cleanImg = typeof rawImg === 'string' ? rawImg.split(';')[0].trim() : undefined;
            const itemKey = String(item.key || item.name || 'Thông số');
            const itemVal = String(item.value ?? item.name ?? item.val ?? '');

            // If a single generic entry holds semicolon/newline/pipe-separated "Key: Value" pairs, expand it
            if (
              parsed.length === 1 &&
              !item.productId &&
              (itemKey.toLowerCase().includes('thông số') || itemKey.toLowerCase() === 'spec') &&
              /[;\r\n|]/.test(itemVal)
            ) {
              const expanded = splitPlainTextSpecs(itemVal);
              if (expanded.length > 1) {
                mapped.push(...expanded);
                continue;
              }
            }

            mapped.push({
              key: itemKey,
              name: itemVal,
              warranty: item.warranty || undefined,
              productId: item.productId ? String(item.productId) : undefined,
              productCode: item.productCode || item.sku || undefined,
              productPrice: item.productPrice || item.price ? Number(item.productPrice || item.price) : undefined,
              productImage: cleanImg || undefined,
            });
          }
          return mapped;
        }
        if (parsed && typeof parsed === 'object') {
          return flattenJsonObject(parsed as Record<string, unknown>);
        }
      } catch {
        // Fall back to plain text parsing below
      }
    }

    // 2. Plain text parsing (newline, semicolon, pipe, or comma-separated Key: Value)
    return splitPlainTextSpecs(trimmed);
  }, []);

  // Parsed Specs Items State (Immediately initialized with value or category template)
  const [items, setItems] = useState<SpecItemData[]>(() => {
    const parsed = parseValueToItems(value);
    if (parsed.length > 0) return parsed;
    if (!readOnly && categorySpecInfo.items.length > 0) return categorySpecInfo.items;
    return [];
  });

  const [rawText, setRawText] = useState<string>(() => {
    if (value && value.trim()) return value;
    if (!readOnly && categorySpecInfo.items.length > 0) {
      return JSON.stringify(categorySpecInfo.items, null, 2);
    }
    return '';
  });

  // Ref to track last emitted value to prevent circular feedback loops
  const lastEmittedValueRef = useRef<string | null>(null);

  // Ref to track previous category to detect category changes
  const prevCategoryRef = useRef<string>(categoryName);

  // Product Selection Modal State (For PC mode)
  const [pickerSlotKey, setPickerSlotKey] = useState<string | null>(null);
  const [pickerSlotLabel, setPickerSlotLabel] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [slotCategoryProducts, setSlotCategoryProducts] = useState<any[]>([]);
  const [isLoadingSlotProducts, setIsLoadingSlotProducts] = useState<boolean>(false);
  const [remoteProducts, setRemoteProducts] = useState<any[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState<boolean>(false);
  const [manualInputName, setManualInputName] = useState<string>('');
  const [manualInputWarranty, setManualInputWarranty] = useState<string>('36 Tháng');

  // Matching categories for the currently opened PC slot
  const matchedSlotCategories = useMemo(
    () => getMatchingCategoriesForSlot(pickerSlotKey, categories),
    [pickerSlotKey, categories]
  );

  // Load products belonging to the matched category(ies) when opening picker
  useEffect(() => {
    if (!pickerSlotKey) {
      setSlotCategoryProducts([]);
      setRemoteProducts([]);
      return;
    }

    const catIds = Array.from(matchedSlotCategories.categoryIds);
    if (catIds.length === 0) {
      setSlotCategoryProducts([]);
      return;
    }

    let cancelled = false;
    setIsLoadingSlotProducts(true);

    Promise.all(
      catIds.map((catId) =>
        adminProductService
          .getAllProducts({ categoryId: catId, size: 100 })
          .then((res) => res?.content || [])
          .catch(() => [])
      )
    )
      .then((results) => {
        if (cancelled) return;
        const merged: any[] = [];
        const seen = new Set<string>();
        for (const list of results) {
          for (const p of list) {
            const key = String(p.id);
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(p);
            }
          }
        }
        setSlotCategoryProducts(merged);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSlotProducts(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pickerSlotKey, matchedSlotCategories]);

  // Keep selectedTemplateId in sync when category changes
  useEffect(() => {
    if (categorySpecInfo.template) {
      setSelectedTemplateId(categorySpecInfo.template.id);
    }
  }, [categorySpecInfo.template]);

  // On initial mount, emit template if parent value was empty
  useEffect(() => {
    if ((!value || !value.trim() || value.trim() === '[]') && !readOnly && categorySpecInfo.items.length > 0) {
      const initialJson = JSON.stringify(categorySpecInfo.items, null, 2);
      lastEmittedValueRef.current = initialJson;
      onChange(initialJson);
    }
  }, []);

  // Auto update specs when categoryName changes
  useEffect(() => {
    if (prevCategoryRef.current !== categoryName) {
      prevCategoryRef.current = categoryName;
      if (!readOnly && categorySpecInfo.items.length > 0) {
        const newSpecStr = mergeSpecsWithTemplate(value, categorySpecInfo.items);
        const parsed = parseValueToItems(newSpecStr);
        setItems(parsed);
        setRawText(newSpecStr);
        lastEmittedValueRef.current = newSpecStr;
        onChange(newSpecStr);
        if (categorySpecInfo.template) {
          setSelectedTemplateId(categorySpecInfo.template.id);
        }
      }
    }
  }, [categoryName, categorySpecInfo, readOnly, value, parseValueToItems, onChange]);

  // Sync internal items when `value` prop changes from outside
  useEffect(() => {
    if (lastEmittedValueRef.current !== null && value === lastEmittedValueRef.current) {
      return;
    }
    lastEmittedValueRef.current = value || '';
    const parsed = parseValueToItems(value);

    // If external value is empty and not read-only, auto-populate from category template
    if (parsed.length === 0 && !readOnly && categorySpecInfo.items.length > 0) {
      setItems(categorySpecInfo.items);
      const initialJson = JSON.stringify(categorySpecInfo.items, null, 2);
      setRawText(initialJson);
      lastEmittedValueRef.current = initialJson;
      onChange(initialJson);
    } else {
      setItems(parsed);
      setRawText(value || '');
    }
  }, [value, parseValueToItems, readOnly, categorySpecInfo, onChange]);

  // Emit change to parent
  const emitChanges = useCallback(
    (newItems: SpecItemData[]) => {
      setItems(newItems);
      // Keep items that have key or name or productId
      const validItems = newItems.filter(
        (i) => (i.key && i.key.trim() !== '') || (i.name && i.name.trim() !== '') || i.productId
      );
      const jsonString = validItems.length > 0 ? JSON.stringify(validItems, null, 2) : '';
      lastEmittedValueRef.current = jsonString;
      setRawText(jsonString);
      onChange(jsonString);
    },
    [onChange]
  );

  // Apply a template (for Component mode or reset)
  const applyTemplate = (template: ComponentTemplate) => {
    setSelectedTemplateId(template.id);
    const existingMap = new Map(items.map((i) => [i.key.toLowerCase().trim(), i]));
    const newItems: SpecItemData[] = template.fields.map((f) => {
      const existing = existingMap.get(f.key.toLowerCase().trim());
      return {
        key: f.key,
        name: existing?.name || f.defaultValue || '',
        warranty: existing?.warranty || f.defaultWarranty || '36 Tháng',
      };
    });
    emitChanges(newItems);
  };

  // Apply Laptop Standard fields
  const applyLaptopTemplate = () => {
    const existingMap = new Map(items.map((i) => [i.key.toLowerCase().trim(), i]));
    const newItems: SpecItemData[] = LAPTOP_STANDARD_FIELDS.map((f) => {
      const existing = existingMap.get(f.key.toLowerCase().trim());
      return {
        key: f.key,
        name: existing?.name || f.defaultValue || '',
        warranty: existing?.warranty || '24 Tháng',
      };
    });
    emitChanges(newItems);
  };

  // Search products for PC component picker (scoped to matched slot categories)
  const handleSearchRemoteProducts = async (keyword: string) => {
    setSearchKeyword(keyword);
    if (!keyword.trim()) {
      setRemoteProducts([]);
      return;
    }
    try {
      setIsSearchingRemote(true);
      const catIds = Array.from(matchedSlotCategories.categoryIds);
      if (catIds.length > 0) {
        const results = await Promise.all(
          catIds.map((catId) =>
            adminProductService
              .getAllProducts({ keyword: keyword.trim(), categoryId: catId, size: 30 })
              .then((res) => res?.content || [])
              .catch(() => [])
          )
        );
        const merged: any[] = [];
        const seen = new Set<string>();
        for (const list of results) {
          for (const p of list) {
            const key = String(p.id);
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(p);
            }
          }
        }
        setRemoteProducts(merged);
      } else {
        const res = await adminProductService.getAllProducts({ keyword: keyword.trim(), size: 30 });
        if (res && res.content) {
          setRemoteProducts(res.content);
        }
      }
    } catch (err) {
      console.warn('Failed to search products:', err);
    } finally {
      setIsSearchingRemote(false);
    }
  };

  // Helper: Retrieve product image for a spec item (from item itself or availableProducts)
  const getProductImageForItem = useCallback(
    (item: SpecItemData): string | undefined => {
      if (item.productImage) {
        const clean = item.productImage.split(';')[0].trim();
        if (clean) return clean;
      }
      if (item.productId && availableProducts && availableProducts.length > 0) {
        const matched = availableProducts.find(
          (p: any) => String(p.id ?? p.numericId) === String(item.productId)
        );
        if (matched) {
          const raw = matched.image || matched.imageUrl || '';
          const clean = raw.split(';')[0].trim();
          if (clean) return clean;
        }
      }
      return undefined;
    },
    [availableProducts]
  );

  // Filtered available products for picker (only products in the slot's category)
  const filteredAvailableProducts = useMemo(() => {
    if (!pickerSlotKey) return [];
    const kw = searchKeyword.trim().toLowerCase();
    const partDef = PC_STANDARD_PARTS.find((p) => p.key.toUpperCase() === pickerSlotKey.toUpperCase());

    const normalizeProduct = (p: any) => {
      const rawImg = p.image || p.imageUrl || '';
      const cleanImg = rawImg.split(';')[0].trim();
      const catIds: number[] = Array.isArray(p.categoryIds)
        ? p.categoryIds.map(Number).filter((id: number) => !Number.isNaN(id) && id > 0)
        : [];
      const primaryCatId =
        p.primaryCategoryId !== undefined && p.primaryCategoryId !== null
          ? Number(p.primaryCategoryId)
          : null;
      if (primaryCatId && !catIds.includes(primaryCatId)) {
        catIds.push(primaryCatId);
      }

      return {
        id: String(p.numericId || p.id),
        name: p.name || '',
        sku: p.sku || p.code || '',
        price: p.price || 0,
        image: cleanImg,
        category: p.category || '',
        categoryIds: catIds,
        primaryCategoryId: primaryCatId,
        productType: (p.productType || '').toUpperCase(),
      };
    };

    const combined: ReturnType<typeof normalizeProduct>[] = [];
    const seenIds = new Set<string>();
    const addUnique = (list: any[]) => {
      for (const raw of list) {
        const norm = normalizeProduct(raw);
        if (!seenIds.has(norm.id)) {
          seenIds.add(norm.id);
          combined.push(norm);
        }
      }
    };

    addUnique(remoteProducts);
    addUnique(slotCategoryProducts);
    addUnique(availableProducts || []);

    // Exclude PC builds from component picker
    let scoped = combined.filter((p) => p.productType !== 'PC');

    if (partDef) {
      if (matchedSlotCategories.categoryIds.size > 0) {
        // Strictly include only products belonging to the matched category (or its subcategories)
        scoped = scoped.filter((p) =>
          p.categoryIds.some((cid) => matchedSlotCategories.categoryIds.has(cid))
        );
      } else {
        // Fallback when categories list has no matching category: strictly match keywords
        const exclusions = SLOT_CATEGORY_EXCLUSIONS[partDef.id] || [];
        scoped = scoped.filter((p) => {
          const text = `${p.name} ${p.category}`.toLowerCase();
          if (exclusions.some((ex) => text.includes(ex))) return false;
          return partDef.categoryKeywords.some((k) => matchesKeyword(text, k));
        });
      }
    }

    if (!kw) return scoped;

    return scoped.filter(
      (p) =>
        p.name.toLowerCase().includes(kw) ||
        p.sku.toLowerCase().includes(kw) ||
        p.id.includes(kw)
    );
  }, [pickerSlotKey, searchKeyword, availableProducts, slotCategoryProducts, remoteProducts, matchedSlotCategories]);

  // Select product for PC slot
  const handleSelectProductForSlot = (slotKey: string, product: any, defaultWarranty = '36 Tháng') => {
    const existingIdx = items.findIndex((i) => i.key.toUpperCase() === slotKey.toUpperCase());
    const rawImg = product.image || product.imageUrl || '';
    const cleanImg = rawImg.split(';')[0].trim() || undefined;

    const newItem: SpecItemData = {
      key: slotKey,
      name: product.name,
      productId: String(product.id),
      productCode: product.sku || product.code,
      productPrice: product.price,
      productImage: cleanImg,
      warranty: defaultWarranty,
    };

    let updated: SpecItemData[];
    if (existingIdx >= 0) {
      updated = [...items];
      updated[existingIdx] = {
        ...updated[existingIdx],
        ...newItem,
        warranty: updated[existingIdx].warranty || defaultWarranty,
      };
    } else {
      updated = [...items, newItem];
    }

    emitChanges(updated);
    if (onSelectComponentProduct) {
      onSelectComponentProduct(slotKey, { ...product, image: cleanImg });
    }
    setPickerSlotKey(null);
    setSearchKeyword('');
    setRemoteProducts([]);
  };

  // Set manual component for slot
  const handleSaveManualSlot = (slotKey: string) => {
    if (!manualInputName.trim()) return;
    const existingIdx = items.findIndex((i) => i.key.toUpperCase() === slotKey.toUpperCase());
    const newItem: SpecItemData = {
      key: slotKey,
      name: manualInputName.trim(),
      warranty: manualInputWarranty || '36 Tháng',
      productId: undefined,
    };

    let updated: SpecItemData[];
    if (existingIdx >= 0) {
      updated = [...items];
      updated[existingIdx] = newItem;
    } else {
      updated = [...items, newItem];
    }

    emitChanges(updated);
    setPickerSlotKey(null);
    setManualInputName('');
  };

  // Remove component from PC slot
  const handleRemoveSlot = (slotKey: string) => {
    const updated = items.filter((i) => i.key.toUpperCase() !== slotKey.toUpperCase());
    emitChanges(updated);
  };

  // Update warranty for PC slot
  const handleUpdateSlotWarranty = (slotKey: string, warranty: string) => {
    const updated = items.map((i) => {
      if (i.key.toUpperCase() === slotKey.toUpperCase()) {
        return { ...i, warranty };
      }
      return i;
    });
    emitChanges(updated);
  };

  // Update key/name in generic/laptop table
  const handleUpdateItem = (index: number, field: 'key' | 'name' | 'warranty', val: string) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: val };
    emitChanges(updated);
  };

  const handleAddItem = (key = '', name = '', warranty = '') => {
    emitChanges([...items, { key, name, warranty }]);
  };

  const handleRemoveItem = (index: number) => {
    const updated = items.filter((_, idx) => idx !== index);
    emitChanges(updated);
  };

  // Apply raw JSON changes
  const handleApplyRawJson = (text: string) => {
    setRawText(text);
    const parsed = parseValueToItems(text);
    setItems(parsed);
    onChange(text);
  };

  // =========================================================================
  // READ-ONLY VIEWER MODE (For Detail Modal)
  // =========================================================================
  if (readOnly) {
    if (items.length === 0) {
      return (
        <div className="p-6 text-center rounded-md bg-slate-50 border border-dashed border-slate-200">
          <Layers className="w-7 h-7 text-slate-400 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-700">Chưa cập nhật bảng thông số kỹ thuật chi tiết</p>
          <p className="text-xs text-slate-500 mt-1">Sản phẩm này chưa có thông tin phần cứng hoặc linh kiện cấu thành.</p>
        </div>
      );
    }

    if (activeMode === 'PC') {
      const totalComponentPrice = items.reduce(
        (sum, it) => sum + (it.productPrice && it.productPrice > 0 ? Number(it.productPrice) : 0),
        0
      );

      return (
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 tabular-nums">
              <Cpu className="w-3.5 h-3.5 text-slate-500" />
              Linh kiện cấu hình ({items.length})
            </span>
            <span className="text-xs text-slate-500">Bảo hành linh kiện chính hãng</span>
          </div>
          <div className="divide-y divide-slate-200/80">
            {items.map((item, idx) => {
              const itemImg = getProductImageForItem(item);
              return (
                <div key={idx} className="px-4 py-2.5 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="w-20 sm:w-24 text-[11px] font-semibold text-slate-500 uppercase tracking-wider shrink-0 truncate">
                      {item.key}
                    </span>
                    <div className="w-9 h-9 aspect-square rounded-md bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                      {itemImg ? (
                        <img
                          src={itemImg}
                          alt={item.name}
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <Cpu className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900 truncate" title={item.name}>
                        {item.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                        {item.productId && (
                          <span className="font-mono tabular-nums">#{item.productId}</span>
                        )}
                        <span>{item.warranty || 'Chính hãng'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {item.productPrice && item.productPrice > 0 ? (
                      <span className="text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {Number(item.productPrice).toLocaleString('vi-VN')} ₫
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {totalComponentPrice > 0 && (
            <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 tabular-nums">
                Tổng giá trị linh kiện ({items.length} món)
              </span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {totalComponentPrice.toLocaleString('vi-VN')} ₫
              </span>
            </div>
          )}
        </div>
      );
    }

    const displayItems = items.filter((item) => Boolean(item.name?.trim()) || Boolean(item.productId));

    if (displayItems.length === 0) {
      return (
        <div className="p-6 text-center rounded-md bg-slate-50 border border-dashed border-slate-200">
          <Layers className="w-7 h-7 text-slate-400 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-700">Chưa cập nhật bảng thông số kỹ thuật chi tiết</p>
          <p className="text-xs text-slate-500 mt-1">Sản phẩm này chưa có thông tin phần cứng hoặc linh kiện cấu thành.</p>
        </div>
      );
    }

    return (
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            {activeMode === 'LAPTOP' ? <Laptop className="w-3.5 h-3.5 text-slate-500" /> : <Layers className="w-3.5 h-3.5 text-slate-500" />}
            {activeMode === 'LAPTOP' ? 'Thông số kỹ thuật Laptop' : 'Thông số kỹ thuật'}
          </span>
          <span className="text-xs text-slate-500 font-medium tabular-nums">{displayItems.length} mục</span>
        </div>
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/60 text-slate-500 text-[11px] font-semibold uppercase tracking-wider text-left border-b border-slate-200">
              <th className="px-4 py-2.5 w-[35%] sm:w-[30%]">Thông số</th>
              <th className="px-4 py-2.5">Giá trị chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {displayItems.map((item, idx) => (
              <tr key={idx} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5 font-medium text-slate-800 align-top break-words">
                  {item.key}
                </td>
                <td className="px-4 py-2.5 text-slate-700 leading-relaxed whitespace-pre-wrap break-words align-top">
                  {item.name}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // =========================================================================
  // EDIT / FORM MODE
  // =========================================================================
  const hasError = Boolean(error);
  const editorBody = (
    <div
      aria-invalid={hasError}
      className={`space-y-3.5 ${hasError ? `p-3 rounded-md border ${getFieldBorderClass(true)}` : ''}`}
    >
      {/* Slim Top Template Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-slate-50 border border-slate-200">
        <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
          <span className="text-slate-500 shrink-0">
            {activeMode === 'PC' ? (
              <Cpu className="w-3.5 h-3.5" />
            ) : activeMode === 'LAPTOP' ? (
              <Laptop className="w-3.5 h-3.5" />
            ) : (
              <Layers className="w-3.5 h-3.5" />
            )}
          </span>
          <span className="text-slate-500 font-medium shrink-0">Mẫu thông số:</span>
          <span className="font-semibold text-slate-900 truncate">
            {categoryName || 'Mặc định'}
          </span>
          {activeMode === 'COMPONENT' && categorySpecInfo.template && (
            <span className="text-slate-500 text-[11px] hidden sm:inline">
              ({categorySpecInfo.template.name})
            </span>
          )}
          {activeMode === 'LAPTOP' && (
            <span className="text-slate-500 text-[11px] hidden sm:inline">(Mẫu chuẩn Laptop)</span>
          )}
          {activeMode === 'PC' && (
            <span className="text-slate-500 text-[11px] tabular-nums hidden sm:inline">(9 khe linh kiện PC)</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (activeMode === 'LAPTOP') {
                applyLaptopTemplate();
              } else if (activeMode === 'PC') {
                const pcItems = PC_STANDARD_PARTS.map((p) => ({
                  key: p.key,
                  name: '',
                  warranty: p.defaultWarranty,
                }));
                emitChanges(pcItems);
              } else if (categorySpecInfo.template) {
                applyTemplate(categorySpecInfo.template);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            title="Khôi phục lại các trường thông số chuẩn của danh mục này"
          >
            <RefreshCw className="w-3 h-3 text-slate-500" />
            Tải lại mẫu chuẩn
          </button>

          {/* Raw JSON toggle */}
          <button
            type="button"
            onClick={() => setIsRawMode(!isRawMode)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 ${isRawMode
              ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            title="Chuyển đổi xem dạng JSON thô"
          >
            <Code className="w-3 h-3" />
            {isRawMode ? 'Form nhập liệu' : 'JSON thô'}
          </button>
        </div>
      </div>

      {/* RAW JSON MODE */}
      {isRawMode ? (
        <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Code className="w-3.5 h-3.5 text-slate-500" />
              Chỉnh sửa định dạng JSON hoặc văn bản thuần
            </label>
            <span className="text-[11px] text-slate-500">Tự động đồng bộ khi chuyển chế độ</span>
          </div>
          <textarea
            rows={12}
            value={rawText}
            onChange={(e) => handleApplyRawJson(e.target.value)}
            placeholder='[\n  { "key": "CPU", "name": "Intel Core i5-13400F", "productId": "12", "warranty": "36 Tháng" }\n]'
            className="w-full px-3 py-2 rounded-md border border-slate-300 font-mono text-xs text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 leading-relaxed"
          />
        </div>
      ) : activeMode === 'PC' ? (
        /* ========================================================================= */
        /* PC MODE: DANH SÁCH KHE LINH KIỆN PHẲNG PHÂN TÁCH BẰNG DIVIDE-Y           */
        /* ========================================================================= */
        (() => {
          const selectedCount = PC_STANDARD_PARTS.filter((part) => {
            const it = items.find((i) => i.key.toUpperCase() === part.key.toUpperCase());
            return Boolean(it && it.name);
          }).length;
          const estimatedTotal = items.reduce(
            (sum, it) => sum + (it.productPrice && it.productPrice > 0 ? Number(it.productPrice) : 0),
            0
          );

          return (
            <div className="border border-slate-200 rounded-md bg-white overflow-hidden">
              <div className="divide-y divide-slate-200/80">
                {PC_STANDARD_PARTS.map((part) => {
                  const selectedItem = items.find((i) => i.key.toUpperCase() === part.key.toUpperCase());
                  const isSelected = Boolean(selectedItem && selectedItem.name);
                  const itemImg = selectedItem ? getProductImageForItem(selectedItem) : undefined;

                  return (
                    <div
                      key={part.id}
                      className="px-3.5 py-2.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      {/* Left: Slot Info & Thumbnail (36x36px rounded-md) */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 aspect-square rounded-md bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                          {isSelected && itemImg ? (
                            <img
                              src={itemImg}
                              alt={selectedItem?.name || part.label}
                              className="w-full h-full object-contain"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <span className="text-[10px] font-semibold uppercase text-slate-500">
                              {part.key.slice(0, 3)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900 uppercase">{part.label}</span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Đã chọn
                              </span>
                            )}
                          </div>
                          {isSelected ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-xs font-medium text-slate-800 truncate max-w-[260px] sm:max-w-[380px]">
                                {selectedItem?.name}
                              </span>
                              {selectedItem?.productId && (
                                <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                                  #{selectedItem.productId}
                                </span>
                              )}
                              {selectedItem?.productPrice && selectedItem.productPrice > 0 && (
                                <span className="text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                                  {Number(selectedItem.productPrice).toLocaleString('vi-VN')} ₫
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 mt-0.5">Chưa chọn linh kiện</p>
                          )}
                        </div>
                      </div>

                      {/* Right: Warranty & Actions */}
                      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                        {isSelected ? (
                          <>
                            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-1 rounded-md">
                              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <input
                                type="text"
                                value={selectedItem?.warranty || part.defaultWarranty}
                                onChange={(e) => handleUpdateSlotWarranty(part.key, e.target.value)}
                                placeholder="36 Tháng"
                                title="Thời hạn bảo hành"
                                className="w-16 text-xs text-slate-700 bg-transparent font-medium tabular-nums focus:outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setPickerSlotKey(part.key);
                                setPickerSlotLabel(part.label);
                                setSearchKeyword('');
                                setManualInputName(selectedItem?.name || '');
                                setManualInputWarranty(selectedItem?.warranty || part.defaultWarranty);
                              }}
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                            >
                              Đổi
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(part.key)}
                              className="p-1.5 rounded-md border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600/40"
                              title="Xóa linh kiện này khỏi cấu hình"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPickerSlotKey(part.key);
                              setPickerSlotLabel(part.label);
                              setSearchKeyword('');
                              setManualInputName('');
                              setManualInputWarranty(part.defaultWarranty);
                            }}
                            className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-medium transition-colors inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                          >
                            <Plus className="w-3.5 h-3.5 text-slate-500" />
                            Chọn
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer Summary: Selected Count, Estimated Price & Add Custom Slot */}
              <div className="px-3.5 py-2.5 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-slate-600 font-medium">
                    Đã chọn <strong className="text-slate-900">{selectedCount}/{PC_STANDARD_PARTS.length}</strong> khe chuẩn
                  </span>
                  {estimatedTotal > 0 && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        Tạm tính linh kiện: <strong className="text-slate-900">{estimatedTotal.toLocaleString('vi-VN')} ₫</strong>
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const customKey = prompt('Nhập tên mã linh kiện bổ sung (Ví dụ: Fan Case 2, Màn hình kèm):', 'Linh kiện kèm theo');
                    if (customKey && customKey.trim()) {
                      setPickerSlotKey(customKey.trim());
                      setPickerSlotLabel(customKey.trim());
                      setSearchKeyword('');
                      setManualInputName('');
                      setManualInputWarranty('12 Tháng');
                    }
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 py-1 px-2 rounded-md hover:bg-blue-50 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm linh kiện khác
                </button>
              </div>
            </div>
          );
        })()
      ) : activeMode === 'LAPTOP' ? (
        /* ========================================================================= */
        /* LAPTOP MODE: NHẬP TRỰC TIẾP THÔNG SỐ CẤU HÌNH                            */
        /* (Không chọn từ danh sách sản phẩm)                                        */
        /* ========================================================================= */
        <div className="space-y-3">
          <div className="grid grid-cols-12 gap-2 px-0.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            <div className="col-span-12 sm:col-span-4">Thông số</div>
            <div className="col-span-10 sm:col-span-7">Giá trị chi tiết</div>
            <div className="col-span-2 sm:col-span-1 text-center" />
          </div>

          <div className="space-y-2">
            {items.map((item, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center"
              >
                <div className="col-span-12 sm:col-span-4">
                  <input
                    type="text"
                    value={item.key}
                    onChange={(e) => handleUpdateItem(idx, 'key', e.target.value)}
                    placeholder="Tên thông số"
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs font-medium text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                </div>
                <div className="col-span-10 sm:col-span-7">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => handleUpdateItem(idx, 'name', e.target.value)}
                    placeholder="Nhập giá trị chi tiết cấu hình..."
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Xóa thông số này"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleAddItem('', '', '24 Tháng')}
              className="inline-flex items-center gap-1.5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            >
              <Plus className="w-3.5 h-3.5 text-slate-500" />
              Thêm thông số kỹ thuật mới
            </button>
          </div>
        </div>
      ) : (
        /* ========================================================================= */
        /* COMPONENT MODE: CÁC MẪU LINH KIỆN KHÁC (VGA, RAM, SSD, CPU, MAIN, ...)   */
        /* (Người dùng có thể chọn mẫu và tùy chỉnh sau)                             */
        /* ========================================================================= */
        <div className="space-y-3">
          {items.length > 0 && (
            <div className="grid grid-cols-12 gap-2 px-0.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <div className="col-span-12 sm:col-span-4">Thông số kỹ thuật</div>
              <div className="col-span-10 sm:col-span-7">Giá trị</div>
              <div className="col-span-2 sm:col-span-1 text-center" />
            </div>
          )}

          {/* Fields list */}
          <div className="space-y-2">
            {items.map((item, idx) => {
              const fieldDef = currentComponentTemplate?.fields.find(
                (f) => f.key.toLowerCase().trim() === item.key.toLowerCase().trim()
              );
              const hasOptions = !!(fieldDef?.options && fieldDef.options.length > 0);
              const isCustom = !!customModeFields[item.key];

              return (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <div className="col-span-12 sm:col-span-4">
                    <input
                      type="text"
                      value={item.key}
                      onChange={(e) => handleUpdateItem(idx, 'key', e.target.value)}
                      placeholder="Tên thông số kỹ thuật"
                      className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs font-medium text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                    />
                  </div>
                  <div className="col-span-10 sm:col-span-7">
                    {hasOptions && !isCustom ? (
                      <div className="flex items-center gap-1.5 w-full">
                        <select
                          value={item.name ?? ''}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              setCustomModeFields((prev) => ({ ...prev, [item.key]: true }));
                            } else {
                              handleUpdateItem(idx, 'name', e.target.value);
                            }
                          }}
                          className={`flex-1 px-3 py-1.5 rounded-md border border-slate-300 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 cursor-pointer transition-colors ${
                            item.name ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          <option value="" className="text-slate-400">
                            {fieldDef?.placeholder || `Chọn ${fieldDef?.label || item.key}...`}
                          </option>
                          {fieldDef?.options?.map((opt) => (
                            <option key={opt} value={opt} className="text-slate-900">
                              {opt}
                            </option>
                          ))}
                          {item.name && !fieldDef?.options?.includes(item.name) && (
                            <option value={item.name} className="text-slate-900">{item.name}</option>
                          )}
                          <option value="__custom__" className="text-slate-900">Nhập giá trị khác (Tự do)...</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setCustomModeFields((prev) => ({ ...prev, [item.key]: true }))}
                          className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 transition-colors shrink-0 cursor-pointer"
                          title="Nhập giá trị tùy chỉnh tự do"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : hasOptions && isCustom ? (
                      <div className="flex items-center gap-1.5 w-full">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => handleUpdateItem(idx, 'name', e.target.value)}
                          placeholder={fieldDef?.placeholder || 'Nhập giá trị tùy chỉnh...'}
                          className="flex-1 px-3 py-1.5 rounded-md border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 bg-white transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setCustomModeFields((prev) => ({ ...prev, [item.key]: false }))}
                          className="px-2 py-1.5 rounded-md text-slate-700 hover:bg-slate-50 border border-slate-300 text-xs font-medium inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                          title="Chuyển về chọn từ danh sách"
                        >
                          <ListFilter className="w-3.5 h-3.5 text-slate-500" />
                          <span className="hidden sm:inline">Chọn</span>
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleUpdateItem(idx, 'name', e.target.value)}
                        placeholder={fieldDef?.placeholder || 'Giá trị thông số...'}
                        className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                      />
                    )}
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Xóa trường này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleAddItem('', '', '36 Tháng')}
              className="inline-flex items-center gap-1.5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            >
              <Plus className="w-3.5 h-3.5 text-slate-500" />
              Thêm thông số kỹ thuật mới
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL CHỌN LINH KIỆN TỪ DANH SÁCH CHO PC                                  */}
      {/* ========================================================================= */}
      {pickerSlotKey && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-md shadow-sm w-[92vw] max-w-4xl h-[85vh] flex flex-col overflow-hidden border border-slate-200 font-sans">
            {/* Header */}
            <AdminModalHeader
              title={
                <span>
                  Chọn linh kiện cho: <span className="text-blue-600 uppercase">{pickerSlotLabel}</span>
                </span>
              }
              subtitle={
                matchedSlotCategories.categoryNames.length > 0
                  ? `Chỉ hiển thị sản phẩm thuộc danh mục: ${matchedSlotCategories.categoryNames.join(', ')}`
                  : 'Tìm kiếm và chọn từ danh mục sản phẩm của hệ thống'
              }
              icon={Cpu}
              onClose={() => setPickerSlotKey(null)}
            />

            {/* Search Bar */}
            <div className="p-3.5 border-b border-slate-200 bg-slate-50/60">
              <AdminInput
                type="text"
                value={searchKeyword}
                onChange={(e) => handleSearchRemoteProducts(e.target.value)}
                placeholder={`Tìm kiếm tên hoặc mã SKU linh kiện (${pickerSlotKey})...`}
                prefixIcon={Search}
                autoFocus
              />
            </div>

            {/* Product List */}
            <div className="flex-1 overflow-y-auto min-h-0 divide-y divide-slate-200/80">
              {(isLoadingSlotProducts || isSearchingRemote) && filteredAvailableProducts.length === 0 ? (
                <div className="text-center py-10">
                  <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto mb-2" />
                  <p className="text-xs text-slate-500">Đang tải danh sách sản phẩm trong danh mục...</p>
                </div>
              ) : filteredAvailableProducts.length > 0 ? (
                filteredAvailableProducts.map((prod) => (
                  <div
                    key={prod.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 aspect-square rounded-md bg-white border border-slate-200 shrink-0 overflow-hidden flex items-center justify-center p-0.5">
                        {prod.image ? (
                          <img
                            src={prod.image}
                            alt={prod.name}
                            className="w-full h-full object-contain"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Package className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-slate-900 group-hover:text-blue-600 truncate transition-colors">
                            {prod.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 tabular-nums">
                          {prod.sku && (
                            <span className="text-[11px] font-mono text-slate-500">
                              {prod.sku}
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-slate-400">#{prod.id}</span>
                          {prod.price > 0 && (
                            <span className="text-xs font-semibold text-slate-900">
                              {Number(prod.price).toLocaleString('vi-VN')} ₫
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <AdminButton
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => handleSelectProductForSlot(pickerSlotKey, prod)}
                      icon={Check}
                      className="shrink-0"
                    >
                      Chọn
                    </AdminButton>
                  </div>
                ))
              ) : (
                <div className="text-center py-8">
                  <Package className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-600">Không tìm thấy sản phẩm phù hợp</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Bạn có thể tự gõ tên linh kiện ở phần bên dưới nếu chưa có sản phẩm trong hệ thống.
                  </p>
                </div>
              )}
            </div>

            {/* Footer / Manual Input Alternative */}
            <div className="p-3.5 border-t border-slate-200 bg-slate-50 flex flex-col gap-2">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Hoặc tự nhập tên linh kiện (nếu chưa có trong hệ thống):
              </span>
              <div className="flex flex-col sm:flex-row items-center gap-2">
                <AdminInput
                  type="text"
                  value={manualInputName}
                  onChange={(e) => setManualInputName(e.target.value)}
                  placeholder={`Tên linh kiện (${pickerSlotKey})...`}
                  className="flex-1 w-full"
                />
                <AdminInput
                  type="text"
                  value={manualInputWarranty}
                  onChange={(e) => setManualInputWarranty(e.target.value)}
                  placeholder="36 Tháng"
                  className="w-full sm:w-28"
                />
                <AdminButton
                  type="button"
                  onClick={() => handleSaveManualSlot(pickerSlotKey)}
                  disabled={!manualInputName.trim()}
                  variant="primary"
                  className="w-full sm:w-auto shrink-0"
                >
                  Lưu nhập tay
                </AdminButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (label || error || hint) {
    return (
      <FormField label={label} required={required} error={error} hint={hint}>
        {editorBody}
      </FormField>
    );
  }

  return editorBody;
};
