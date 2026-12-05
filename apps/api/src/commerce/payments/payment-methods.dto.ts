import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, Max, Min } from 'class-validator';
import { LocalizedField } from '../../common/dto/localized.decorator';

export class UpdatePaymentMethodDto {
  @ApiPropertyOptional({ description: 'Customers only see enabled methods whose configuration is complete' })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ enum: ['MANUAL', 'API'], description: 'T-Pay / Mosan: customer pays and uploads proof (MANUAL) or the gateway calls our webhook (API)' })
  @IsOptional()
  @IsIn(['MANUAL', 'API'])
  integrationMode?: 'MANUAL' | 'API';

  @ApiPropertyOptional({ enum: ['SANDBOX', 'LIVE'] })
  @IsOptional()
  @IsIn(['SANDBOX', 'LIVE'])
  environment?: 'SANDBOX' | 'LIVE';

  @LocalizedField({ required: false, maxLength: 60 })
  displayName?: Record<string, string>;

  @LocalizedField({ maxLength: 800 })
  instructions?: Record<string, string>;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Non-secret settings. BANK_TRANSFER: { accounts: [{ bankName, accountName, accountNumber, branch? }], referenceHint? }. TPAY/MOSAN: { merchantNumber, merchantName, qrImageUrl?, apiBaseUrl? }. PAYPAL: { clientId, currency, brandName? }. CASH_AT_OFFICE: { pickupWindowHours }.',
  })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string', nullable: true },
    description: 'Write-only credentials. PAYPAL: clientSecret, webhookId. TPAY/MOSAN: webhookSecret, apiKey. A key set to null is removed; omitted keys are kept. Never returned by the API.',
  })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, string | null>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minAmount?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  maxAmount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  sortOrder?: number;
}
