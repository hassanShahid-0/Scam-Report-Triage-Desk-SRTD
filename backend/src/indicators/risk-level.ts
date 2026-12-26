import { RiskLevel } from '../common/enums';

/** From this many distinct reports on, an indicator is highlighted as repeated. */
export const REPEATED_MIN_REPORTS = 3;

/** Risk level by number of reports, used until somebody chooses a level. Highest first. */
export const RISK_THRESHOLDS: { level: RiskLevel; minReports: number }[] = [
  { level: RiskLevel.HIGH, minReports: REPEATED_MIN_REPORTS },
  { level: RiskLevel.MEDIUM, minReports: 2 },
  { level: RiskLevel.LOW, minReports: 0 },
];

export function automaticRisk(reportCount: number): RiskLevel {
  return (RISK_THRESHOLDS.find((t) => reportCount >= t.minReports) ?? RISK_THRESHOLDS[2]).level;
}

/** automaticRisk() as an SQL expression, built from the same table (constants only, no user input). */
export const automaticRiskSql = (count: string): string =>
  `CASE ${RISK_THRESHOLDS.map((t) => `WHEN ${count} >= ${t.minReports} THEN '${t.level}'`).join(' ')} END`;
