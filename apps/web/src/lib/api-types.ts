/** Shapes returned by the FoneHaus API (see apps/api). Only the fields the storefront reads. */

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ProductCardData {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  brand: { slug: string; name: string } | null;
  category: { slug: string; name: string };
  image: { url: string; alt: string } | null;
  price: number | null;
  compareAtPrice: number | null;
  discountPercent: number | null;
  flashSale: { id: string; endsAt: string } | null;
  rating: { average: number; count: number };
  inStock: boolean;
  hasVariants: boolean;
  defaultVariantId: string | null;
  badges: { isNew: boolean; isHot: boolean; isFeatured: boolean; isSpotlight: boolean };
}

export interface VariantData {
  id: string;
  sku: string;
  name: string;
  attributes: Record<string, string>;
  price: number;
  compareAtPrice: number | null;
  discountPercent: number | null;
  flashSale: { id: string; endsAt: string } | null;
  inStock: boolean;
  lowStock: boolean;
  maxPurchasable: number;
  isDefault: boolean;
}

export interface ProductDetailData extends Omit<ProductCardData, 'image' | 'hasVariants' | 'defaultVariantId'> {
  description: string;
  images: Array<{ id: string; url: string; alt: string; variantId: string | null }>;
  variants: VariantData[];
  specs: Array<{ label: string; value: string }>;
  tags: string[];
  seo: { title: string; description: string } | null;
  related: ProductCardData[];
}

export interface CategoryData {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  iconKey: string | null;
  showOnHome: boolean;
  children: CategoryData[];
}

export interface BrandData {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
}

export interface HeroSlideData {
  id: string;
  eyebrow: string;
  headlineLines: string[];
  description: string;
  features: Array<{ icon: string; label: string; caption: string }>;
  cta: { label: string; url: string };
  discountBadge: { value: string; label: string; caption: string } | null;
  accentTagline: string;
  image: { url: string; darkUrl: string | null; mobileUrl: string | null; alt: string };
}

export interface FlashSaleResponse {
  serverTime: string;
  sale: null | {
    id: string;
    slug: string;
    title: string;
    subtitle: string;
    discountLabel: string;
    ctaUrl: string;
    bannerImageUrl: string | null;
    startsAt: string;
    endsAt: string;
    products: Array<ProductCardData & { flashStock: { limit: number; sold: number } | null }>;
  };
}

export interface AnnouncementData {
  id: string;
  message: string;
  linkUrl: string | null;
  linkLabel: string;
  style: 'INFO' | 'PROMO' | 'WARNING';
}

export interface CartLineData {
  variantId: string;
  productSlug: string | null;
  name: string | null;
  variantName: string | null;
  sku: string | null;
  attributes: Record<string, string> | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  compareAtPrice: number | null;
  lineTotal: number | null;
  flashSale: boolean;
  maxPurchasable: number;
  unavailable: boolean;
  insufficientStock: boolean;
  lowStock: boolean;
}

export interface CartData {
  items: CartLineData[];
  itemCount: number;
  totals: { currency: string; subtotal: number; discount: number; tax: number; total: number; couponCode: string | null };
  coupon: { code: string; discount: number } | null;
  couponError: string | null;
  issues: string[];
}

export type PaymentMethodCode = 'BANK_TRANSFER' | 'PAYPAL' | 'TPAY' | 'MOSAN' | 'CASH_AT_OFFICE';

export interface PaymentMethodInfo {
  method: PaymentMethodCode;
  name: string;
  instructions: string;
  integrationMode: 'MANUAL' | 'API';
  acceptsProof: boolean;
  pickupOnly: boolean;
  minAmount: number | null;
  maxAmount: number | null;
  details: {
    accounts?: Array<{ bankName: string; accountName: string; accountNumber: string; branch?: string }>;
    referenceHint?: string;
    merchantNumber?: string;
    merchantName?: string;
    qrImageUrl?: string | null;
    clientId?: string;
    currency?: string;
    environment?: 'SANDBOX' | 'LIVE';
    pickupWindowHours?: number;
    office?: { name?: string; addressLine?: string; mapUrl?: string; openingHours?: string };
  };
}

export interface ShippingZoneData {
  code: string;
  name: string;
  rate: number;
  freeShippingThreshold: number | null;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
}

export interface CheckoutOptions {
  fulfillment: { delivery: boolean; pickup: boolean };
  shippingZones: ShippingZoneData[];
  office: { name?: string; addressLine?: string; mapUrl?: string };
  paymentMethods: PaymentMethodInfo[];
}

export interface QuoteData {
  currency: string;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  couponCode: string | null;
  zone: { code: string; name: string } | null;
}

export type OrderStatusCode =
  | 'PENDING'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_UNDER_REVIEW'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'READY_FOR_PICKUP'
  | 'COMPLETED'
  | 'CANCELLED';

export interface OrderViewData {
  orderNumber: string;
  status: OrderStatusCode;
  placedAt: string;
  expiresAt: string | null;
  customerFirstName: string;
  fulfillmentMethod: 'DELIVERY' | 'OFFICE_PICKUP';
  items: Array<{ name: string; variantName: string; sku: string; imageUrl: string | null; quantity: number; unitPrice: number; compareAtPrice: number | null; lineTotal: number }>;
  totals: { currency: string; subtotal: number; discount: number; shipping: number; tax: number; total: number; couponCode: string | null };
  payment: {
    method: PaymentMethodCode;
    methodName: string;
    status: string;
    rejectionReason: string | null;
    paidAt: string | null;
    canUploadProof: boolean;
    canPayWithPayPal: boolean;
    proofSubmittedAt: string | null;
    instructions: PaymentMethodInfo | null;
  };
  shipping: { municipality: string | null; carrier: string | null; trackingNumber: string | null; shippedAt: string | null } | null;
  pickup: { office: { name?: string; addressLine?: string; mapUrl?: string; openingHours?: string }; readyAt: string | null } | null;
  cancelReason: string | null;
  canCancel: boolean;
  timeline: Array<{ status: OrderStatusCode; at: string; note: string | null }>;
  documents: { slipUrl: string | null; receiptUrl: string | null };
}

export interface CheckoutResponse {
  order: OrderViewData;
  next: 'UPLOAD_PROOF' | 'PAY_WITH_PAYPAL' | 'VISIT_OFFICE';
}

export interface UserData {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  locale: string;
  roleKey: string;
  roleName: string;
  isStaff: boolean;
  permissions: string[];
}

export interface AddressData {
  id: string;
  label: string | null;
  recipientName: string;
  phone: string;
  municipality: string;
  administrativePost: string | null;
  suco: string | null;
  addressLine: string;
  landmark: string | null;
  isDefault: boolean;
}

export interface ReviewsResponse extends Paginated<{ id: string; rating: number; title: string | null; body: string | null; author: string; isVerifiedPurchase: boolean; createdAt: string }> {
  summary: { average: number; count: number; distribution: Record<string, number> };
}

export interface PublicSettings {
  'store.contact'?: { supportEmail?: string; phone?: string; whatsapp?: string };
  'store.office'?: { name?: string; addressLine?: string; mapUrl?: string; openingHours?: Record<string, string> };
  'store.social'?: Record<string, string>;
  'store.profile'?: { name?: string; tagline?: Record<string, string>; about?: Record<string, string> };
  'shipping.config'?: { officePickupEnabled?: boolean; deliveryEnabled?: boolean; defaultFreeShippingThreshold?: number };
  'tax.config'?: { enabled?: boolean; ratePercent?: number };
}
