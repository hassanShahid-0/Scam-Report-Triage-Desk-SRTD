import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { IndicatorQueryDto, UpdateIndicatorDto } from './dto/indicator.dto';
import { IntelligenceService } from './intelligence.service';

/** Scam intelligence, for staff only. A reporter gets 403 on every route. */
@ApiTags('Scam intelligence')
@ApiBearerAuth()
@Roles(...STAFF_ROLES)
@Controller('indicators')
export class IndicatorsController {
  constructor(private readonly intelligence: IntelligenceService) {}

  @Get()
  findAll(@Query() query: IndicatorQueryDto, @CurrentUser() user: AuthUser) {
    return this.intelligence.findAll(query, user);
  }

  /** Indicators in three or more reports. Must stay above ":id". */
  @Get('repeated')
  findRepeated(@Query() query: IndicatorQueryDto, @CurrentUser() user: AuthUser) {
    return this.intelligence.findRepeated(query, user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.intelligence.findOne(id, user);
  }

  @Get(':id/reports')
  reports(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.intelligence.reportsOf(id, query, user);
  }

  @Get(':id/cases')
  cases(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.intelligence.casesOf(id, query, user);
  }

  @Patch(':id')
  setRisk(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIndicatorDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.intelligence.setRisk(id, dto.riskLevel, user);
  }
}
