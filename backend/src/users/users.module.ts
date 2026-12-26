import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsModule } from '../analytics/analytics.module';
import { PasswordService } from '../common/security/password.service';
import { DepartmentsModule } from '../departments/departments.module';
import { DepartmentStaffController } from './department-staff.controller';
import { HeadsController } from './heads.controller';
import { OfficersController } from './officers.controller';
import { StaffService } from './staff.service';
import { User } from './user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), DepartmentsModule, AnalyticsModule],
  controllers: [UsersController, OfficersController, HeadsController, DepartmentStaffController],
  providers: [UsersService, StaffService, PasswordService],
  exports: [UsersService, PasswordService, TypeOrmModule],
})
export class UsersModule {}
