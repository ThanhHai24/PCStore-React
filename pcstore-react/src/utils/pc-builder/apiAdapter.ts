import type { BuilderProduct, ProductSpecs } from '../../types/builder';
import type { ProductResponse } from '../../types/adminProduct';
import type { CategoryTreeResponse } from '../../types/adminCategory';
import {
  getProducts,
  getDefaultImageForProduct,
  parseSpecsTable,
} from '../../services/productService';
import { categoryService } from '../../services/categoryService';

interface FlatCategoryInfo {
  id: number;
  name: string;
  slug: string;
  parentId?: number | null;
  parentName?: string;
  parentSlug?: string;
  slotIndex: number | null;
}

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGINATION_PAGES = 50;

const DEFAULT_WARRANTY_BY_SLOT: Record<number, string> = {
  1: '36 tháng',
  2: '36 tháng',
  3: '36 tháng',
  4: '36 tháng',
  5: '36 tháng',
  6: '24 tháng',
  7: '36 tháng',
  8: '24 tháng',
  9: '12 tháng',
  10: '12 tháng',
};

function normalizeText(value?: string | null): string {
  return (value || '').toLowerCase().trim();
}

function isVgaCategoryText(text: string): boolean {
  return (
    /\bvga\b/.test(text) ||
    /\bgpu\b/.test(text) ||
    text.includes('card màn hình') ||
    text.includes('card-man-hinh') ||
    text.includes('card đồ họa') ||
    text.includes('card-do-hoa') ||
    text.includes('graphics card')
  );
}

function isExcludedCategoryText(text: string): boolean {
  const isVga = isVgaCategoryText(text);
  const excludedKeywords = [
    'laptop',
    'notebook',
    'macbook',
    'màn hình',
    'man-hinh',
    'monitor',
    'bàn phím',
    'ban-phim',
    'keyboard',
    'chuột',
    'chuot',
    'mouse',
    'tai nghe',
    'tai-nghe',
    'headset',
    'headphone',
    'loa ',
    'speaker',
    'webcam',
    'tay cầm',
    'tay-cam',
    'ghế',
    'ghe-gaming',
    'bàn gaming',
    'ban-gaming',
    'lót chuột',
    'mousepad',
    'pc gaming',
    'pc-gaming',
    'pc văn phòng',
    'pc-van-phong',
    'pc đồ họa',
    'pc-do-hoa',
    'pc đồng bộ',
    'máy bộ',
    'nguyên bộ',
    'máy tính để bàn',
  ];
  return excludedKeywords.some((kw) => {
    if (isVga && (kw === 'màn hình' || kw === 'man-hinh')) {
      return false;
    }
    return text.includes(kw);
  });
}

let cachedCategorySlotMapPromise: Promise<Map<number, FlatCategoryInfo>> | null = null;

function isCategoryActive(status?: number | string | null): boolean {
  if (status === undefined || status === null) return true;
  return status !== 0 && String(status).toUpperCase() !== 'INACTIVE';
}

/**
 * Map category name/slug to PC Builder slotIndex (1–10).
 * Returns null if category does not belong to PC Builder component slots.
 */
