export interface OfficerLoad {
  id: string;
  fullName: string;
  /** Reports the officer is working on now, in all departments. */
  workload: number;
  lastAssignedAt: Date | null;
}

/**
 * The officer who gets the next report: lowest workload, then the longest wait since the last
 * assignment (never assigned comes first), then the smallest id, so the result is always the same.
 */
export function chooseOfficer<T extends OfficerLoad>(officers: T[]): T | null {
  const since = (o: OfficerLoad) => o.lastAssignedAt?.getTime() ?? -Infinity;
  const compare = (a: T, b: T) => {
    if (a.workload !== b.workload) return a.workload - b.workload;
    if (since(a) !== since(b)) return since(a) < since(b) ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  };
  return [...officers].sort(compare)[0] ?? null;
}
