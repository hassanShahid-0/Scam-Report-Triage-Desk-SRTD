import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Staff get analytics for the departments they can see, reporters get their own summary. */
  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.dashboard.summary(user);
  }

  @Roles(...STAFF_ROLES)
  @Get('hotspots')
  @ApiQuery({ name: 'minReports', required: false })
  @ApiQuery({ name: 'weeks', required: false })
  hotspots(
    @Query('minReports', new DefaultValuePipe(3), ParseIntPipe) minReports: number,
    @Query('weeks', new DefaultValuePipe(8), ParseIntPipe) weeks: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dashboard.hotspots(
      user,
      Math.min(Math.max(minReports, 2), 50),
      Math.min(Math.max(weeks, 1), 52),
    );
  }
}
