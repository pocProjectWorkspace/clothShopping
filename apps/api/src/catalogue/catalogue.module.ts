import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { UsersModule } from '../users/users.module';
import { AdminProductsController } from './admin-products.controller';
import { AdminProductsService } from './admin-products.service';

import { CatalogueController } from './catalogue.controller';
import { CATALOGUE_REPOSITORY } from './catalogue.repository';
import { CatalogueService } from './catalogue.service';
import { PostgresCatalogueRepository } from './postgres-catalogue.repository';

@Module({
  imports: [AuthModule, MediaModule, UsersModule],
  controllers: [CatalogueController, AdminProductsController],
  providers: [
    AdminProductsService,
    CatalogueService,
    PostgresCatalogueRepository,
    { provide: CATALOGUE_REPOSITORY, useExisting: PostgresCatalogueRepository },
  ],
  exports: [CATALOGUE_REPOSITORY, CatalogueService, PostgresCatalogueRepository],
})
export class CatalogueModule {}
