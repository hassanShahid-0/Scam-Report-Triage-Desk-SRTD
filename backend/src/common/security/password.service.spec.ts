import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { passwordProblem } from '../validators/password-policy';
import { PasswordService } from './password.service';

// Keeps the real bcrypt, but lets the tests count calls.
jest.mock('bcryptjs', () => {
  const actual = jest.requireActual('bcryptjs');
  return { ...actual, compare: jest.fn(actual.compare) };
});

describe('PasswordService', () => {
  const service = new PasswordService(new ConfigService({ BCRYPT_ROUNDS: 10 }));

  it('hashes passwords with bcrypt (10 rounds) and verifies them', async () => {
    const hash = await service.hash('Secret123');
    expect(hash).not.toContain('Secret123');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    await expect(service.verify('Secret123', hash)).resolves.toBe(true);
    await expect(service.verify('wrong-pass1', hash)).resolves.toBe(false);
  });

  it('still runs bcrypt when there is no account, and never accepts the password', async () => {
    jest.mocked(bcrypt.compare).mockClear();
    await expect(service.verify('Secret123', undefined)).resolves.toBe(false);
    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
  });
});

describe('passwordProblem', () => {
  it.each([
    ['short1', /at least 8/],
    ['onlyletters', /letter and one digit/],
    ['1234567890', /letter and one digit/],
    ['a1'.repeat(37), /at most 72/],
  ])('rejects %s', (password, message) => {
    expect(passwordProblem(password)).toMatch(message);
  });

  it('accepts 8 characters with a letter and a digit', () => {
    expect(passwordProblem('abcdefg1')).toBeNull();
  });
});
