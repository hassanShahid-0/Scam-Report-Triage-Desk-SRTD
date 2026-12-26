import { PartialType } from '@nestjs/swagger';
import { CreateReportDto } from './create-report.dto';

/**
 * Reporter edit (only while SUBMITTED). status/role/etc. are rejected by the whitelist. A field may
 * be left out, but null is not a value for a required one.
 */
export class UpdateReportDto extends PartialType(CreateReportDto, { skipNullProperties: false }) {}
