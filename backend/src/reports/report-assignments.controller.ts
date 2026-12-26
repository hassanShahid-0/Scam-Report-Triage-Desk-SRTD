import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums';
import { DEPARTMENT_ROLES, MANAGER_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import {
  AnswerReviewDto,
  AssignReportDto,
  EscalateReportDto,
  MoveReportDto,
} from './dto/assignment.dto';
import { ReportAssignmentsService } from './report-assignments.service';

@ApiTags('Report assignments')
@ApiBearerAuth()
@DepartmentScoped('report')
@Controller('reports/:id')
export class ReportAssignmentsController {
  constructor(private readonly assignments: ReportAssignmentsService) {}

  @Roles(...STAFF_ROLES)
  @Get('assignments')
  history(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.assignments.history(id, user);
  }

  @Roles(...MANAGER_ROLES)
  @Post('assignments')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.assign(id, dto, user);
  }

  /** The same operation as POST /assignments. */
  @Roles(...MANAGER_ROLES)
  @Patch('assign')
  assignOfficer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.assign(id, dto, user);
  }

  /** A head hands a waiting report to an admin. */
  @Roles(Role.HEAD)
  @Patch('escalate')
  escalate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EscalateReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.escalate(id, dto, user);
  }

  /** An officer asks the head of the department for a decision. */
  @Roles(...DEPARTMENT_ROLES)
  @Post('head-review')
  askHead(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EscalateReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.askHead(id, dto, user);
  }

  @Roles(...MANAGER_ROLES)
  @Patch('head-review')
  answerOfficer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnswerReviewDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.answerOfficer(id, dto, user);
  }

  @Roles(...MANAGER_ROLES)
  @Patch('department')
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveReportDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assignments.moveToDepartment(id, dto, user);
  }
}
