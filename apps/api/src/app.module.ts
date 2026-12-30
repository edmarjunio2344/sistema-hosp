import { Inject, Module, OnApplicationBootstrap } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from './database/database.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DemandsModule } from './modules/demands/demands.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { SearchModule } from './modules/search/search.module';
import { DossierModule } from './modules/dossier/dossier.module';
import { TrainingsModule } from './modules/trainings/trainings.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ExtensionModule } from './modules/extension/extension.module';
import { QualityModule } from './modules/quality/quality.module';
import { ProcessMappingModule } from './modules/quality/process-mapping.module';
import { QualityDocumentsModule } from './modules/quality/quality-documents.module';
import { OmbudsmanModule } from './modules/quality/ombudsman.module';
import { StrategyModule } from './modules/strategy/strategy.module';
import { AccreditationModule } from './modules/accreditation/accreditation.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { SeedService } from './database/seed.service';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { AuditContextInterceptor } from './common/audit-context.interceptor';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 180,
      },
    ]),
    DatabaseModule,
    AuditModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    DemandsModule,
    AttachmentsModule,
    SearchModule,
    DossierModule,
    TrainingsModule,
    ReportsModule,
    ExtensionModule,
    QualityModule,
    ProcessMappingModule,
    QualityDocumentsModule,
    OmbudsmanModule,
    StrategyModule,
    AccreditationModule,
    TasksModule,
  ],
  providers: [
    SeedService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditContextInterceptor,
    },
  ],
})
export class AppModule implements OnApplicationBootstrap {
  constructor(@Inject(SeedService) private readonly seedService: SeedService) {}

  async onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'test' && process.env.AUTO_SEED !== 'false') {
      await this.seedService.seedIfEmpty();
    }
  }
}
