import type { LocalizedText } from './localized';

/**
 * Typed shapes for the free-form JSONB columns in the Prisma schema.
 * Prisma only sees `Json`; these types are the contract between the admin
 * forms, the API validators and the storefront renderers.
 */

/** HeroSlide.features — up to 3 items (e.g. ANC / 40H / Bluetooth 5.3). */
export interface HeroFeature {
  /** Icon key resolved to a Lucide icon on the storefront (e.g. "anc", "battery", "bluetooth"). */
  icon: string;
  /** Big label, e.g. "40H". */
  label: LocalizedText;
  /** Small caption underneath, e.g. "Battery Life". */
  caption?: LocalizedText;
}

/** HeroSlide.discountBadge — the floating "-30% OFF LAUNCH" disc. */
export interface HeroDiscountBadge {
  /** e.g. "-30%" */
  value: string;
  /** e.g. "OFF" */
  label: LocalizedText;
  /** e.g. "LAUNCH" */
  caption?: LocalizedText;
}

/** Product.specs — rendered as the specifications table on the product page. */
export interface ProductSpec {
  label: LocalizedText;
  value: LocalizedText;
}

/** ProductVariant.attributes — option values that identify the variant. */
export interface VariantAttributes {
  color?: string;
  /** CSS colour for the swatch. */
  colorHex?: string;
  storage?: string;
  memory?: string;
  edition?: string;
  [key: string]: string | undefined;
}

/** Order.shippingAddress — immutable snapshot taken at checkout. */
export interface ShippingAddressSnapshot {
  recipientName: string;
  phone: string;
  /** ISO 3166-2:TL municipality code, see TL_MUNICIPALITIES. */
  municipality: string;
  administrativePost?: string;
  suco?: string;
  addressLine: string;
  landmark?: string;
}

/** PaymentMethodConfig.config for BANK_TRANSFER. */
export interface BankTransferConfig {
  accounts: Array<{
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch?: string;
    swift?: string;
  }>;
  /** Hint shown next to the reference-number field. */
  referenceHint?: string;
}

/** PaymentMethodConfig.config for TPAY and MOSAN (manual + API-ready). */
export interface MobileWalletConfig {
  /** Merchant number customers pay to in MANUAL mode. */
  merchantNumber: string;
  merchantName: string;
  /** Public path of the merchant QR image. */
  qrImageUrl?: string;
  /** API mode only: provider base URL; credentials live in secretsEncrypted. */
  apiBaseUrl?: string;
}

/** PaymentMethodConfig.config for PAYPAL (non-secret part; client secret is encrypted). */
export interface PayPalConfig {
  clientId: string;
  currency: string;
  brandName?: string;
}

/** PaymentMethodConfig.config for CASH_AT_OFFICE. */
export interface CashAtOfficeConfig {
  /** How long a reservation is held before it is auto-cancelled. */
  pickupWindowHours: number;
}
