import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums';
import { MANAGER_ROLES, STAFF_ROLES, isStaff } from '../common/roles';
import { AuthUser } from '../common/types';
import { DepartmentsService } from './departments.service';
import {
  AddMemberDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
  UpdateMemberDto,
} from './dto/department.dto';

@ApiTags('Departments')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  /** Reporters get only the names for the report form. */
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return isStaff(user.role) ? this.departments.findAll(user) : this.departments.options();
  }

  @Roles(...STAFF_ROLES)
  @DepartmentScoped('department')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.departments.findOne(id, user);
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateDepartmentDto, @CurrentUser() user: AuthUser) {
    return this.departments.create(dto, user);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.departments.update(id, dto, user);
  }

  /** 409 when anything refers to the department: deactivate it instead. */
  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.departments.remove(id, user);
  }

  @Roles(Role.ADMIN)
  @Post(':id/members')
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMemberDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.departments.addMember(id, dto, user);
  }

  @Roles(...MANAGER_ROLES)
  @DepartmentScoped('department')
  @Patch(':id/members/:userId')
  updateMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.departments.updateMember(id, userId, dto, user);
  }
}
