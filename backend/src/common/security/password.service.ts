import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

/** The only place that hashes and checks passwords (bcrypt, at least 10 rounds). */
@Injectable()
export class PasswordService {
  private decoyHash?: Promise<string>;

  constructor(private readonly config: ConfigService) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, Number(this.config.get('BCRYPT_ROUNDS', 10)));
  }

  /**
   * Without a hash (unknown email) it still runs bcrypt against a decoy, so the response takes as
   * long as for a wrong password and does not reveal which emails have an account.
   */
  async verify(plain: string, hash: string | null | undefined): Promise<boolean> {
    if (hash) return bcrypt.compare(plain, hash);
    this.decoyHash ??= this.hash(randomBytes(24).toString('hex'));
    await bcrypt.compare(plain, await this.decoyHash);
    return false;
  }
}
