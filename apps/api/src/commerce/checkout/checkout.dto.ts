import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { FULFILLMENT_METHODS, LOCALES, PAYMENT_METHODS, TL_MUNICIPALITIES } from '@fonehaus/shared';
import { PHONE_RULE } from '../../auth/auth.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MUNICIPALITY_CODES = TL_MUNICIPALITIES.map((m) => m.code);

export class CustomerDto {
  @ApiProperty({ example: 'Maria Soares' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+670 7700 0000' })
  @Transform(trim)
  @Matches(PHONE_RULE, { message: 'phone must be a valid phone number' })
  phone!: string;
}

export class ShippingAddressDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @ApiProperty()
  @Transform(trim)
  @Matches(PHONE_RULE, { message: 'phone must be a valid phone number' })
  phone!: string;

  @ApiProperty({ enum: MUNICIPALITY_CODES, example: 'TL-DI' })
  @IsIn(MUNICIPALITY_CODES)
  municipality!: string;

  @ApiPropertyOptional({ description: 'Administrative post' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  administrativePost?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  suco?: string;

  @ApiProperty({ example: 'Rua de Caicoli 12, Bairro Pite' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  addressLine!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  landmark?: string;
}

export class QuoteDto {
  @ApiProperty({ enum: FULFILLMENT_METHODS })
  @IsIn(FULFILLMENT_METHODS as readonly string[])
  fulfillmentMethod!: 'DELIVERY' | 'OFFICE_PICKUP';

  @ApiPropertyOptional({ enum: MUNICIPALITY_CODES, description: 'Required for DELIVERY' })
  @ValidateIf((o: QuoteDto) => o.fulfillmentMethod === 'DELIVERY')
  @IsIn(MUNICIPALITY_CODES)
  municipality?: string;
}

export class CheckoutDto {
  @ApiProperty({ type: CustomerDto })
  @ValidateNested()
  @Type(() => CustomerDto)
  customer!: CustomerDto;

  @ApiProperty({ enum: FULFILLMENT_METHODS })
  @IsIn(FULFILLMENT_METHODS as readonly string[])
  fulfillmentMethod!: 'DELIVERY' | 'OFFICE_PICKUP';

  @ApiPropertyOptional({ type: ShippingAddressDto, description: 'Required for DELIVERY, ignored for OFFICE_PICKUP' })
  @ValidateIf((o: CheckoutDto) => o.fulfillmentMethod === 'DELIVERY')
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress?: ShippingAddressDto;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS as readonly string[])
  paymentMethod!: (typeof PAYMENT_METHODS)[number];

  @ApiPropertyOptional({ description: 'Defaults to the coupon applied to the cart' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  customerNote?: string;

  @ApiPropertyOptional({ enum: LOCALES, description: 'Language for e-mails (defaults to the request language)' })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;
}
