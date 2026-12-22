import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module';
import { SmsModule } from '../sms/sms.module';
import { DevController } from './dev.controller';

@Module({ imports: [PaymentsModule, SmsModule], controllers: [DevController] })
export class DevModule {}
