import { EntityManager, Repository } from 'typeorm';
import { AuditAction, Role } from '../common/enums';
import { AuditLog } from './audit-log.entity';
import { AuditService } from './audit.service';
import { diffChanges, redactSecrets, sanitizeChanges, snapshotChanges } from './audit.util';

describe('Audit redaction', () => {
  it('drops secret-looking keys at any depth', () => {
    const out = redactSecrets({
      a: 1,
      password: 'x',
      nested: { accessToken: 't', Authorization: 'Bearer y', ok: true },
    });
    expect(out).toEqual({ a: 1, nested: { ok: true } });
  });

  it('keeps only allow-listed fields for an entity', () => {
    const out = sanitizeChanges('User', {
      fullName: { old: 'A', new: 'B' },
      passwordHash: { old: 'h1', new: 'h2' },
      tokenVersion: { old: 0, new: 1 },
    });
    expect(out).toEqual({ fullName: { old: 'A', new: 'B' } });
  });

  it('diffs only changed, allow-listed fields', () => {
    const changes = diffChanges(
      'Report',
      { title: 'a', status: 'SUBMITTED', officerNotes: 'x' },
      { title: 'b', status: 'SUBMITTED', officerNotes: 'y' },
    );
    expect(changes).toEqual({ title: { old: 'a', new: 'b' } });
  });

  it('snapshots CREATE entries without non-allow-listed fields', () => {
    const snap = snapshotChanges('Report', { title: 't', reporterId: 'u', passwordHash: 'h' });
    expect(Object.keys(snap)).toEqual(['title']);
  });
});

describe('AuditService.record', () => {
  const saved: Partial<AuditLog>[] = [];
  const repo = {
    create: (x: Partial<AuditLog>) => x,
    save: async (x: Partial<AuditLog>) => {
      saved.push(x);
      return x;
    },
  } as unknown as Repository<AuditLog>;
  const service = new AuditService(repo);
  const managerWith = (isTransactionActive: boolean) =>
    ({
      queryRunner: { isTransactionActive },
      getRepository: () => repo,
    }) as unknown as EntityManager;

  beforeEach(() => (saved.length = 0));

  it('refuses to write outside a transaction', async () => {
    const entry = {
      actor: null,
      action: AuditAction.CREATE,
      entityType: 'Report',
      entityId: 'r1',
      departmentId: null,
      summary: 'x',
    };
    await expect(service.record(managerWith(false), entry)).rejects.toThrow(/inside a transaction/);
    expect(saved).toHaveLength(0);
  });

  it('masks phone and account numbers in the summary and in free text', async () => {
    await service.record(managerWith(true), {
      actor: { id: 'officer-1', role: Role.OFFICER },
      action: AuditAction.CREATE,
      entityType: 'Case',
      entityId: 'case-1',
      departmentId: 'dept-1',
      summary: 'Imran opened CASE-2026-0001 "Prize ring (0311-5550101)"',
      changes: {
        title: { old: null, new: 'Prize ring (0311-5550101)' },
        caseNumber: { old: null, new: 'CASE-2026-0001' },
      },
    });
    expect(JSON.stringify(saved[0])).not.toContain('5550101');
    expect(saved[0].summary).toContain('CASE-2026-0001');
    expect(saved[0].departmentId).toBe('dept-1');
  });

  it('stores a sanitized entry with actor, action, entity and summary', async () => {
    await service.record(managerWith(true), {
      actor: { id: 'officer-1', role: Role.OFFICER },
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: 'user-1',
      departmentId: null,
      summary: 'updated profile',
      changes: { fullName: { old: 'A', new: 'B' }, password: { old: 'p', new: 'q' }, token: 'abc' },
    });

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      actorId: 'officer-1',
      actorRole: 'OFFICER',
      action: 'UPDATE',
      entityType: 'User',
      entityId: 'user-1',
    });
    const json = JSON.stringify(saved[0].changes);
    expect(json).not.toMatch(/password|token|authorization/i);
  });
});
