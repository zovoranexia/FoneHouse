-- Database-level guards that Prisma's schema language cannot express.
-- Hand-written; keep in sync with the comments in schema.prisma.

-- ── Search: pg_trgm powers the live-search autocomplete (ILIKE '%term%') ────
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "products_search_text_trgm_idx"
  ON "products" USING GIN ("searchText" gin_trgm_ops);

-- ── Stock integrity: never oversell or go negative ─────────────────────────
ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_stock_non_negative" CHECK ("stock" >= 0),
  ADD CONSTRAINT "product_variants_reserved_non_negative" CHECK ("reservedStock" >= 0),
  ADD CONSTRAINT "product_variants_reserved_lte_stock" CHECK ("reservedStock" <= "stock"),
  ADD CONSTRAINT "product_variants_price_non_negative" CHECK ("price" >= 0);

-- Exactly one default variant per product (among live variants).
CREATE UNIQUE INDEX "product_variants_one_default_per_product"
  ON "product_variants" ("productId")
  WHERE "isDefault" = true AND "deletedAt" IS NULL;

-- ── Catalog ────────────────────────────────────────────────────────────────
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "products"
  ADD CONSTRAINT "products_rating_range" CHECK ("ratingAvg" BETWEEN 0 AND 5);

-- ── Cart ───────────────────────────────────────────────────────────────────
ALTER TABLE "cart_items"
  ADD CONSTRAINT "cart_items_quantity_positive" CHECK ("quantity" > 0);

-- A cart belongs to a user OR a guest token, never neither.
ALTER TABLE "carts"
  ADD CONSTRAINT "carts_has_owner" CHECK ("userId" IS NOT NULL OR "guestToken" IS NOT NULL);

-- ── Orders & payments ──────────────────────────────────────────────────────
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_non_negative"
    CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "shippingTotal" >= 0 AND "taxTotal" >= 0 AND "total" >= 0),
  ADD CONSTRAINT "orders_delivery_has_address"
    CHECK ("fulfillmentMethod" <> 'DELIVERY' OR "shippingAddress" IS NOT NULL);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "order_items_prices_non_negative" CHECK ("unitPrice" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "payment_transactions"
  ADD CONSTRAINT "payment_transactions_amount_positive" CHECK ("amount" > 0);

-- Only one payment attempt per order may be awaiting a decision or approved at a time.
CREATE UNIQUE INDEX "payment_transactions_one_open_per_order"
  ON "payment_transactions" ("orderId")
  WHERE "status" IN ('PENDING', 'PROOF_SUBMITTED', 'APPROVED');

-- ── Promotions ─────────────────────────────────────────────────────────────
ALTER TABLE "flash_sales"
  ADD CONSTRAINT "flash_sales_window_valid" CHECK ("endsAt" > "startsAt");

ALTER TABLE "flash_sale_products"
  ADD CONSTRAINT "flash_sale_products_discount_valid"
    CHECK ("discountValue" > 0 AND ("discountType" <> 'PERCENTAGE' OR "discountValue" <= 100));

ALTER TABLE "coupons"
  ADD CONSTRAINT "coupons_discount_valid"
    CHECK ("discountValue" > 0 AND ("discountType" <> 'PERCENTAGE' OR "discountValue" <= 100));