export function mapCategoryTextToSlotIndex(
  name?: string | null,
  slug?: string | null,
  hasChildren: boolean = false
): number | null {
  const combined = `${normalizeText(name)} ${normalizeText(slug)}`.trim();
  if (!combined) return null;
  if (isExcludedCategoryText(combined)) return null;

  // 10. Fan Tản nhiệt (check before Cooler and Case so "Fan Case" / "Quạt tản nhiệt" maps to 10)
  if (
    combined.includes('fan case') ||
    combined.includes('case fan') ||
    combined.includes('fan-case') ||
    combined.includes('casefan') ||
    combined.includes('quạt tản nhiệt') ||
    combined.includes('quat-tan-nhiet') ||
    combined.includes('quạt case') ||
    combined.includes('quat-case') ||
    combined.includes('fan tản nhiệt') ||
    combined.includes('fan-tan-nhiet') ||
    /\bfan\b/.test(combined)
  ) {
    return 10;
  }

  // 8. Tản Nhiệt CPU (includes both Air Cooler & AIO Water Cooler categories)
  if (
    combined.includes('tản nhiệt') ||
    combined.includes('tan-nhiet') ||
    combined.includes('cooler') ||
    combined.includes('cooling') ||
    /\baio\b/.test(combined)
  ) {
    return 8;
  }

  // 1. CPU - Bộ Vi Xử Lý
  if (
    /\bcpu\b/.test(combined) ||
    combined.includes('vi xử lý') ||
    combined.includes('vi-xu-ly') ||
    combined.includes('bộ xử lý') ||
    combined.includes('bo-xu-ly') ||
    combined.includes('processor')
  ) {
    return 1;
  }

  // 2. Main - Bo Mạch Chủ
  if (
    combined.includes('mainboard') ||
    combined.includes('bo mạch') ||
    combined.includes('bo-mach') ||
    combined.includes('motherboard') ||
    combined.includes('main-board') ||
    /\bmain\b/.test(combined)
  ) {
    return 2;
  }

  // 3. RAM - Bộ Nhớ Trong
  if (
    /\bram\b/.test(combined) ||
    combined.includes('bộ nhớ trong') ||
    combined.includes('bo-nho-trong') ||
    combined.includes('memory')
  ) {
    return 3;
  }

  // 4. VGA - Card Màn Hình
  if (
    /\bvga\b/.test(combined) ||
    /\bgpu\b/.test(combined) ||
    combined.includes('card màn hình') ||
    combined.includes('card-man-hinh') ||
    combined.includes('card đồ họa') ||
    combined.includes('card-do-hoa') ||
    combined.includes('graphics card')
  ) {
    return 4;
  }

  // Container category containing both SSD and HDD (e.g. "Ổ cứng HDD / SSD"):
  // let its child categories map individually to slot 5 (SSD) and slot 6 (HDD).
  const hasSsdKeyword =
    /\bssd\b/.test(combined) ||
    combined.includes('ổ cứng ssd') ||
    combined.includes('o-cung-ssd') ||
    combined.includes('nvme');
  const hasHddKeyword =
    /\bhdd\b/.test(combined) ||
    combined.includes('ổ cứng hdd') ||
    combined.includes('o-cung-hdd') ||
    combined.includes('ổ cứng cơ') ||
    combined.includes('o-cung-co');

  if (hasSsdKeyword && hasHddKeyword && hasChildren) {
    return null;
  }

  // 5. SSD - Ổ Cứng SSD
  if (hasSsdKeyword) {
    return 5;
  }

  // 6. HDD - Ổ Cứng HDD
  if (hasHddKeyword) {
    return 6;
  }

  // 7. PSU - Nguồn Máy Tính
  if (
    /\bpsu\b/.test(combined) ||
    combined.includes('nguồn') ||
    combined.includes('nguon') ||
    combined.includes('power supply')
  ) {
    return 7;
  }

  // 9. Case - Vỏ Máy Tính
  if (
    /\bcase\b/.test(combined) ||
    combined.includes('vỏ máy') ||
    combined.includes('vo-may') ||
    combined.includes('vỏ case') ||
    combined.includes('vo-case') ||
    combined.includes('thùng máy') ||
    combined.includes('thung-may') ||
    combined.includes('chassis')
  ) {
    return 9;
  }

  return null;
}

function flattenCategoryTree(
  nodes: CategoryTreeResponse[],
  parent?: { name: string; slug: string; slotIndex: number | null },
  map: Map<number, FlatCategoryInfo> = new Map()
): Map<number, FlatCategoryInfo> {
  for (const node of nodes) {
    if (!isCategoryActive(node.status)) continue;

    const activeChildren = (node.children || []).filter((child) => isCategoryActive(child.status));
    const directSlot = mapCategoryTextToSlotIndex(node.name, node.slug, activeChildren.length > 0);
    const slotIndex = directSlot ?? parent?.slotIndex ?? null;

    map.set(node.id, {
      id: node.id,
      name: node.name,
      slug: node.slug,
      parentId: node.parentId,
      parentName: parent?.name,
      parentSlug: parent?.slug,
      slotIndex,
    });

    if (activeChildren.length > 0) {
      flattenCategoryTree(
        activeChildren,
        { name: node.name, slug: node.slug, slotIndex },
        map
      );
    }
  }
  return map;
}

