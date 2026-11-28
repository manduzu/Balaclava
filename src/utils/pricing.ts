import type { CheckoutFormData, FabricFinish, PackOption } from '../types/mask';

export const BASE_SINGLE_PRICE = 34;
export const THREE_PACK_DISCOUNT_MULTIPLIER = 2.47; // 3 masks for ~$84 instead of $102
export const FREE_SHIPPING_THRESHOLD = 75;
export const STANDARD_SHIPPING_FEE = 7.5;

export const FABRIC_UPCHARGE: Record<FabricFinish, number> = {
  'upf50-lycra': 0,
  'perforated-mesh': 4,
  'thermal-fleece': 6,
  'satin-tech': 8,
};

export const FABRIC_LABELS: Record<FabricFinish, { name: string; spec: string }> = {
  'upf50-lycra': {
    name: 'UPF50+ Matte Lycra',
    spec: '190 gsm · 4-way stretch · UV block',
  },
  'perforated-mesh': {
    name: 'Aero Perforated Mesh',
    spec: '165 gsm · Micro-vented · Moisture-wick',
  },
  'thermal-fleece': {
    name: 'Brushed Thermal Knit',
    spec: '260 gsm · Sub-zero windguard',
  },
  'satin-tech': {
    name: 'Satin Tech Sublimation',
    spec: '210 gsm · High-definition ink lock',
  },
};

export function calculateUnitPrice(fabric: FabricFinish, pack: PackOption): number {
  const singleUnit = BASE_SINGLE_PRICE + (FABRIC_UPCHARGE[fabric] ?? 0);
  if (pack === 'three-pack') {
    return Math.round(singleUnit * THREE_PACK_DISCOUNT_MULTIPLIER);
  }
  return singleUnit;
}

export function calculateSubtotal(items: Array<{ unitPrice: number; quantity: number }>): number {
  return items.reduce((sum, item) => sum + item.unitPrice * Math.max(0, item.quantity), 0);
}

export function calculateShipping(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
}

export function calculateOrderTotal(subtotal: number): number {
  return subtotal + calculateShipping(subtotal);
}

export function validateCheckoutForm(form: CheckoutFormData): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.fullName.trim() || form.fullName.trim().length < 2) {
    errors.fullName = 'Enter recipient full name.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  if (!form.address.trim() || form.address.trim().length < 5) {
    errors.address = 'Enter street address.';
  }
  if (!form.city.trim() || form.city.trim().length < 2) {
    errors.city = 'Enter city.';
  }
  if (!form.postalCode.trim() || form.postalCode.trim().length < 3) {
    errors.postalCode = 'Enter postal code.';
  }
  return errors;
}
