import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums';
import { MANAGER_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { CreateStaffDto, OfficerQueryDto, UpdateUserStatusDto, UserQueryDto } from './dto/user.dto';
import { StaffService } from './staff.service';
import { UsersService } from './users.service';

/**
 * All accounts. Reporters register themselves; admins are created only by the seed:admin script.
 * Officers and heads also have their own routes, /officers and /heads, with the same rules.
 */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly staff: StaffService,
  ) {}

  @Roles(...MANAGER_ROLES)
  @Get()
  findAll(@Query() query: UserQueryDto, @CurrentUser() user: AuthUser) {
    return this.users.findAll(query, user);
  }

  /** For the "assigned officer" lists on cases and reports. */
  @Roles(...STAFF_ROLES)
  @Get('officers')
  officers(@Query() query: OfficerQueryDto, @CurrentUser() user: AuthUser) {
    return this.users.listOfficers(user, query.departmentId);
  }

  @Roles(Role.HEAD)
  @Post('officers')
  createOfficer(@Body() dto: CreateStaffDto, @CurrentUser() user: AuthUser) {
    return this.staff.createOfficer(dto, user);
  }

  @Roles(Role.ADMIN)
  @Post('heads')
  createHead(@Body() dto: CreateStaffDto, @CurrentUser() user: AuthUser) {
    return this.staff.createHead(dto, user);
  }

  @Roles(Role.ADMIN)
  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.staff.setStatus(id, dto.isActive, user);
  }
}
