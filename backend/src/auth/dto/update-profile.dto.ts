import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, MaxLength } from 'class-validator';
import { PasswordPolicy } from '../../common/validators/password-policy';

export class UpdateProfileDto {
  @ApiProperty({ example: 'Ayesha Khan' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100, { message: 'fullName must be 2 to 100 characters' })
  fullName!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(72)
  currentPassword!: string;

  @ApiProperty({ minLength: 8 })
  @PasswordPolicy('newPassword')
  newPassword!: string;
}