export async function loadCategorySlotMap(
  forceRefresh: boolean = false
): Promise<Map<number, FlatCategoryInfo>> {
  if (!forceRefresh && cachedCategorySlotMapPromise) {
    return cachedCategorySlotMapPromise;
  }

  const loader = (async () => {
    try {
      const tree = await categoryService.getCategoryTree();
      if (Array.isArray(tree) && tree.length > 0) {
        return flattenCategoryTree(tree);
      }
    } catch {
      // Fallback to flat category list below
    }

    const page = await categoryService.getCategories();
    const list = (page?.content || []).filter((c) => isCategoryActive(c.status));
    const byId = new Map(list.map((c) => [c.id, c]));
    const parentIdsWithChildren = new Set(
      list.map((c) => c.parentId).filter((pid): pid is number => typeof pid === 'number')
    );
    const result = new Map<number, FlatCategoryInfo>();

    const resolveFlatSlot = (catId: number, visited = new Set<number>()): number | null => {
      if (visited.has(catId)) return null;
      visited.add(catId);
      const cat = byId.get(catId);
      if (!cat) return null;
      const direct = mapCategoryTextToSlotIndex(
        cat.name,
        cat.slug,
        parentIdsWithChildren.has(cat.id)
      );
      if (direct !== null) return direct;
      if (cat.parentId) return resolveFlatSlot(cat.parentId, visited);
      return null;
    };

    for (const cat of list) {
      const parent = cat.parentId ? byId.get(cat.parentId) : undefined;
      result.set(cat.id, {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        parentId: cat.parentId,
        parentName: parent?.name,
        parentSlug: parent?.slug,
        slotIndex: resolveFlatSlot(cat.id),
      });
    }
    return result;
  })();

  cachedCategorySlotMapPromise = loader.catch((err) => {
    cachedCategorySlotMapPromise = null;
    throw err;
  });

  return cachedCategorySlotMapPromise;
}

function resolveProductSlot(
  product: ProductResponse,
  categoryMap: Map<number, FlatCategoryInfo>
): { slotIndex: number | null; categoryName?: string } {
  // Exclude pre-built PCs explicitly (BE ProductType only has PC | OTHER)
  const pType = (product.productType || '').toUpperCase();
  if (pType === 'PC') {
    return { slotIndex: null };
  }

  const candidateCategoryIds: number[] = [];
  if (typeof product.primaryCategoryId === 'number') {
    candidateCategoryIds.push(product.primaryCategoryId);
  }
  if (Array.isArray(product.categoryIds)) {
    for (const cid of product.categoryIds) {
      if (!candidateCategoryIds.includes(cid)) {
        candidateCategoryIds.push(cid);
      }
    }
  }

  let primaryCategoryName: string | undefined;

  for (const cid of candidateCategoryIds) {
    const info = categoryMap.get(cid);
    if (!info) continue;
    if (!primaryCategoryName) primaryCategoryName = info.name;
    if (info.slotIndex !== null) {
      return { slotIndex: info.slotIndex, categoryName: info.name };
    }
  }

  return { slotIndex: null, categoryName: primaryCategoryName };
}

function parseFirstValidImageUrl(product: ProductResponse): string {
  const raw = product.imageUrl || '';
  const urls = raw
    .split(/[;,\n]+/)
    .map((u) => u.trim())
    .filter((u) => Boolean(u) && !u.includes('example.com'));

  return urls[0] || getDefaultImageForProduct(product);
}

function extractNumber(text?: string | null): number | undefined {
  if (!text) return undefined;
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return undefined;
  const num = Number(match[1].replace(',', '.'));
  return Number.isFinite(num) ? Math.round(num) : undefined;
}

