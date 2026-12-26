import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Report } from './entities/report.entity';

/** Locks one report row until the transaction ends (no joins: FOR UPDATE cannot lock outer joins). */
export async function lockReport(manager: EntityManager, id: string): Promise<Report> {
  const report = await manager.findOne(Report, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!report) throw new NotFoundException('Report not found');
  return report;
}
