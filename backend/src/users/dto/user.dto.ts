import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { Role } from '../../common/enums';
import { toBool } from '../../common/utils/query-transforms';

/** Same name, email and password rules as registration. The role comes from the route, never from the body. */
export class CreateStaffDto extends RegisterDto {
  @ApiProperty({ type: [String], description: 'Departments the new account belongs to' })
  @IsArray()
  @ArrayNotEmpty({ message: 'departmentIds: Choose at least one department' })
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'departmentIds must contain valid ids' })
  departmentIds!: string[];
}

/** Every field is optional. A new password ends the sessions of the account. */
export class UpdateStaffDto extends PartialType(CreateStaffDto) {
  @ApiPropertyOptional({
    type: [String],
    description:
      'All departments of the person. A head lists only the ones they head; the others stay as they are',
  })
  departmentIds?: string[];
}

export class UpdateUserStatusDto {
  @ApiProperty()
  @IsBoolean({ message: 'isActive must be true or false' })
  isActive!: boolean;
}

export class UserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  isActive?: boolean;
}

/** The role is given by the route (/officers, /heads). */
export class StaffQueryDto extends OmitType(UserQueryDto, ['role'] as const) {}

/** The department is given by the route too (/departments/:id/officers). */
export class DepartmentStaffQueryDto extends OmitType(StaffQueryDto, ['departmentId'] as const) {}

export class OfficerQueryDto {
  @ApiPropertyOptional({ description: 'Only members of this department' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;
}
