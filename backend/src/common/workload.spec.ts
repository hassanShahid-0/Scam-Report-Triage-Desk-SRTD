import { CaseStatus, ReportStatus } from './enums';
import { isWorkloadSql } from './workload';

/** The condition is SQL. This translates it to JavaScript, so that every combination can be checked here. */
const condition = isWorkloadSql('r', 'c')
  .replace(/(\w)\.status IN \(([^)]*)\)/g, '[$2].includes($1)')
  .replace(/(\w)\.status = ('\w+')/g, '$1 === $2')
  .replace(/\bAND\b/g, '&&')
  .replace(/\bOR\b/g, '||');
const counts = new Function('r', 'c', `return ${condition};`) as (
  report: ReportStatus,
  ofCase: CaseStatus | null,
) => boolean;

describe('workload of an officer', () => {
  it('counts every report that still needs a decision', () => {
    expect(counts(ReportStatus.SUBMITTED, null)).toBe(true);
    expect(counts(ReportStatus.UNDER_REVIEW, null)).toBe(true);
  });

  it('counts a linked report only while its case is being worked on', () => {
    const during = Object.values(CaseStatus).filter((s) => counts(ReportStatus.LINKED, s));
    expect(during).toEqual([CaseStatus.OPEN, CaseStatus.INVESTIGATING, CaseStatus.ESCALATED]);
  });

  it('never counts finished reports, whatever the status of the case', () => {
    for (const status of [ReportStatus.CLOSED, ReportStatus.REJECTED]) {
      for (const ofCase of [null, ...Object.values(CaseStatus)]) {
        expect(counts(status, ofCase)).toBe(false);
      }
    }
  });

  it('adds up: 2 waiting, 3 in active cases and 4 finished reports are a workload of 5', () => {
    const reports: [ReportStatus, CaseStatus | null][] = [
      [ReportStatus.SUBMITTED, null],
      [ReportStatus.UNDER_REVIEW, null],
      [ReportStatus.LINKED, CaseStatus.OPEN],
      [ReportStatus.LINKED, CaseStatus.INVESTIGATING],
      [ReportStatus.LINKED, CaseStatus.ESCALATED],
      [ReportStatus.LINKED, CaseStatus.RESOLVED],
      [ReportStatus.CLOSED, CaseStatus.CLOSED],
      [ReportStatus.CLOSED, null],
      [ReportStatus.REJECTED, null],
    ];
    expect(reports.filter(([r, c]) => counts(r, c))).toHaveLength(5);
  });

  it('uses the names of the tables that it is given', () => {
    expect(isWorkloadSql('report', 'fraud_case')).toMatch(/report\.status.*fraud_case\.status/s);
  });
});
