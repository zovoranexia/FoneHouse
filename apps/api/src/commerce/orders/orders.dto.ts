import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { FULFILLMENT_METHODS, ORDER_STATUSES, PAYMENT_METHODS } from '@fonehaus/shared';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
type Status = (typeof ORDER_STATUSES)[number];

export class TrackOrderDto {
  @ApiProperty({ example: 'VNV-261124-7K2QX' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^VNV-\d{6}-[A-Z0-9]{5}$/, { message: 'orderNumber looks like VNV-261124-7K2QX' })
  orderNumber!: string;

  @ApiProperty({ description: 'The e-mail address or phone number used at checkout' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(254)
  contact!: string;
}

/** multipart/form-data fields that accompany the receipt file. */
export class PaymentProofBody {
  @ApiPropertyOptional({ description: 'E-mail or phone used at checkout. Not needed when signed in as the order owner.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  contact?: string;

  @ApiProperty({ description: 'Bank transfer reference or wallet transaction ID', example: 'TRX-20261124-0042' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  reference!: string;

  @ApiPropertyOptional({ description: 'Name on the paying account' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  payerName?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class StaffCancelDto {
  @ApiProperty({ example: 'Customer requested cancellation' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class RejectPaymentDto {
  @ApiProperty({ description: 'Shown to the customer in the e-mail', example: 'The transferred amount does not match the order total' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class CashPaymentDto {
  @ApiPropertyOptional({ description: 'Amount received; must equal the order total when given' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  receivedAmount?: number;

  @ApiPropertyOptional({ description: 'Cashier note / till receipt number' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  note?: string;
}

export class FulfillmentDto {
  @ApiProperty({ enum: ['PROCESSING', 'SHIPPED', 'READY_FOR_PICKUP', 'COMPLETED'] })
  @IsIn(['PROCESSING', 'SHIPPED', 'READY_FOR_PICKUP', 'COMPLETED'])
  status!: 'PROCESSING' | 'SHIPPED' | 'READY_FOR_PICKUP' | 'COMPLETED';

  @ApiPropertyOptional({ description: 'SHIPPED only' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  carrier?: string;

  @ApiPropertyOptional({ description: 'SHIPPED only' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  trackingNumber?: string;

  @ApiPropertyOptional({ description: 'Visible to the customer on the order timeline' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class InternalNoteDto {
  @ApiProperty({ nullable: true, description: 'Staff-only note; null clears it' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  internalNote!: string | null;
}

export class CustomerOrderListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES as readonly string[])
  status?: Status;
}

export class AdminOrderListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ORDER_STATUSES, description: 'PAYMENT_UNDER_REVIEW = the finance review queue' })
  @IsOptional()
  @IsIn(ORDER_STATUSES as readonly string[])
  status?: Status;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS as readonly string[])
  paymentMethod?: (typeof PAYMENT_METHODS)[number];

  @ApiPropertyOptional({ enum: FULFILLMENT_METHODS })
  @IsOptional()
  @IsIn(FULFILLMENT_METHODS as readonly string[])
  fulfillmentMethod?: (typeof FULFILLMENT_METHODS)[number];

  @ApiPropertyOptional({ description: 'Order number, customer name, e-mail or phone' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: 'ISO date, inclusive' })
  @IsOptional()
  @Type(() => Date)
  from?: Date;

  @ApiPropertyOptional({ description: 'ISO date, exclusive' })
  @IsOptional()
  @Type(() => Date)
  to?: Date;
}
