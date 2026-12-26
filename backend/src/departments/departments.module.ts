import { Module } from '@nestjs/common';
import { RecordAccessService } from './record-access.service';
import { DepartmentScopeService } from './department-scope.service';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';
import { MembershipService } from './membership.service';

@Module({
  controllers: [DepartmentsController],
  providers: [DepartmentsService, MembershipService, DepartmentScopeService, RecordAccessService],
  exports: [DepartmentsService, MembershipService, DepartmentScopeService, RecordAccessService],
})
export class DepartmentsModule {}
