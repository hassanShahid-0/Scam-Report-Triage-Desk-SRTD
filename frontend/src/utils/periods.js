import { isoDay, todayIso } from './format';

// Weeks (named after their Monday) and months of the charts over time.
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const fullDayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' });
const dateOf = (iso) => new Date(`${iso}T00:00:00`);

export const PERIODS = { WEEK: { label: 'Weekly', word: 'week' }, MONTH: { label: 'Monthly', word: 'month' } };

/** Short label for the axis of a chart. */
export const periodTick = (start, period) => (period === 'MONTH' ? monthFmt : dayFmt).format(dateOf(start));

/** Full name for tooltips and tables. */
export const periodName = (start, period) => (period === 'MONTH' ? monthFmt.format(dateOf(start)) : `Week of ${fullDayFmt.format(dateOf(start))}`);

function lastDay(start, period) {
  const d = dateOf(start);
  if (period === 'MONTH') d.setMonth(d.getMonth() + 1, 0);
  else d.setDate(d.getDate() + 6);
  return isoDay(d);
}

/** Not over yet, or cut by the chosen dates: the numbers are low only because days are missing. */
export function isIncomplete(start, period, { from, to } = {}) {
  const end = lastDay(start, period);
  const today = todayIso();
  return (!!from && from > start) || (to && to < today ? end > to : end >= today);
}

/** The Monday `weeks` - 1 weeks ago: this week counts as the first one. */
export function weeksAgo(weeks) {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - (weeks - 1) * 7);
  return isoDay(d);
}

/** The first day of the month `months` - 1 months ago: this month counts as the first one. */
export function monthsAgo(months) {
  const d = new Date();
  return isoDay(new Date(d.getFullYear(), d.getMonth() - (months - 1), 1));
}

/** Choices for "how far back". They start on a Monday, so the first week is complete. */
export const RANGES = [4, 12, 26, 52].map((weeks) => ({ value: String(weeks), label: `Last ${weeks} weeks` }));

/** First day of a range, or undefined for "all time". */
export const rangeStart = (range) => (RANGES.some((r) => r.value === range) ? weeksAgo(Number(range)) : undefined);
