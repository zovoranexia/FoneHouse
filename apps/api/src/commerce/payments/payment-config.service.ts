import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PaymentMethod, PaymentMethodConfig, Prisma } from '@prisma/client';
import { resolveLocalized, type BankTransferConfig, type CashAtOfficeConfig, type Locale, type MobileWalletConfig, type PayPalConfig } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import { SecretsService } from '../../common/secrets.service';
import type { RequestContext } from '../../common/types';
import { ASSET_URL_RULE } from '../../common/dto/asset-url.decorator';
import { AppConfig } from '../../config/app-config';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../../settings/settings.module';
import type { UpdatePaymentMethodDto } from './payment-methods.dto';

const PLACEHOLDER = /REPLACE-IN-ADMIN/i;

/** Which secret keys each method may store (anything else is rejected). */
export const SECRET_KEYS: Record<PaymentMethod, readonly string[]> = {
  BANK_TRANSFER: [],
  CASH_AT_OFFICE: [],
  PAYPAL: ['clientSecret', 'webhookId'],
  TPAY: ['webhookSecret', 'apiKey'],
  MOSAN: ['webhookSecret', 'apiKey'],
};

export const PROOF_METHODS: readonly PaymentMethod[] = ['BANK_TRANSFER', 'TPAY', 'MOSAN'];
export const WALLET_METHODS: readonly PaymentMethod[] = ['TPAY', 'MOSAN'];

export interface PublicPaymentMethod {
  method: PaymentMethod;
  name: string;
  instructions: string;
  integrationMode: 'MANUAL' | 'API';
  /** Customer uploads a receipt / reference after paying. */
  acceptsProof: boolean;
  /** Only available for Office Pickup orders. */
  pickupOnly: boolean;
  minAmount: number | null;
  maxAmount: number | null;
  /** Method-specific, customer-safe details: bank accounts, merchant number + QR, PayPal client id, pickup window. */
  details: Record<string, unknown>;
}

