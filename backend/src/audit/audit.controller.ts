import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { AuditService } from './audit.service';
import { AuditQueryDto } from './dto/audit-query.dto';

/** Read-only by design: there is no create, update or delete route for audit entries. */
@ApiTags('Audit')
@ApiBearerAuth()
@Roles(...STAFF_ROLES)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** Officers and heads see their departments; admins see everything. */
  @Get()
  findAll(@Query() query: AuditQueryDto, @CurrentUser() user: AuthUser) {
    return this.audit.findAll(query, user);
  }
}
