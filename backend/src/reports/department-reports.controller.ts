import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { DepartmentsService } from '../departments/departments.service';
import { DepartmentReportQueryDto } from './dto/report-query.dto';
import { ReportsService } from './reports.service';

@ApiTags('Departments')
@ApiBearerAuth()
@Roles(...STAFF_ROLES)
@DepartmentScoped('department')
@Controller('departments/:id/reports')
export class DepartmentReportsController {
  constructor(
    private readonly departments: DepartmentsService,
    private readonly reports: ReportsService,
  ) {}

  /**
   * GET /reports with this department as the filter, so the same rule decides who sees what: heads and
   * admins every report of the department, officers only the ones they work on.
   */
  @Get()
  async findAll(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DepartmentReportQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.departments.assertExists(id);
    return this.reports.findAll({ ...query, departmentId: id }, user);
  }
}
