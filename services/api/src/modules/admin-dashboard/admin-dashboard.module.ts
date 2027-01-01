import { Module } from '@nestjs/common';
import { AcademyConfigModule } from '../academy-config/academy-config.module';
import { LiveClassesModule } from '../live-classes/live-classes.module';
import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardService } from './admin-dashboard.service';

@Module({
  imports: [AcademyConfigModule, LiveClassesModule],
  controllers: [AdminDashboardController],
  providers: [AdminDashboardService],
})
export class AdminDashboardModule {}
