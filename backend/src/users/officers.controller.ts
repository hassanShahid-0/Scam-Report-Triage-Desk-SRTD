import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { analyticsFilter } from '../analytics/analytics-filter';
import { PerformanceQueryDto } from '../analytics/dto/analytics-query.dto';
import { OfficerStatsService } from '../analytics/officer-stats.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums';
import { MANAGER_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { CreateStaffDto, StaffQueryDto, UpdateStaffDto, UpdateUserStatusDto } from './dto/user.dto';
import { StaffService } from './staff.service';

/** Case officers. Heads manage the ones in their departments; admins oversee all of them. */
@ApiTags('Officers')
@ApiBearerAuth()
@Roles(...MANAGER_ROLES)
@Controller('officers')
export class OfficersController {
  constructor(
    private readonly staff: StaffService,
    private readonly stats: OfficerStatsService,
  ) {}

  /** Only heads create officers, and only for departments they head. */
  @Roles(Role.HEAD)
  @Post()
  create(@Body() dto: CreateStaffDto, @CurrentUser() user: AuthUser) {
    return this.staff.createOfficer(dto, user);
  }

  /** Accounts with their departments, workload and results. */
  @Get()
  findAll(@Query() query: StaffQueryDto, @CurrentUser() user: AuthUser) {
    return this.stats.accounts(analyticsFilter({ departmentId: query.departmentId }, user), query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.staff.findOne(id, Role.OFFICER, user);
  }

  /** The numbers count the departments that the viewer supervises. Officers may read only their own. */
  @Roles(...STAFF_ROLES)
  @Get(':id/performance')
  async performance(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PerformanceQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const filter = analyticsFilter({ ...query, officerId: id }, user);
    const { fullName, isActive } = await this.staff.findOfficerFor(user, id);
    return { officer: { id, fullName, isActive }, ...(await this.stats.one(id, filter)) };
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.staff.update(id, Role.OFFICER, dto, user);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.staff.setStatus(id, dto.isActive, user, Role.OFFICER);
  }
}
