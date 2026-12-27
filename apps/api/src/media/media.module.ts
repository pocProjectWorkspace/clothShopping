import { Global, Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { currentKey } from '../auth/key-ring';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { UsersModule } from '../users/users.module';
import { AdminMediaController } from './admin-media.controller';
import { LocalMediaStorage } from './local-media-storage';
import { LocalMediaController } from './media.controller';
import { MEDIA_STORAGE } from './media-storage';
import type { MediaStorage } from './media-storage';
import { MediaService } from './media.service';
import { S3MediaStorage } from './s3-media-storage';

export function buildMediaStorage(config: AppConfig): MediaStorage {
  if (config.media.storage === 's3') {
    return new S3MediaStorage({
      bucket: config.media.s3Bucket!,
      region: config.media.awsRegion,
      cdnUrl: config.media.cdnUrl!,
    });
  }
  return new LocalMediaStorage({
    dir: config.media.localDir,
    apiUrl: config.publicApiUrl,
    // Local media URLs live minutes, so only the current key signs and checks them.
    secret: currentKey(config.jwt.secret),
  });
}

@Global()
@Module({
  imports: [AuthModule, UsersModule],
  controllers: [LocalMediaController, AdminMediaController],
  providers: [
    { provide: MEDIA_STORAGE, inject: [APP_CONFIG], useFactory: buildMediaStorage },
    MediaService,
  ],
  exports: [MEDIA_STORAGE, MediaService],
})
export class MediaModule {}
