import { Module } from '@nestjs/common';
import { AcademyConfigModule } from '../academy-config/academy-config.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [AcademyConfigModule, MembershipsModule],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
