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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateActionDto } from '../actions/dto/action.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { DEPARTMENT_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { CasesService } from './cases.service';
import { CaseQueryDto, CreateCaseDto, LinkReportDto, UpdateCaseDto } from './dto/case.dto';

/**
 * Officers and heads work on the cases of their departments, admins only read them.
 * A reporter gets 403 before any handler runs.
 */
@ApiTags('Cases')
@ApiBearerAuth()
@Roles(...DEPARTMENT_ROLES)
@Controller('cases')
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Post()
  create(@Body() dto: CreateCaseDto, @CurrentUser() user: AuthUser) {
    return this.cases.create(dto, user);
  }

  @Roles(...STAFF_ROLES)
  @Get()
  findAll(@Query() query: CaseQueryDto, @CurrentUser() user: AuthUser) {
    return this.cases.findAll(query, user);
  }

  @Roles(...STAFF_ROLES)
  @DepartmentScoped('case')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.cases.findOne(id, user);
  }

  @DepartmentScoped('case')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cases.update(id, dto, user);
  }

  @DepartmentScoped('case')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.cases.remove(id, user);
  }

  @DepartmentScoped('case')
  @Post(':id/reports')
  @HttpCode(HttpStatus.OK)
  link(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cases.linkReport(id, dto.reportId, user);
  }

  @DepartmentScoped('case')
  @Delete(':id/reports/:reportId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unlink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.cases.unlinkReport(id, reportId, user);
  }

  @DepartmentScoped('case')
  @Post(':id/actions')
  addAction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateActionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cases.addAction(id, dto, user);
  }
}
