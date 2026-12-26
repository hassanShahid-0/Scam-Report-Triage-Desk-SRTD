import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { MatchLevel, ReportStatus } from '../../common/enums';
import { toBool, toList } from '../../common/utils/query-transforms';

export class ReportQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'One status, or several separated by commas',
    example: 'SUBMITTED,UNDER_REVIEW',
  })
  @IsOptional()
  @Transform(toList)
  @IsEnum(ReportStatus, {
    each: true,
    message: `status must be one of ${Object.values(ReportStatus).join(', ')}`,
  })
  status?: ReportStatus[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  scamTypeId?: string;

  @ApiPropertyOptional({ description: 'Incident date from (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Incident date to (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Officers only' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  flagged?: boolean;

  @ApiPropertyOptional({ description: 'Officers only' })
  @IsOptional()
  @IsUUID()
  caseId?: string;

  @ApiPropertyOptional({ description: 'Officers only: reports not linked to any case' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  unlinked?: boolean;

  @ApiPropertyOptional({ description: 'Staff only' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ description: 'Staff only' })
  @IsOptional()
  @IsUUID()
  assignedOfficerId?: string;

  @ApiPropertyOptional({ description: 'Staff only: reports without an assigned officer' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  unassigned?: boolean;

  @ApiPropertyOptional({ description: 'Staff only: waiting reports that a head left to an admin' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  escalated?: boolean;

  @ApiPropertyOptional({ description: 'Staff only: an officer asked the head for a decision' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  headReview?: boolean;

  @ApiPropertyOptional({ enum: MatchLevel, description: 'Staff only' })
  @IsOptional()
  @IsEnum(MatchLevel)
  matchLevel?: MatchLevel;
}

/** GET /departments/:id/reports: the department comes from the route. */
export class DepartmentReportQueryDto extends OmitType(ReportQueryDto, ['departmentId'] as const) {}
