import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SettingsModule } from '../settings/settings.module';
import { CartController } from './cart/cart.controller';
import { CartService } from './cart/cart.service';
import { CheckoutController } from './checkout/checkout.controller';
import { CheckoutService } from './checkout/checkout.service';
import { AdminCouponsController } from './coupons/coupons.controller';
import { CouponsService } from './coupons/coupons.service';
import { OrderPricingService } from './order-pricing.service';
import { DocumentsService } from './orders/documents.service';
import { OrderAccessService } from './orders/order-access.service';
import { OrderExpiryService } from './orders/order-expiry.service';
import { OrderLifecycleService } from './orders/order-lifecycle.service';
import { OrderViewService } from './orders/order-view.service';
import { AccountOrdersController, AdminOrdersController, DocumentsController, PublicOrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { PaymentConfigService } from './payments/payment-config.service';
import { AdminPaymentMethodsController, PaymentsController } from './payments/payments.controller';
import { PaymentsService } from './payments/payments.service';
import { PayPalService } from './payments/paypal.service';
import { AdminShippingController, PublicShippingController, ShippingService } from './shipping/shipping';

/**
 * Selling: cart → checkout → orders → payments, plus coupons and delivery rates.
 *
 *   CartService            guest/user carts
 *   OrderPricingService    the one place order money is computed (flash prices, coupon, delivery, tax)
 *   CheckoutService        cart → order in one transaction (reserve stock, fix prices, redeem coupon)
 *   OrderLifecycleService  the order state machine (payment review, fulfilment, cancel, expiry)
 *   PaymentConfigService   per-method configuration + encrypted credentials
 *   PaymentsService        PayPal + signed wallet callbacks (idempotent)
 */
@Module({
  imports: [CatalogModule, SettingsModule],
  controllers: [
    CartController,
    CheckoutController,
    PublicOrdersController,
    DocumentsController,
    AccountOrdersController,
    AdminOrdersController,
    PaymentsController,
    AdminPaymentMethodsController,
    AdminCouponsController,
    PublicShippingController,
    AdminShippingController,
  ],
  providers: [
    CartService,
    CheckoutService,
    CouponsService,
    ShippingService,
    OrderPricingService,
    OrderAccessService,
    OrderLifecycleService,
    OrderViewService,
    OrdersService,
    OrderExpiryService,
    DocumentsService,
    PaymentConfigService,
    PaymentsService,
    PayPalService,
  ],
  exports: [OrderLifecycleService, OrderPricingService],
})
export class CommerceModule {}
