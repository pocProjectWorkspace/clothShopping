import { Module } from '@nestjs/common';

import { MediaModule } from '../media/media.module';
import { CatalogueSyncPublisher } from './catalogue-sync.publisher';
import { CatalogueSyncService } from './catalogue-sync.service';
import { SyncController } from './sync.controller';

@Module({
  imports: [MediaModule],
  controllers: [SyncController],
  providers: [CatalogueSyncService, CatalogueSyncPublisher],
  exports: [CatalogueSyncService],
})
export class SyncModule {}
