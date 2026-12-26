import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

const MIN_LENGTH = 8;
/** bcrypt ignores everything after 72 bytes. */
const MAX_LENGTH = 72;
const LETTER_AND_DIGIT = /^(?=.*[A-Za-z])(?=.*\d).+$/;

/** One password policy for every form: 8 to 72 characters, at least one letter and one digit. */
export function PasswordPolicy(field = 'password') {
  return applyDecorators(
    IsString(),
    MinLength(MIN_LENGTH, { message: `${field} must be at least ${MIN_LENGTH} characters` }),
    MaxLength(MAX_LENGTH, { message: `${field} must be at most ${MAX_LENGTH} characters` }),
    Matches(LETTER_AND_DIGIT, {
      message: `${field} must contain at least one letter and one digit`,
    }),
  );
}

/** The same policy for scripts that do not use DTOs. Returns null when the password is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_LENGTH) return `must be at least ${MIN_LENGTH} characters`;
  if (password.length > MAX_LENGTH) return `must be at most ${MAX_LENGTH} characters`;
  if (!LETTER_AND_DIGIT.test(password)) return 'must contain at least one letter and one digit';
  return null;
}
