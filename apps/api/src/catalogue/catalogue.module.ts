import { Module } from '@nestjs/common';

import { CatalogueController } from './catalogue.controller';
import { CATALOGUE_REPOSITORY } from './catalogue.repository';
import { CatalogueService } from './catalogue.service';
import { PostgresCatalogueRepository } from './postgres-catalogue.repository';

@Module({
  controllers: [CatalogueController],
  providers: [
    CatalogueService,
    PostgresCatalogueRepository,
    { provide: CATALOGUE_REPOSITORY, useExisting: PostgresCatalogueRepository },
  ],
  exports: [CATALOGUE_REPOSITORY, CatalogueService, PostgresCatalogueRepository],
})
export class CatalogueModule {}
