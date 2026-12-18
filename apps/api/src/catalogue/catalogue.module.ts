import { Module } from '@nestjs/common';

import { CatalogueController } from './catalogue.controller';
import { CATALOGUE_REPOSITORY } from './catalogue.repository';
import { CatalogueService } from './catalogue.service';
import { DemoCatalogueRepository } from './demo-catalogue.repository';

@Module({
  controllers: [CatalogueController],
  providers: [
    CatalogueService,
    { provide: CATALOGUE_REPOSITORY, useClass: DemoCatalogueRepository },
  ],
  exports: [CATALOGUE_REPOSITORY],
})
export class CatalogueModule {}
