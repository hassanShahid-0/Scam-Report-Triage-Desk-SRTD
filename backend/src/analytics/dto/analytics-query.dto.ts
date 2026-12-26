import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { CaseSeverity, CaseStatus, ReportStatus } from '../../common/enums';
import { toList } from '../../common/utils/query-transforms';

export enum AnalyticsPeriod {
  WEEK = 'WEEK',
  MONTH = 'MONTH',
}

const oneOf = (field: string, values: object) =>
  `${field} must be one of ${Object.values(values).join(', ')}`;
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** The filters of the analytics screen. Every endpoint accepts all of them. */
export class AnalyticsQueryDto {
  @ApiPropertyOptional({ description: 'First day (YYYY-MM-DD)', example: '2026-01-01' })
  @IsOptional()
  @Matches(DATE_FORMAT, { message: 'from must be a date like 2026-01-31' })
  @IsISO8601({ strict: true }, { message: 'from must be a date that exists' })
  from?: string;

  @ApiPropertyOptional({ description: 'Last day, included (YYYY-MM-DD)', example: '2026-12-31' })
  @IsOptional()
  @Matches(DATE_FORMAT, { message: 'to must be a date like 2026-01-31' })
  @IsISO8601({ strict: true }, { message: 'to must be a date that exists' })
  to?: string;

  @ApiPropertyOptional({ description: 'Heads and officers: one of their own departments' })
  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid id' })
  departmentId?: string;

  @ApiPropertyOptional({ description: 'For cases: cases that contain a report of this type' })
  @IsOptional()
  @IsUUID('4', { message: 'scamTypeId must be a valid id' })
  scamTypeId?: string;

  @ApiPropertyOptional({ description: 'Officers may only choose themselves' })
  @IsOptional()
  @IsUUID('4', { message: 'officerId must be a valid id' })
  officerId?: string;

  @ApiPropertyOptional({
    description: 'One or several, separated by commas',
    example: 'SUBMITTED,UNDER_REVIEW',
  })
  @IsOptional()
  @Transform(toList)
  @IsEnum(ReportStatus, { each: true, message: oneOf('reportStatus', ReportStatus) })
  reportStatus?: ReportStatus[];

  @ApiPropertyOptional({
    description: 'One or several, separated by commas. For reports: the status of their case',
    example: 'OPEN,INVESTIGATING',
  })
  @IsOptional()
  @Transform(toList)
  @IsEnum(CaseStatus, { each: true, message: oneOf('caseStatus', CaseStatus) })
  caseStatus?: CaseStatus[];

  @ApiPropertyOptional({
    description: 'One or several, separated by commas. For reports: the severity of their case',
    example: 'HIGH,CRITICAL',
  })
  @IsOptional()
  @Transform(toList)
  @IsEnum(CaseSeverity, { each: true, message: oneOf('severity', CaseSeverity) })
  severity?: CaseSeverity[];

  @ApiPropertyOptional({
    enum: AnalyticsPeriod,
    default: AnalyticsPeriod.WEEK,
    description: 'Used by the charts over time (reports and cases)',
  })
  @IsOptional()
  @IsEnum(AnalyticsPeriod, { message: oneOf('period', AnalyticsPeriod) })
  period: AnalyticsPeriod = AnalyticsPeriod.WEEK;
}

export class RepeatedDetailsQueryDto extends AnalyticsQueryDto {
  @ApiPropertyOptional({ default: 10, maximum: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(25)
  limit: number = 10;
}

export class OfficerAnalyticsQueryDto extends AnalyticsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 10, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;

  @ApiPropertyOptional({
    description: 'Default: -workload',
    enum: [
      'fullName',
      'workload',
      'assigned',
      'active',
      'resolved',
      'rejected',
      'resolutionRate',
      'averageResolutionHours',
    ],
  })
  @IsOptional()
  @IsString()
  @Matches(/^-?[a-zA-Z]+$/, { message: 'sort must be a field name optionally prefixed with -' })
  sort?: string;
}

/** GET /officers/:id/performance */
export class PerformanceQueryDto extends PickType(AnalyticsQueryDto, [
  'from',
  'to',
  'departmentId',
] as const) {}
