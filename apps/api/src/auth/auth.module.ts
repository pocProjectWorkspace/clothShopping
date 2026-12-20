import { Module } from '@nestjs/common';

import { SmsModule } from '../sms/sms.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { RolesGuard } from './roles.guard';
import { SessionService } from './session.service';
import { TotpController } from './totp.controller';
import { TotpService } from './totp.service';

@Module({
  imports: [SmsModule, UsersModule],
  controllers: [AuthController, TotpController],
  providers: [
    OtpService,
    AuthService,
    SessionService,
    TotpService,
    AuthGuard,
    RolesGuard,
    AuthController,
  ],
  exports: [AuthService, SessionService, TotpService, AuthGuard, RolesGuard],
})
export class AuthModule {}
