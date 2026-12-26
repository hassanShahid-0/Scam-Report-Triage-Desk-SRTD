import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { analyticsFilter } from '../analytics/analytics-filter';
import { AnalyticsService } from '../analytics/analytics.service';
import { OfficerStatsService } from '../analytics/officer-stats.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { MANAGER_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { DepartmentsService } from '../departments/departments.service';
import { DepartmentStaffQueryDto } from './dto/user.dto';

/** The officers of one department and what they are working on (heads of it and admins). */
@ApiTags('Departments')
@ApiBearerAuth()
@Roles(...MANAGER_ROLES)
@DepartmentScoped('department')
@Controller('departments/:id')
export class DepartmentStaffController {
  constructor(
    private readonly departments: DepartmentsService,
    private readonly analytics: AnalyticsService,
    private readonly stats: OfficerStatsService,
  ) {}

  /** The same list as GET /officers, limited to this department. */
  @Get('officers')
  async officers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DepartmentStaffQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.departments.assertManaged(id, user);
    return this.stats.accounts(analyticsFilter({ departmentId: id }, user), query);
  }

  /** How the work is spread: totals of the department and everybody who has reports in it. */
  @Get('workload')
  async workload(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { name } = await this.departments.assertManaged(id, user);
    const filter = analyticsFilter({ departmentId: id }, user);
    const [[row], officers] = await Promise.all([
      this.analytics.departments(filter),
      this.stats.workers(filter, { page: 1, limit: 100 }),
    ]);
    return { department: { id, name }, totals: row, officers: officers.items };
  }
}
