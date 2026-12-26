/* eslint-disable no-console */
import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import * as dotenv from 'dotenv';
import { createInterface } from 'readline';
import { Writable } from 'stream';
import { DataSource } from 'typeorm';
import { AuditLog } from '../../audit/audit-log.entity';
import { AuditService } from '../../audit/audit.service';
import { snapshotChanges } from '../../audit/audit.util';
import { AuditAction, Role } from '../../common/enums';
import { PasswordService } from '../../common/security/password.service';
import { passwordProblem } from '../../common/validators/password-policy';
import { buildTypeOrmOptions } from '../../config/typeorm.config';
import { User } from '../../users/user.entity';

export interface AdminInput {
  fullName: string;
  email: string;
  password: string;
}

/** Passwords that are printed in this repository, so everybody knows them. */
const PUBLIC_PASSWORDS = ['demo@1234', 'change-me', 'srtd_dev_pw', 'srtd_local_demo_pw'];

/**
 * Creates the Super Admin account. This is the only code that can create an ADMIN: no API does it.
 * An account that already exists is never promoted, and an existing admin is changed only when
 * `resetPassword` is set. The account and its audit entry are saved in one transaction.
 */
export async function createAdmin(
  dataSource: DataSource,
  input: AdminInput,
  resetPassword = false,
): Promise<'created' | 'unchanged' | 'password-reset'> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  if (!isEmail(email) || email.length > 160) throw new Error('Email: enter a valid email address');
  if (fullName.length < 2 || fullName.length > 100)
    throw new Error('Name: use 2 to 100 characters');

  const repo = dataSource.getRepository(User);
  const existing = await repo.findOne({ where: { email } });
  if (existing && existing.role !== Role.ADMIN) {
    throw new Error(
      `${email} is already a ${existing.role} account. Existing accounts are never promoted, use another email.`,
    );
  }
  if (existing && !resetPassword) return 'unchanged';

  const problem = passwordProblem(input.password);
  if (problem) throw new Error(`Password: ${problem}`);
  const known = [...PUBLIC_PASSWORDS, (process.env.SEED_DEMO_PASSWORD ?? '').toLowerCase()];
  if (known.includes(input.password.toLowerCase())) {
    throw new Error('Password: this one is published in the documentation, choose another');
  }

  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 10);
  const passwords = new PasswordService(new ConfigService({ BCRYPT_ROUNDS: rounds }));
  const passwordHash = await passwords.hash(input.password);
  const audit = new AuditService(dataSource.getRepository(AuditLog));

  await dataSource.transaction(async (manager) => {
    const admin = existing
      ? { ...existing, passwordHash, isActive: true, tokenVersion: existing.tokenVersion + 1 }
      : { fullName, email, passwordHash, role: Role.ADMIN };
    const saved = await manager.save(manager.create(User, admin));
    await audit.record(manager, {
      actor: null,
      action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
      entityType: 'User',
      entityId: saved.id,
      departmentId: null,
      summary: `seed:admin script ${existing ? 'reset the sign-in of' : 'created'} Super Admin ${saved.fullName}`,
      changes: existing
        ? { passwordChanged: { old: null, new: true } }
        : snapshotChanges('User', { ...saved }),
    });
  });
  return existing ? 'password-reset' : 'created';
}

/** Asks on the terminal. A hidden answer is not echoed, so it never appears on the screen. */
function ask(question: string, hidden = false): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({
    input: process.stdin,
    output: hidden ? silent : process.stdout,
    terminal: true,
  });
  rl.on('SIGINT', () => process.exit(130)); // Ctrl+C
  if (hidden) process.stdout.write(question);
  return new Promise((resolve) => {
    rl.question(hidden ? '' : question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function readInput(): Promise<AdminInput> {
  const { ADMIN_FULL_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    return {
      fullName: ADMIN_FULL_NAME || 'Super Admin',
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    };
  }
  if (!process.stdin.isTTY) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD, or run this command in a terminal');
  }
  console.log('Create the Super Admin account. The password is not shown while you type.');
  const fullName = ADMIN_FULL_NAME || (await ask('Full name: '));
  const email = ADMIN_EMAIL || (await ask('Email: '));
  const password = await ask('Password: ', true);
  if (password !== (await ask('Repeat password: ', true))) {
    throw new Error('The two passwords are different');
  }
  return { fullName, email, password };
}

/**
 *   npm run seed:admin                        asks for the name, email and password
 *   npm run seed:admin -- --reset-password    new password for an existing admin
 * Servers and CI set ADMIN_EMAIL, ADMIN_PASSWORD and (optional) ADMIN_FULL_NAME instead.
 */
async function main(): Promise<void> {
  dotenv.config();
  const input = await readInput();
  const dataSource = new DataSource(buildTypeOrmOptions(process.env));
  await dataSource.initialize();
  try {
    const result = await createAdmin(dataSource, input, process.argv.includes('--reset-password'));
    const email = input.email.trim().toLowerCase();
    console.log(
      {
        created: `Super Admin ${email} created. You can log in now.`,
        unchanged: `Super Admin ${email} already exists, nothing was changed (use -- --reset-password for a new password).`,
        'password-reset': `New password saved for ${email}. All earlier sessions are closed.`,
      }[result],
    );
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  main().catch((err: Error) => {
    console.error(`Super Admin was not created. ${err.message}`);
    process.exit(1);
  });
}
