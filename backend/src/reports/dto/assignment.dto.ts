import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const REASON_MESSAGE = 'reason must be 3 to 500 characters';

export class AssignReportDto {
  @ApiProperty({ description: 'Active officer or head of the department that owns the report' })
  @IsUUID('4', { message: 'assignedOfficerId must be a valid id' })
  assignedOfficerId!: string;

  @ApiPropertyOptional({
    description:
      'Department of the officer. Required for a report in the OTHER department, which is then moved there',
  })
  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid id' })
  departmentId?: string;

  @ApiPropertyOptional({
    description: 'Required when the report already has an officer or leaves a normal department',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 500, { message: REASON_MESSAGE })
  reason?: string;
}

export class EscalateReportDto {
  @ApiProperty({ example: 'None of my departments handles insurance fraud' })
  @Transform(trim)
  @IsString()
  @Length(3, 500, { message: REASON_MESSAGE })
  reason!: string;
}

export class AnswerReviewDto {
  @ApiProperty({ example: 'Keep it here. I will inform the head of the online unit.' })
  @Transform(trim)
  @IsString()
  @Length(3, 1000, { message: 'answer must be 3 to 1000 characters' })
  answer!: string;
}

export class MoveReportDto {
  @ApiProperty()
  @IsUUID('4', { message: 'departmentId must be a valid id' })
  departmentId!: string;

  @ApiProperty({ example: 'This is an online shopping case' })
  @Transform(trim)
  @IsString()
  @Length(3, 500, { message: REASON_MESSAGE })
  reason!: string;
}
