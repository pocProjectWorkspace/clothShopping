import { Module } from '@nestjs/common';

import { FulfilmentModule } from '../fulfilment/fulfilment.module';
import { OrdersModule } from '../orders/orders.module';
import { PaymentsModule } from '../payments/payments.module';
import { SmsModule } from '../sms/sms.module';
import { UsersModule } from '../users/users.module';
import { DevController } from './dev.controller';

@Module({
  imports: [FulfilmentModule, OrdersModule, PaymentsModule, SmsModule, UsersModule],
  controllers: [DevController],
})
export class DevModule {}
