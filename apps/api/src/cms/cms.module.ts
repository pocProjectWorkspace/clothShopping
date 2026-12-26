import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { UsersModule } from '../users/users.module';
import { AdminCmsController } from './admin-cms.controller';
import { CmsService } from './cms.service';
import { HomeController } from './home.controller';

@Module({
  imports: [AuthModule, CatalogueModule, UsersModule],
  controllers: [HomeController, AdminCmsController],
  providers: [CmsService],
})
export class CmsModule {}
