const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const moneyFmt = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
const shortFmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export const formatDate = (value) => (value ? dateFmt.format(new Date(value)) : '—');
export const formatDateTime = (value) => (value ? dateTimeFmt.format(new Date(value)) : '—');
export const formatMoney = (value) => `Rs ${moneyFmt.format(Number(value || 0))}`;
/** "Rs 4.2M", for tiles without room for the full amount. */
export const formatMoneyShort = (value) => `Rs ${shortFmt.format(Number(value || 0))}`;

/** plural(1, 'report') = "1 report", plural(3, 'report') = "3 reports" */
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Per cent from the statistics; null means that there is nothing to calculate it from. */
export const formatRate = (rate) => (rate === null || rate === undefined ? '—' : `${rate}%`);

/** "5 hours" or "3.4 days"; null means that nothing was resolved yet. */
export function formatHours(hours) {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return 'Under 1 hour';
  return hours < 48 ? plural(Math.round(hours), 'hour') : `${(hours / 24).toFixed(1)} days`;
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function timeAgo(value) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(-Math.round(seconds / size), unit);
  }
  return 'just now';
}

/** Calendar day of a date in local time, as YYYY-MM-DD. */
export const isoDay = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
export const todayIso = () => isoDay(new Date());
