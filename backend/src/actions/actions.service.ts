import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { escapeLike } from '../audit/audit.service';
import { limitToDepartments } from '../common/department-scope';
import { PaginatedResult } from '../common/dto/paginated-result';
import { AuthUser } from '../common/types';
import { parseSort } from '../common/utils/sort.util';
import { CaseAction } from './action.entity';
import { ActionQueryDto } from './dto/action.dto';

/**
 * The investigation actions of all cases in one list, for example everything that is still pending.
 * Recording and changing an action belongs to its case, see CasesService.
 */
@Injectable()
export class ActionsService {
  constructor(@InjectRepository(CaseAction) private readonly actions: Repository<CaseAction>) {}

  /** Like the list of cases: staff see the actions of their departments, admins see all. */
  async findAll(query: ActionQueryDto, user: AuthUser) {
    const qb = this.actions
      .createQueryBuilder('a')
      .innerJoin('a.case', 'c')
      .addSelect(['c.id', 'c.caseNumber', 'c.title', 'c.status'])
      .leftJoin('c.department', 'd')
      .addSelect(['d.id', 'd.name'])
      .leftJoin('c.assignedOfficer', 'o')
      .addSelect(['o.id', 'o.fullName'])
      .leftJoin('a.performedBy', 'p')
      .addSelect(['p.id', 'p.fullName']);

    limitToDepartments(qb, 'c.departmentId', user);
    const { status, type, departmentId, assignedOfficerId, search } = query;
    if (status) qb.andWhere('a.status = :status', { status });
    if (type) qb.andWhere('a.type = :type', { type });
    if (departmentId) qb.andWhere('c.departmentId = :departmentId', { departmentId });
    if (assignedOfficerId) {
      qb.andWhere('c.assignedOfficerId = :officer', { officer: assignedOfficerId });
    }
    if (search?.trim()) {
      const q = `%${escapeLike(search.trim())}%`;
      qb.andWhere(
        new Brackets((b) =>
          b
            .where('a.note ILIKE :q', { q })
            .orWhere('c.caseNumber ILIKE :q', { q })
            .orWhere('c.title ILIKE :q', { q }),
        ),
      );
    }
    const [column, order] = parseSort(
      query.sort,
      { createdAt: 'a.createdAt', type: 'a.type', status: 'a.status', caseNumber: 'c.caseNumber' },
      ['a.createdAt', 'DESC'],
    );
    qb.orderBy(column, order).addOrderBy('a.id', 'DESC');
    qb.skip((query.page - 1) * query.limit).take(query.limit);
    const [rows, total] = await qb.getManyAndCount();

    const person = (p?: { id: string; fullName: string } | null) =>
      p ? { id: p.id, fullName: p.fullName } : null;
    const items = rows.map((a) => ({
      id: a.id,
      type: a.type,
      status: a.status,
      note: a.note,
      visibleToReporter: a.visibleToReporter,
      performedBy: person(a.performedBy),
      createdAt: a.createdAt,
      completedAt: a.completedAt,
      case: a.case && {
        id: a.case.id,
        caseNumber: a.case.caseNumber,
        title: a.case.title,
        status: a.case.status,
      },
      department: a.case?.department && {
        id: a.case.department.id,
        name: a.case.department.name,
      },
      assignedOfficer: person(a.case?.assignedOfficer),
    }));
    return new PaginatedResult(items, total, query.page, query.limit);
  }
}