@Injectable()
export class PaymentConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async row(method: PaymentMethod): Promise<PaymentMethodConfig> {
    const row = await this.prisma.paymentMethodConfig.findUnique({ where: { method } });
    if (!row) throw new NotFoundException(`Payment method ${method} is not set up`);
    return row;
  }

  /** Decrypted secrets for a method, with PayPal falling back to the PAYPAL_* environment variables. */
  secretsOf(row: PaymentMethodConfig): Record<string, string> {
    const stored = row.secretsEncrypted ? this.secrets.decrypt(row.secretsEncrypted) : {};
    if (row.method === 'PAYPAL') {
      return { ...(this.config.paypalEnv.clientSecret ? { clientSecret: this.config.paypalEnv.clientSecret } : {}), ...(this.config.paypalEnv.webhookId ? { webhookId: this.config.paypalEnv.webhookId } : {}), ...stored };
    }
    return stored;
  }

  /** What is still missing before the method can be enabled (empty = ready). */
  missingConfig(row: PaymentMethodConfig, secrets: Record<string, string> = this.safeSecrets(row)): string[] {
    const cfg = (row.config ?? {}) as Record<string, unknown>;
    const missing: string[] = [];
    const bad = (v: unknown) => typeof v !== 'string' || v.trim() === '' || PLACEHOLDER.test(v);
    switch (row.method) {
      case 'BANK_TRANSFER': {
        const accounts = (cfg as unknown as Partial<BankTransferConfig>).accounts ?? [];
        if (accounts.length === 0 || accounts.some((a) => bad(a.bankName) || bad(a.accountName) || bad(a.accountNumber))) missing.push('bank account details');
        break;
      }
      case 'TPAY':
      case 'MOSAN': {
        const c = cfg as unknown as Partial<MobileWalletConfig>;
        if (bad(c.merchantNumber)) missing.push('merchant number');
        if (row.integrationMode === 'API' && !secrets.webhookSecret) missing.push('webhook secret');
        break;
      }
      case 'PAYPAL': {
        const c = cfg as unknown as Partial<PayPalConfig>;
        if (bad(c.clientId) && !this.config.paypalEnv.clientId) missing.push('client ID');
        if (!secrets.clientSecret) missing.push('client secret');
        break;
      }
      case 'CASH_AT_OFFICE':
        break;
    }
    return missing;
  }

  private safeSecrets(row: PaymentMethodConfig): Record<string, string> {
    try {
      return this.secretsOf(row);
    } catch {
      return {};
    }
  }

  isUsable(row: PaymentMethodConfig): boolean {
    return row.isEnabled && this.missingConfig(row).length === 0;
  }

  async usableRow(method: PaymentMethod): Promise<PaymentMethodConfig> {
    const row = await this.row(method);
    if (!this.isUsable(row)) throw new BadRequestException('This payment method is not available right now');
    return row;
  }

  // ─── public ──────────────────────────────────────────────────────────────

  async listPublic(locale: Locale): Promise<PublicPaymentMethod[]> {
    const rows = await this.prisma.paymentMethodConfig.findMany({ orderBy: { sortOrder: 'asc' } });
    const office = await this.settings.getValue<Record<string, unknown>>('store.office', {});
    return rows.filter((r) => this.isUsable(r)).map((r) => this.toPublic(r, locale, office));
  }

  toPublic(row: PaymentMethodConfig, locale: Locale, office: Record<string, unknown>): PublicPaymentMethod {
    const cfg = (row.config ?? {}) as Record<string, unknown>;
    let details: Record<string, unknown> = {};
    switch (row.method) {
      case 'BANK_TRANSFER':
        details = { accounts: (cfg as unknown as BankTransferConfig).accounts, referenceHint: (cfg as unknown as BankTransferConfig).referenceHint };
        break;
      case 'TPAY':
      case 'MOSAN': {
        const c = cfg as unknown as MobileWalletConfig;
        details = { merchantNumber: c.merchantNumber, merchantName: c.merchantName, qrImageUrl: c.qrImageUrl ?? null };
        break;
      }
      case 'PAYPAL': {
        const c = cfg as unknown as PayPalConfig;
        details = { clientId: c.clientId || this.config.paypalEnv.clientId, currency: c.currency ?? 'USD', environment: row.environment };
        break;
      }
      case 'CASH_AT_OFFICE':
        details = {
          pickupWindowHours: (cfg as unknown as CashAtOfficeConfig).pickupWindowHours ?? 48,
          office: { name: office.name, addressLine: office.addressLine, mapUrl: office.mapUrl, openingHours: resolveLocalized(office.openingHours, locale) },
        };
        break;
    }
    return {
      method: row.method,
      name: resolveLocalized(row.displayName, locale),
      instructions: resolveLocalized(row.instructions, locale),
      integrationMode: row.integrationMode,
      acceptsProof: PROOF_METHODS.includes(row.method),
      pickupOnly: row.method === 'CASH_AT_OFFICE',
      minAmount: row.minAmount === null ? null : Number(row.minAmount),
      maxAmount: row.maxAmount === null ? null : Number(row.maxAmount),
      details,
    };
  }

  // ─── admin ───────────────────────────────────────────────────────────────

  /** Admin view: configuration plus which secrets are set — never their values. */
  async adminList() {
    const rows = await this.prisma.paymentMethodConfig.findMany({ orderBy: { sortOrder: 'asc' } });
    return rows.map((r) => this.adminView(r));
  }

  private adminView(r: PaymentMethodConfig) {
    const secrets = this.safeSecrets(r);
    return {
      method: r.method,
      isEnabled: r.isEnabled,
      integrationMode: r.integrationMode,
      environment: r.environment,
      displayName: r.displayName,
      instructions: r.instructions,
      config: r.config,
      secretsSet: Object.fromEntries(SECRET_KEYS[r.method].map((k) => [k, !!secrets[k]])),
      secretsAvailable: this.secrets.available,
      minAmount: r.minAmount === null ? null : Number(r.minAmount),
      maxAmount: r.maxAmount === null ? null : Number(r.maxAmount),
      sortOrder: r.sortOrder,
      missing: this.missingConfig(r, secrets),
      updatedAt: r.updatedAt,
    };
  }

  async update(method: PaymentMethod, dto: UpdatePaymentMethodDto, ctx: RequestContext) {
    const before = await this.row(method);

    if (dto.integrationMode && dto.integrationMode !== before.integrationMode) {
      if (method === 'PAYPAL' && dto.integrationMode !== 'API') throw new BadRequestException('PayPal always uses the API');
      if ((method === 'BANK_TRANSFER' || method === 'CASH_AT_OFFICE') && dto.integrationMode !== 'MANUAL') throw new BadRequestException(`${method} is always manual`);
    }

    const config = dto.config === undefined ? undefined : this.cleanConfig(method, dto.config);

    // Secrets: omitted key = keep, null = remove, string = set.
    let secretsEncrypted: string | null | undefined;
    if (dto.secrets) {
      const allowed = SECRET_KEYS[method];
      const unknown = Object.keys(dto.secrets).filter((k) => !allowed.includes(k));
      if (unknown.length > 0) throw new BadRequestException(`Unknown secret(s) for ${method}: ${unknown.join(', ')}`);
      const merged = { ...(before.secretsEncrypted ? this.secrets.decrypt(before.secretsEncrypted) : {}) };
      for (const [k, v] of Object.entries(dto.secrets)) {
        if (v === null || v === '') delete merged[k];
        else merged[k] = v;
      }
      secretsEncrypted = Object.keys(merged).length > 0 ? this.secrets.encrypt(merged) : null;
    }

    const candidate: PaymentMethodConfig = {
      ...before,
      integrationMode: dto.integrationMode ?? before.integrationMode,
      config: (config ?? before.config) as Prisma.JsonValue,
      secretsEncrypted: secretsEncrypted === undefined ? before.secretsEncrypted : secretsEncrypted,
    };
    const willEnable = dto.isEnabled ?? before.isEnabled;
    if (willEnable) {
      const missing = this.missingConfig(candidate);
      if (missing.length > 0) throw new BadRequestException(`Cannot enable ${method} yet — missing: ${missing.join(', ')}`);
    }
    if (dto.minAmount != null && dto.maxAmount != null && dto.maxAmount < dto.minAmount) throw new BadRequestException('maxAmount must be at least minAmount');

    const after = await this.prisma.paymentMethodConfig.update({
      where: { method },
      data: {
        isEnabled: dto.isEnabled,
        integrationMode: dto.integrationMode,
        environment: dto.environment,
        displayName: dto.displayName as Prisma.InputJsonValue | undefined,
        instructions: dto.instructions as Prisma.InputJsonValue | undefined,
        config: config as Prisma.InputJsonValue | undefined,
        secretsEncrypted,
        minAmount: dto.minAmount,
        maxAmount: dto.maxAmount,
        sortOrder: dto.sortOrder,
      },
    });

    const redact = (r: PaymentMethodConfig) => ({ isEnabled: r.isEnabled, integrationMode: r.integrationMode, environment: r.environment, config: r.config, secretsSet: Object.keys(this.safeSecrets(r)).filter((k) => SECRET_KEYS[method].includes(k)) });
    await this.audit.record(ctx, {
      action: 'payment_method.update',
      entityType: 'PaymentMethodConfig',
      entityId: method,
      summary: `Updated payment method ${method}${dto.secrets ? ' (credentials changed)' : ''}${dto.isEnabled !== undefined && dto.isEnabled !== before.isEnabled ? (dto.isEnabled ? ' — enabled' : ' — disabled') : ''}`,
      before: redact(before),
      after: redact(after),
    });
    return this.adminView(after);
  }

  /** Whitelist and validate the non-secret config of a method. */
  private cleanConfig(method: PaymentMethod, raw: Record<string, unknown>): Record<string, unknown> {
    const str = (v: unknown, name: string, max = 120, required = false): string | undefined => {
      if (v === undefined || v === null || v === '') {
        if (required) throw new BadRequestException(`${name} is required`);
        return undefined;
      }
      if (typeof v !== 'string' || v.length > max) throw new BadRequestException(`${name} must be text up to ${max} characters`);
      return v.trim();
    };
    switch (method) {
      case 'BANK_TRANSFER': {
        const accounts = raw.accounts;
        if (!Array.isArray(accounts) || accounts.length === 0 || accounts.length > 6) throw new BadRequestException('Provide 1–6 bank accounts');
        return {
          accounts: accounts.map((a: Record<string, unknown>, i: number) => ({
            bankName: str(a?.bankName, `accounts[${i}].bankName`, 80, true),
            accountName: str(a?.accountName, `accounts[${i}].accountName`, 80, true),
            accountNumber: str(a?.accountNumber, `accounts[${i}].accountNumber`, 40, true),
            branch: str(a?.branch, `accounts[${i}].branch`, 80),
            swift: str(a?.swift, `accounts[${i}].swift`, 20),
          })),
          referenceHint: str(raw.referenceHint, 'referenceHint', 200),
        };
      }
      case 'TPAY':
      case 'MOSAN': {
        const qr = str(raw.qrImageUrl, 'qrImageUrl', 500);
        if (qr && !ASSET_URL_RULE.test(qr)) throw new BadRequestException('qrImageUrl must be an uploaded file path (/uploads/…) or an https:// URL');
        const api = str(raw.apiBaseUrl, 'apiBaseUrl', 300);
        if (api && !/^https:\/\//.test(api)) throw new BadRequestException('apiBaseUrl must start with https://');
        return { merchantNumber: str(raw.merchantNumber, 'merchantNumber', 30, true), merchantName: str(raw.merchantName, 'merchantName', 80, true), qrImageUrl: qr, apiBaseUrl: api };
      }
      case 'PAYPAL': {
        const currency = str(raw.currency, 'currency', 3) ?? 'USD';
        if (currency !== 'USD') throw new BadRequestException('Only USD is supported');
        return { clientId: str(raw.clientId, 'clientId', 200, true), currency, brandName: str(raw.brandName, 'brandName', 60) };
      }
      case 'CASH_AT_OFFICE': {
        const hours = Number(raw.pickupWindowHours);
        if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw new BadRequestException('pickupWindowHours must be a whole number between 1 and 720');
        return { pickupWindowHours: hours };
      }
    }
  }
}