function extractWattage(text?: string | null): number | undefined {
  if (!text) return undefined;
  const wMatch = text.match(/(\d{2,4})\s*w\b/i);
  if (wMatch) return parseInt(wMatch[1], 10);
  const plain = extractNumber(text);
  return plain !== undefined && plain >= 15 && plain <= 3500 ? plain : undefined;
}

function extractSocket(text?: string | null): string | undefined {
  if (!text) return undefined;
  const upper = text.toUpperCase();
  if (/LGA\s*1851|\b1851\b/.test(upper)) return 'LGA 1851';
  if (/LGA\s*1700|\b1700\b/.test(upper)) return 'LGA 1700';
  if (/LGA\s*1200|\b1200\b/.test(upper)) return 'LGA 1200';
  if (/LGA\s*1151|\b1151\b/.test(upper)) return 'LGA 1151';
  if (/\bAM5\b/.test(upper)) return 'AM5';
  if (/\bAM4\b/.test(upper)) return 'AM4';
  if (/\bSTR5\b/.test(upper)) return 'sTR5';
  if (/\bSTRX4\b/.test(upper)) return 'sTRX4';
  return undefined;
}

function extractRamType(text?: string | null): 'DDR4' | 'DDR5' | undefined {
  if (!text) return undefined;
  const hasDdr5 = /\bDDR5\b|\bD5\b/i.test(text);
  const hasDdr4 = /\bDDR4\b|\bD4\b/i.test(text);
  // If both appear (e.g. CPU supporting DDR4 / DDR5), don't force a single type
  if (hasDdr5 && hasDdr4) return undefined;
  if (hasDdr5) return 'DDR5';
  if (hasDdr4) return 'DDR4';
  return undefined;
}

function extractFormFactor(
  text?: string | null
): 'E-ATX' | 'ATX' | 'Micro-ATX' | 'Mini-ITX' | undefined {
  if (!text) return undefined;
  const upper = text.toUpperCase();
  if (/E-?ATX/.test(upper)) return 'E-ATX';
  if (/MICRO-?ATX|M-?ATX/.test(upper)) return 'Micro-ATX';
  if (/MINI-?ITX|\bITX\b/.test(upper)) return 'Mini-ITX';
  if (/\bATX\b/.test(upper)) return 'ATX';
  return undefined;
}

function extractSupportedFormFactors(
  text?: string | null
): Array<'E-ATX' | 'ATX' | 'Micro-ATX' | 'Mini-ITX'> | undefined {
  if (!text) return undefined;
  const forms: Array<'E-ATX' | 'ATX' | 'Micro-ATX' | 'Mini-ITX'> = [];
  const upper = text.toUpperCase();

  if (/E-?ATX/.test(upper)) forms.push('E-ATX');
  // Match standalone ATX (not preceded by E-, M-, MICRO-, MINI-)
  if (/(?:^|[\s,;/|(])ATX(?=$|[\s,;/|)])/.test(upper)) forms.push('ATX');
  if (/MICRO-?ATX|M-?ATX/.test(upper)) forms.push('Micro-ATX');
  if (/MINI-?ITX|\bITX\b/.test(upper)) forms.push('Mini-ITX');

  return forms.length > 0 ? forms : undefined;
}

function extractRadiatorSizes(text?: string | null): number[] {
  if (!text) return [];
  const sizes = new Set<number>();
  const matches = text.matchAll(/\b(120|240|280|360|420)\s*(?:mm)?\b/gi);
  for (const m of matches) {
    sizes.add(parseInt(m[1], 10));
  }
  return Array.from(sizes).sort((a, b) => a - b);
}

function inferRadiatorSizeFromDimensions(text?: string | null): number | undefined {
  if (!text) return undefined;
  const firstDim = extractNumber(text);
  if (!firstDim) return undefined;
  if (firstDim >= 440 && firstDim <= 480) return 420;
  if (firstDim >= 380 && firstDim <= 425) return 360;
  if (firstDim >= 300 && firstDim <= 340) return 280;
  if (firstDim >= 260 && firstDim <= 295) return 240;
  if (firstDim >= 145 && firstDim <= 175) return 120;
  return undefined;
}

