import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums';
import { AuthUser } from '../common/types';
import { CreateStaffDto, StaffQueryDto, UpdateStaffDto, UpdateUserStatusDto } from './dto/user.dto';
import { StaffService } from './staff.service';
import { UsersService } from './users.service';

/** Department heads. Only admins manage them. */
@ApiTags('Heads')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('heads')
export class HeadsController {
  constructor(
    private readonly staff: StaffService,
    private readonly users: UsersService,
  ) {}

  @Post()
  create(@Body() dto: CreateStaffDto, @CurrentUser() user: AuthUser) {
    return this.staff.createHead(dto, user);
  }

  @Get()
  findAll(@Query() query: StaffQueryDto, @CurrentUser() user: AuthUser) {
    return this.users.findAll({ ...query, role: Role.HEAD }, user);
  }

  /** With the departments this head is responsible for, and what is waiting there. */
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.staff.findHead(id, user);
  }

  /** departmentIds is the complete list of departments this person heads. */
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.staff.update(id, Role.HEAD, dto, user);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.staff.setStatus(id, dto.isActive, user, Role.HEAD);
  }
}
