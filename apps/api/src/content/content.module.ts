import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { AdminAnnouncementsController, AnnouncementsService, PublicAnnouncementsController } from './announcements/announcements';
import { AdminFlashSalesController, FlashSalesService, PublicFlashSalesController } from './flash-sales/flash-sales';
import { AdminHeroController, HeroService, PublicHeroController } from './hero/hero';

/** Marketing content: hero slider, flash sales and announcements. Depends on Catalog for pricing and product cards. */
@Module({
  imports: [CatalogModule],
  controllers: [PublicHeroController, AdminHeroController, PublicFlashSalesController, AdminFlashSalesController, PublicAnnouncementsController, AdminAnnouncementsController],
  providers: [HeroService, FlashSalesService, AnnouncementsService],
})
export class ContentModule {}
