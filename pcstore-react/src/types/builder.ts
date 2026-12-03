export interface ProductSpecs {
  // General / Power
  tdp?: number; // Watts

  // CPU
  socket?: string; // e.g. "LGA 1700", "LGA 1851", "AM4", "AM5"

  // Mainboard
  ramType?: "DDR4" | "DDR5";
  ramSlots?: number;
  formFactor?: "E-ATX" | "ATX" | "Micro-ATX" | "Mini-ITX";

  // RAM
  sticksCount?: number; // Physical sticks count per package (e.g. 2 for 2x8GB)

  // VGA
  vgaLength?: number; // mm
  recommendedPsu?: number; // Watts

  // Cooler
  coolerType?: "AIR" | "AIO";
  coolerHeight?: number; // mm (for Air Cooler)
  radiatorSize?: number; // mm (for AIO, e.g. 120, 240, 280, 360, 420)

  // Case
  maxGpuLength?: number; // mm
  maxCpuHeight?: number; // mm
  supportedForms?: Array<"E-ATX" | "ATX" | "Micro-ATX" | "Mini-ITX">;
  radiatorSupport?: number[]; // e.g. [120, 240, 280, 360, 420]

  // PSU
  wattage?: number; // Watts
}

export interface BuilderProduct {
  id: string;
  slug?: string;
  categoryName?: string;
  slotIndex: number; // 1: CPU, 2: Main, 3: RAM, 4: VGA, 5: SSD, 6: HDD, 7: PSU, 8: Cooler, 9: Case, 10: Fan
  title: string;
  price: number;
  marketPrice?: number;
  discountPercent?: string;
  warranty: string;
  stockStatus: string;
  stockQuantity?: number;
  productCode: string;
  image: string;
  saleFrame?: string;
  specs?: ProductSpecs;
}
