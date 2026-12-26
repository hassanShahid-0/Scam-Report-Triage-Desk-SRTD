import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsEnum, IsInt, IsOptional, Min, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { IndicatorType, RiskLevel } from '../../common/enums';
import { toBool } from '../../common/utils/query-transforms';

export class IndicatorQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: IndicatorType })
  @IsOptional()
  @IsEnum(IndicatorType, {
    message: `type must be one of ${Object.values(IndicatorType).join(', ')}`,
  })
  type?: IndicatorType;

  @ApiPropertyOptional({ enum: RiskLevel })
  @IsOptional()
  @IsEnum(RiskLevel, { message: `riskLevel must be one of ${Object.values(RiskLevel).join(', ')}` })
  riskLevel?: RiskLevel;

  @ApiPropertyOptional({ description: 'Only indicators that appear in at least this many reports' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minReports?: number;

  @ApiPropertyOptional({ description: 'true: only with unfinished reports; false: only without' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  active?: boolean;
}

export class UpdateIndicatorDto {
  @ApiProperty({
    enum: RiskLevel,
    nullable: true,
    description: 'null: follow the number of reports again',
  })
  @IsDefined({ message: 'riskLevel is required (null = automatic)' })
  @ValidateIf((dto: UpdateIndicatorDto) => dto.riskLevel !== null)
  @IsEnum(RiskLevel, { message: `riskLevel must be one of ${Object.values(RiskLevel).join(', ')}` })
  riskLevel!: RiskLevel | null;
}