/**
 * Parse backend `specification` JSON/text into normalized `ProductSpecs` for pcBuilderValidator.ts
 */
export function parseBuilderSpecs(
  product: ProductResponse,
  slotIndex: number,
  categoryName?: string
): { specs: ProductSpecs; warranty: string } {
  const specs: ProductSpecs = {};
  const entries = product.specification
    ? parseSpecsTable(product.specification, product.name)
    : [];

  let warranty = DEFAULT_WARRANTY_BY_SLOT[slotIndex] || '36 tháng';
  const title = product.name || '';
  const caseRadiatorSizes = new Set<number>();

  for (const entry of entries) {
    const key = normalizeText(entry.key);
    const val = (entry.name || '').trim();
    if (!val) continue;

    // Warranty
    if (key.includes('bảo hành') || key.includes('warranty')) {
      warranty = val;
      continue;
    }

    // Slot 1: CPU
    if (slotIndex === 1) {
      if (key.includes('socket')) {
        specs.socket = specs.socket || extractSocket(val);
      } else if (
        (key.includes('tdp mặc định') || key.includes('base power')) ||
        (key.includes('tdp') && !key.includes('tối đa') && !key.includes('turbo'))
      ) {
        specs.tdp = extractWattage(val) ?? specs.tdp;
      } else if (specs.tdp === undefined && (key.includes('tdp') || key.includes('công suất'))) {
        specs.tdp = extractWattage(val);
      }
    }

    // Slot 2: Mainboard
    if (slotIndex === 2) {
      if (key.includes('socket')) {
        specs.socket = specs.socket || extractSocket(val);
      } else if (key.includes('chuẩn ram') || key.includes('loại ram') || key.includes('memory type')) {
        specs.ramType = specs.ramType || extractRamType(val);
      } else if (key.includes('số khe cắm ram') || key.includes('khe cắm ram') || key.includes('ram slot')) {
        const count = extractNumber(val);
        if (count && count >= 1 && count <= 16) specs.ramSlots = count;
      } else if (key.includes('kích thước') || key.includes('form factor') || key.includes('chuẩn main')) {
        specs.formFactor = specs.formFactor || extractFormFactor(val);
      }
    }

    // Slot 3: RAM
    if (slotIndex === 3) {
      if (key.includes('chuẩn ram') || key.includes('memory type') || key.includes('loại bộ nhớ')) {
        specs.ramType = specs.ramType || extractRamType(val);
      } else if (key.includes('quy cách') || key.includes('kit') || key.includes('số thanh')) {
        const kitMatch = val.match(/\b([1248])\s*x\s*\d+\s*GB/i);
        if (kitMatch) {
          specs.sticksCount = parseInt(kitMatch[1], 10);
        } else if (/single/i.test(val)) {
          specs.sticksCount = 1;
        }
      }
    }

    // Slot 4: VGA
    if (slotIndex === 4) {
      if (key.includes('nguồn đề xuất') || key.includes('recommended psu')) {
        specs.recommendedPsu = extractWattage(val) ?? specs.recommendedPsu;
      } else if (
        key.includes('công suất tiêu thụ') ||
        key.includes('tgp') ||
        key.includes('tbp') ||
        key.includes('tdp')
      ) {
        specs.tdp = extractWattage(val) ?? specs.tdp;
      } else if (key.includes('kích thước') || key.includes('dimensions') || key.includes('chiều dài')) {
        const len = extractNumber(val);
        if (len && len >= 100 && len <= 450) {
          specs.vgaLength = len;
        }
      }
    }

    // Slot 7: PSU
    if (slotIndex === 7) {
      if (key.includes('công suất') || key.includes('wattage')) {
        const w = extractWattage(val);
        if (w && w >= 200 && w <= 3500) {
          specs.wattage = w;
        }
      }
    }

    // Slot 8: Cooler
    if (slotIndex === 8) {
      if (key.includes('loại tản nhiệt') || key.includes('cooler type')) {
        const lowerVal = normalizeText(val);
        if (lowerVal.includes('aio') || lowerVal.includes('nước') || lowerVal.includes('liquid')) {
          specs.coolerType = 'AIO';
          const rads = extractRadiatorSizes(val);
          if (rads.length > 0) specs.radiatorSize = rads[0];
        } else if (lowerVal.includes('khí') || lowerVal.includes('air') || lowerVal.includes('tháp')) {
          specs.coolerType = 'AIR';
        }
      } else if (key.includes('chiều cao tản nhiệt') || key.includes('chiều cao')) {
        const h = extractNumber(val);
        if (h && h >= 25 && h <= 220) {
          specs.coolerHeight = h;
        }
      } else if (key.includes('radiator')) {
        const rads = extractRadiatorSizes(val);
        specs.radiatorSize = rads[0] ?? inferRadiatorSizeFromDimensions(val) ?? specs.radiatorSize;
      }
    }

    // Slot 9: Case
    if (slotIndex === 9) {
      if (key.includes('mainboard hỗ trợ') || key.includes('bo mạch hỗ trợ') || key.includes('supported')) {
        specs.supportedForms = extractSupportedFormFactors(val) ?? specs.supportedForms;
      } else if (key.includes('chiều dài vga') || key.includes('max gpu')) {
        const len = extractNumber(val);
        if (len && len >= 150 && len <= 600) specs.maxGpuLength = len;
      } else if (key.includes('chiều cao tản nhiệt') || key.includes('max cpu cooler')) {
        const h = extractNumber(val);
        if (h && h >= 50 && h <= 250) specs.maxCpuHeight = h;
      } else if (key.includes('radiator') || key.includes('tản nhiệt nước')) {
        if (!normalizeText(val).includes('không hỗ trợ')) {
          for (const size of extractRadiatorSizes(val)) {
            caseRadiatorSizes.add(size);
            if (size === 360) {
              caseRadiatorSizes.add(240);
              caseRadiatorSizes.add(120);
            } else if (size === 240) {
              caseRadiatorSizes.add(120);
            } else if (size === 420) {
              caseRadiatorSizes.add(280);
            }
          }
        }
      }
    }
  }

  if (slotIndex === 9 && caseRadiatorSizes.size > 0) {
    specs.radiatorSupport = Array.from(caseRadiatorSizes).sort((a, b) => a - b);
  }

  // Title/Category fallbacks so validator still works if an admin left a spec field blank
  if (slotIndex === 1 || slotIndex === 2) {
    specs.socket = specs.socket || extractSocket(title);
  }
  if (slotIndex === 2 || slotIndex === 3) {
    specs.ramType = specs.ramType || extractRamType(title);
  }
  if (slotIndex === 2 && !specs.formFactor) {
    specs.formFactor = extractFormFactor(title);
  }
  if (slotIndex === 3 && specs.sticksCount === undefined) {
    const kitMatch = title.match(/\b([1248])\s*x\s*\d+\s*GB/i);
    if (kitMatch) specs.sticksCount = parseInt(kitMatch[1], 10);
  }
  if (slotIndex === 7 && specs.wattage === undefined) {
    specs.wattage = extractWattage(title);
  }
  if (slotIndex === 8 && !specs.coolerType) {
    const combined = `${normalizeText(categoryName)} ${normalizeText(title)}`;
    if (combined.includes('aio') || combined.includes('nước') || combined.includes('liquid') || combined.includes('aqua')) {
      specs.coolerType = 'AIO';
      const rads = extractRadiatorSizes(title);
      if (rads.length > 0) specs.radiatorSize = specs.radiatorSize ?? rads[0];
    }
  }

  return { specs, warranty };
}

