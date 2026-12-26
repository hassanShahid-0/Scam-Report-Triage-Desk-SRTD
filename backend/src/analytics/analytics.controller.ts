import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { MANAGER_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { analyticsFilter } from './analytics-filter';
import { AnalyticsService } from './analytics.service';
import {
  AnalyticsQueryDto,
  OfficerAnalyticsQueryDto,
  RepeatedDetailsQueryDto,
} from './dto/analytics-query.dto';
import { OfficerStatsService } from './officer-stats.service';

/**
 * Statistics for charts. Admins see all departments, heads the ones they head. Officers see only the
 * totals of their departments: nothing about colleagues and no comparison between departments.
 */
@ApiTags('Analytics')
@ApiBearerAuth()
@Roles(...STAFF_ROLES)
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly officerStats: OfficerStatsService,
  ) {}

  /** Totals, status, departments, scam types, and submitted/closed reports per week or month. */
  @Get('reports')
  reports(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthUser) {
    return this.analytics.reports(analyticsFilter(query, user), query.period);
  }

  @Get('cases')
  cases(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthUser) {
    return this.analytics.cases(analyticsFilter(query, user), query.period);
  }

  @Roles(...MANAGER_ROLES)
  @Get('departments')
  departments(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthUser) {
    return this.analytics.departments(analyticsFilter(query, user));
  }

  /** Workload and results per officer. */
  @Roles(...MANAGER_ROLES)
  @Get('officers')
  officers(@Query() query: OfficerAnalyticsQueryDto, @CurrentUser() user: AuthUser) {
    return this.officerStats.workers(analyticsFilter(query, user), query);
  }

  /** The most frequently repeated phone numbers, accounts, websites and other details. */
  @Get('indicators')
  indicators(@Query() query: RepeatedDetailsQueryDto, @CurrentUser() user: AuthUser) {
    return this.analytics.indicators(analyticsFilter(query, user), query.limit);
  }

  @Get('losses')
  losses(@Query() query: AnalyticsQueryDto, @CurrentUser() user: AuthUser) {
    return this.analytics.losses(analyticsFilter(query, user));
  }
}
