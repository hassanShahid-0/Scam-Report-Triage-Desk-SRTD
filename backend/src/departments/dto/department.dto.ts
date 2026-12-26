import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { MembershipRole } from '../../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const ROLE_MESSAGE = `membershipRole must be one of ${Object.values(MembershipRole).join(', ')}`;

export class CreateDepartmentDto {
  @ApiProperty({ example: 'Banking Fraud Unit' })
  @Transform(trim)
  @IsString()
  @Length(3, 100, { message: 'name must be 3 to 100 characters' })
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {
  @ApiPropertyOptional({ description: 'A department with open work cannot be deactivated' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AddMemberDto {
  @ApiProperty({ description: 'An existing officer or head' })
  @IsUUID('4', { message: 'userId must be a valid id' })
  userId!: string;

  @ApiPropertyOptional({ enum: MembershipRole, default: MembershipRole.OFFICER })
  @IsOptional()
  @IsEnum(MembershipRole, { message: ROLE_MESSAGE })
  membershipRole?: MembershipRole;
}

export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: MembershipRole, description: 'Admins only' })
  @IsOptional()
  @IsEnum(MembershipRole, { message: ROLE_MESSAGE })
  membershipRole?: MembershipRole;

  @ApiPropertyOptional({ description: 'false removes the access of this member' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
