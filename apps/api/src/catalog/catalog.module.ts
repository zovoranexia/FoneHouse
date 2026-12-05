import { Module } from '@nestjs/common';
import { AdminBrandsController, BrandsService, PublicBrandsController } from './brands/brands';
import { CatalogCacheService } from './catalog-cache.service';
import { AdminCategoriesController, PublicCategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { PricingService } from './pricing.service';
import { StockService } from './stock.service';
import { InventoryService } from './products/inventory.service';
import { ProductsAdminService } from './products/products-admin.service';
import { ProductsPublicService } from './products/products-public.service';
import { AdminInventoryController, AdminProductsController, PublicProductsController } from './products/products.controller';

@Module({
  controllers: [
    PublicCategoriesController,
    AdminCategoriesController,
    PublicBrandsController,
    AdminBrandsController,
    PublicProductsController,
    AdminProductsController,
    AdminInventoryController,
  ],
  providers: [CatalogCacheService, PricingService, StockService, CategoriesService, BrandsService, ProductsPublicService, ProductsAdminService, InventoryService],
  // Exported for the content module (flash-sale pages) and, in Phase 3, cart/checkout.
  exports: [CatalogCacheService, PricingService, StockService, ProductsPublicService],
})
export class CatalogModule {}