export function mapProductResponseToBuilderProduct(
  product: ProductResponse,
  slotIndex: number,
  categoryName?: string
): BuilderProduct {
  const price = product.price != null ? Number(product.price) : 0;
  const hasStockField = typeof product.availableStock === 'number';
  const stockQuantity = hasStockField
    ? Math.max(0, product.availableStock!)
    : product.status === 'OUT_OF_STOCK' || product.status === 'INACTIVE'
      ? 0
      : undefined;

  const isOutOfStock =
    product.status === 'OUT_OF_STOCK' ||
    product.status === 'INACTIVE' ||
    stockQuantity === 0;

  const { specs, warranty } = parseBuilderSpecs(product, slotIndex, categoryName);

  return {
    id: String(product.id),
    slug: product.slug || undefined,
    categoryName,
    slotIndex,
    title: product.name,
    price,
    marketPrice: undefined,
    discountPercent: undefined,
    warranty,
    stockStatus: isOutOfStock ? 'Hết hàng' : 'Còn hàng',
    stockQuantity,
    productCode: product.code || `SP-${product.id}`,
    image: parseFirstValidImageUrl(product),
    saleFrame: undefined,
    specs,
  };
}

async function fetchAllProductPages(params: {
  categoryId?: number;
  productType?: string;
}): Promise<ProductResponse[]> {
  const firstPage = await getProducts({
    ...params,
    page: 0,
    size: DEFAULT_PAGE_SIZE,
  });

  const allItems: ProductResponse[] = [...(firstPage.content || [])];
  const totalPages = Math.min(firstPage.totalPages || 1, MAX_PAGINATION_PAGES);

  if (totalPages > 1) {
    const remainingPageNumbers = Array.from({ length: totalPages - 1 }, (_, idx) => idx + 1);
    const remainingPages = await Promise.all(
      remainingPageNumbers.map((page) =>
        getProducts({
          ...params,
          page,
          size: DEFAULT_PAGE_SIZE,
        })
      )
    );
    for (const p of remainingPages) {
      if (p.content && p.content.length > 0) {
        allItems.push(...p.content);
      }
    }
  }

  return allItems;
}

