import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CasesService } from '../cases/cases.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepartmentScoped } from '../common/decorators/department-scoped.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { DEPARTMENT_ROLES, STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { ActionsService } from './actions.service';
import { ActionQueryDto, UpdateActionDto } from './dto/action.dto';

@ApiTags('Actions')
@ApiBearerAuth()
@Roles(...DEPARTMENT_ROLES)
@Controller('actions')
export class ActionsController {
  constructor(
    private readonly cases: CasesService,
    private readonly actions: ActionsService,
  ) {}

  @Roles(...STAFF_ROLES)
  @Get()
  findAll(@Query() query: ActionQueryDto, @CurrentUser() user: AuthUser) {
    return this.actions.findAll(query, user);
  }

  @DepartmentScoped('action')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateActionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cases.updateAction(id, dto, user);
  }
}
