import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';
import { PaginatedResult } from '../common/dto/paginated-result';
import { AuditAction, Role } from '../common/enums';
import { reportAccessParams, reportAccessSql } from '../common/report-access';
import { AuthUser } from '../common/types';
import { parseSort } from '../common/utils/sort.util';
import { AuditLog } from './audit-log.entity';
import { maskIndicators } from './mask-text';
import { sanitizeChanges } from './audit.util';
import { AuditQueryDto } from './dto/audit-query.dto';

export interface AuditEntryInput {
  actor: Pick<AuthUser, 'id' | 'role'> | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  /** Department that owns the record; null for organisation-wide events such as accounts. */
  departmentId: string | null;
  summary: string;
  changes?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  /**
   * Writes an audit entry with the transaction's EntityManager, so the entry commits or rolls back
   * together with the change it describes. Calling it outside a transaction is a programming error.
   */
  async record(manager: EntityManager, entry: AuditEntryInput): Promise<AuditLog> {
    if (!manager.queryRunner?.isTransactionActive) {
      throw new Error('AuditService.record() must be called inside a transaction');
    }
    const repo = manager.getRepository(AuditLog);
    const log = repo.create({
      actorId: entry.actor?.id ?? null,
      actorRole: entry.actor?.role ?? 'SYSTEM',
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      departmentId: entry.departmentId,
      summary: maskIndicators(entry.summary).slice(0, 500),
      changes: sanitizeChanges(entry.entityType, entry.changes ?? null),
    });
    return repo.save(log);
  }

  /** Newest entries for the dashboard, with the same visibility as findAll. */
  latest(user: AuthUser, count: number): Promise<AuditLog[]> {
    return this.visibleTo(user).orderBy('a.createdAt', 'DESC').take(count).getMany();
  }

  /**
   * Admins see every entry. Everybody else sees the shared scam type list, their own actions and
   * the entries of their departments - but entries about a report (or its evidence) only when they
   * may open that report, because the changes contain what the victim wrote. Heads also see what
   * other people changed in the accounts of their officers, but not what officers do there themselves.
   */
  private visibleTo(user: AuthUser): SelectQueryBuilder<AuditLog> {
    const qb = this.repo
      .createQueryBuilder('a')
      .leftJoin('a.actor', 'u')
      .addSelect(['u.id', 'u.fullName', 'u.email', 'u.role'])
      .leftJoin('a.department', 'd')
      .addSelect(['d.id', 'd.name']);
    if (user.role === Role.ADMIN) return qb;
    const mayOpen = reportAccessSql('r', user);
    return qb.andWhere(
      new Brackets((b) => {
        b.where('a.departmentId = ANY(:managedIds)', reportAccessParams(user))
          .orWhere("a.entityType = 'ScamType'")
          .orWhere('a.actorId = :myId')
          .orWhere(
            `(a.entityType = 'User' AND a.actorId <> a.entityId AND EXISTS (
              SELECT 1 FROM department_memberships m
               WHERE m."userId" = a.entityId AND m."isActive" AND m."departmentId" = ANY(:managedIds)))`,
          )
          .orWhere(
            `(a.departmentId = ANY(:memberIds) AND (
              a.entityType NOT IN ('Report', 'Evidence')
              OR EXISTS (SELECT 1 FROM reports r WHERE r.id = a.entityId AND ${mayOpen})
              OR EXISTS (SELECT 1 FROM evidence e JOIN reports r ON r.id = e."reportId"
                          WHERE e.id = a.entityId AND ${mayOpen})))`,
          );
      }),
    );
  }

  async findAll(query: AuditQueryDto, user: AuthUser): Promise<PaginatedResult<unknown>> {
    const qb = this.visibleTo(user);

    if (query.departmentId)
      qb.andWhere('a.departmentId = :departmentId', { departmentId: query.departmentId });
    if (query.actorId) qb.andWhere('a.actorId = :actorId', { actorId: query.actorId });
    if (query.entityType)
      qb.andWhere('a.entityType = :entityType', { entityType: query.entityType });
    if (query.entityId) qb.andWhere('a.entityId = :entityId', { entityId: query.entityId });
    if (query.action) qb.andWhere('a.action = :action', { action: query.action });
    if (query.from) qb.andWhere('a.createdAt >= :from', { from: query.from });
    if (query.to)
      qb.andWhere(`a.createdAt < (CAST(:to AS date) + INTERVAL '1 day')`, { to: query.to });
    if (query.search) {
      qb.andWhere('a.summary ILIKE :q', { q: `%${escapeLike(query.search)}%` });
    }

    const [column, order] = parseSort(
      query.sort,
      { createdAt: 'a.createdAt', action: 'a.action', entityType: 'a.entityType' },
      ['a.createdAt', 'DESC'],
    );
    qb.orderBy(column, order).addOrderBy('a.id', 'DESC');
    qb.skip((query.page - 1) * query.limit).take(query.limit);

    const [rows, total] = await qb.getManyAndCount();
    const items = rows.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      summary: a.summary,
      changes: a.changes,
      actorRole: a.actorRole,
      actor: a.actor ? { id: a.actor.id, fullName: a.actor.fullName, email: a.actor.email } : null,
      department: a.department ? { id: a.department.id, name: a.department.name } : null,
      createdAt: a.createdAt,
    }));
    return new PaginatedResult(items, total, query.page, query.limit);
  }
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
