import { Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { AuditCoreModule } from './audit/audit.service';
import { AccountModule } from './account/account';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { CommerceModule } from './commerce/commerce.module';
import { RbacRouteAuditor } from './common/rbac-route-auditor';
import { SecretsModule } from './common/secrets.service';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { ConfigModule } from './config/config.module';
import { ContentModule } from './content/content.module';
import { HealthController } from './health/health.controller';
import { MailModule } from './mail/mail.service';
import { NewsletterModule } from './newsletter/newsletter';
import { PrismaModule } from './prisma/prisma.service';
import { RedisModule } from './redis/redis.service';
import { AccessModule } from './roles/access.module';
import { ReportsModule } from './reports/reports';
import { ReviewsModule } from './reviews/reviews';
import { SettingsModule } from './settings/settings.module';
import { UploadsModule } from './uploads/uploads.module';

@Module({
  imports: [
    DiscoveryModule,
    ConfigModule,
    PrismaModule,
    RedisModule,
    AuditCoreModule,
    SecretsModule,
    MailModule,
    AuthModule,
    UploadsModule,
    AccessModule,
    CatalogModule,
    ContentModule,
    SettingsModule,
    CommerceModule,
    AccountModule,
    ReviewsModule,
    NewsletterModule,
    ReportsModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: throttle first, then authenticate, then authorise.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    RbacRouteAuditor,
  ],
})
export class AppModule {}
