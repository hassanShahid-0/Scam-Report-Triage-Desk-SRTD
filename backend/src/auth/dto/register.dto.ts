import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { PasswordPolicy } from '../../common/validators/password-policy';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** No role field on purpose: a request that sends one is rejected with 400. */
export class RegisterDto {
  @ApiProperty({ example: 'Ayesha Khan' })
  @Transform(trim)
  @IsString()
  @Length(2, 100, { message: 'fullName must be 2 to 100 characters' })
  fullName!: string;

  @ApiProperty({ example: 'ayesha@example.com' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(160)
  email!: string;

  @ApiProperty({ example: 'Secret123', minLength: 8 })
  @PasswordPolicy()
  password!: string;
}
