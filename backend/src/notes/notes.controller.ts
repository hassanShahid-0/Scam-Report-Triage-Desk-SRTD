import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { DEPARTMENT_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { CreateNoteDto } from './dto/note.dto';
import { NotesService } from './notes.service';

/** Newest note first. A reporter gets 403 on every route. */
@ApiTags('Internal notes')
@ApiBearerAuth()
@Roles(...DEPARTMENT_ROLES)
@Controller()
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Roles(...STAFF_ROLES)
  @DepartmentScoped('report')
  @Get('reports/:id/notes')
  ofReport(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.notes.ofReport(id, user);
  }

  @DepartmentScoped('report')
  @Post('reports/:id/notes')
  addToReport(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateNoteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notes.addToReport(id, dto.body, user);
  }

  @Roles(...STAFF_ROLES)
  @DepartmentScoped('case')
  @Get('cases/:id/notes')
  ofCase(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.notes.ofCase(id, user);
  }

  @DepartmentScoped('case')
  @Post('cases/:id/notes')
  addToCase(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateNoteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notes.addToCase(id, dto.body, user);
  }
}