/**
 * Fetch all PC Builder component products directly from the Backend API (handles pagination).
 */
export async function fetchApiBuilderProducts(): Promise<BuilderProduct[]> {
  const [categoryMap, rawProducts] = await Promise.all([
    loadCategorySlotMap(),
    fetchAllProductPages({}),
  ]);

  const seenIds = new Set<number>();
  const builderProducts: BuilderProduct[] = [];

  for (const prod of rawProducts) {
    if (!prod || seenIds.has(prod.id)) continue;
    if (String(prod.status).toUpperCase() === 'INACTIVE') continue;

    const { slotIndex, categoryName } = resolveProductSlot(prod, categoryMap);
    if (slotIndex === null) continue;

    seenIds.add(prod.id);
    builderProducts.push(mapProductResponseToBuilderProduct(prod, slotIndex, categoryName));
  }

  return builderProducts;
}

/**
 * Fetch products for a specific PC Builder slot (1–10) directly by matching category IDs.
 */
export async function fetchBuilderProductsBySlot(slotIndex: number): Promise<BuilderProduct[]> {
  const categoryMap = await loadCategorySlotMap();
  const matchingCategories = Array.from(categoryMap.values()).filter(
    (cat) => cat.slotIndex === slotIndex
  );

  if (matchingCategories.length === 0) {
    return [];
  }

  const perCategoryLists = await Promise.all(
    matchingCategories.map((cat) => fetchAllProductPages({ categoryId: cat.id }))
  );

  const seenIds = new Set<number>();
  const results: BuilderProduct[] = [];

  perCategoryLists.forEach((list, idx) => {
    const catName = matchingCategories[idx]?.name;
    for (const prod of list) {
      if (!prod || seenIds.has(prod.id)) continue;
      if (String(prod.status).toUpperCase() === 'INACTIVE') continue;
      const pType = (prod.productType || '').toUpperCase();
      if (pType === 'PC') continue;

      seenIds.add(prod.id);
      results.push(mapProductResponseToBuilderProduct(prod, slotIndex, catName));
    }
  });

  return results;
}
