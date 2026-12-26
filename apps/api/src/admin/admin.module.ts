import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { SmsModule } from '../sms/sms.module';
import { UsersModule } from '../users/users.module';
import { AdminController } from './admin.controller';
import { AuditController } from './audit.controller';
import { AuditLogService } from './audit-log.service';
import { StaffService } from './staff.service';

@Module({
  imports: [AuthModule, SmsModule, UsersModule],
  controllers: [AdminController, AuditController],
  providers: [StaffService, AuditLogService],
})
export class AdminModule {}
