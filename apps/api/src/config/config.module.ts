import { Global, Module } from '@nestjs/common';

import { APP_CONFIG, loadConfig } from './config';

/** Global typed configuration. Module creation fails when the environment is invalid. */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
