import { OfficerLoad, chooseOfficer } from './officer-choice';

const officer = (id: string, workload: number, lastAssignedAt: string | null = null) =>
  ({
    id,
    fullName: id,
    workload,
    lastAssignedAt: lastAssignedAt && new Date(lastAssignedAt),
  }) as OfficerLoad;
const pick = (...officers: OfficerLoad[]) => chooseOfficer(officers)?.id;

describe('chooseOfficer', () => {
  it('takes the lowest workload (8, 3 and 5 active reports: B)', () => {
    expect(pick(officer('A', 8), officer('B', 3), officer('C', 5))).toBe('B');
  });

  it('a lower workload counts more than a longer wait', () => {
    expect(pick(officer('A', 2, '2020-01-01'), officer('B', 1, '2026-01-01'))).toBe('B');
  });

  it('equal workload: the longest wait since the last assignment', () => {
    expect(
      pick(
        officer('A', 1, '2026-03-02'),
        officer('B', 1, '2026-03-01'),
        officer('C', 1, '2026-03-03'),
      ),
    ).toBe('B');
  });

  it('somebody who never had an assignment has waited longest', () => {
    expect(pick(officer('A', 0, '2026-03-01'), officer('B', 0))).toBe('B');
  });

  it('a full tie is decided by id, whatever the order of the input', () => {
    const [a, b, c] = [officer('A', 1), officer('B', 1), officer('C', 1)];
    for (const order of [
      [a, b, c],
      [c, b, a],
      [b, c, a],
    ]) {
      expect(pick(...order)).toBe('A');
    }
  });

  it('returns null when there is nobody, and does not reorder its input', () => {
    expect(chooseOfficer([])).toBeNull();
    const list = [officer('A', 2), officer('B', 1)];
    chooseOfficer(list);
    expect(list.map((o) => o.id)).toEqual(['A', 'B']);
  });
});

describe('one report after the other', () => {
  it('fills up the quiet officers first and then takes turns', () => {
    const team = [officer('A', 4), officer('B', 1), officer('C', 2)];
    const order = Array.from({ length: 8 }, (_, i) => {
      const next = chooseOfficer(team)!;
      next.workload += 1;
      next.lastAssignedAt = new Date(2026, 0, i + 1);
      return next.id;
    });
    // B and C reach the workload of A, then everybody gets one: A had to wait longest.
    expect(order.join('')).toBe('BCBCBACB');
    expect(team.map((o) => o.workload).sort()).toEqual([5, 5, 5]);
  });
});
