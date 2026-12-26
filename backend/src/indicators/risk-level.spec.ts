import { RiskLevel } from '../common/enums';
import { automaticRisk, automaticRiskSql } from './risk-level';

describe('risk level of an indicator', () => {
  it.each([
    [0, RiskLevel.LOW],
    [1, RiskLevel.LOW],
    [2, RiskLevel.MEDIUM],
    [3, RiskLevel.HIGH],
    [40, RiskLevel.HIGH],
  ])('%i reports -> %s', (count, level) => {
    expect(automaticRisk(count)).toBe(level);
  });

  it('the SQL version checks the highest level first', () => {
    expect(automaticRiskSql('n')).toBe(
      `CASE WHEN n >= 3 THEN 'HIGH' WHEN n >= 2 THEN 'MEDIUM' WHEN n >= 0 THEN 'LOW' END`,
    );
  });
});
