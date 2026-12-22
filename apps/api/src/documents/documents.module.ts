import { Global, Module } from '@nestjs/common';
import { join } from 'node:path';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DOCUMENT_STORAGE, LocalDocumentStorage, S3DocumentStorage } from './document-storage';
import type { DocumentStorage } from './document-storage';

export function buildDocumentStorage(config: AppConfig): DocumentStorage {
  if (config.media.storage === 's3') {
    return new S3DocumentStorage({
      bucket: config.media.s3PrivateBucket!,
      region: config.media.awsRegion,
    });
  }
  return new LocalDocumentStorage(join(config.media.localDir, 'private'));
}

@Global()
@Module({
  providers: [
    { provide: DOCUMENT_STORAGE, inject: [APP_CONFIG], useFactory: buildDocumentStorage },
  ],
  exports: [DOCUMENT_STORAGE],
})
export class DocumentsModule {}
