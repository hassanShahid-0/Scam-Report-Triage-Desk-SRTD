const BULLET = '•';

const EMAIL = /([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
/** Written in one piece, or in groups of four. After the bank code every group must hold a digit. */
const IBAN =
  /(?<![\w-])[A-Z]{2}\d{2}(?:[A-Z0-9]{8,30}|[ -][A-Z0-9]{4}(?:[ -](?=[A-Z]*\d)[A-Z0-9]{4}){1,6}(?:[ -]\d{1,3})?)(?!\w)/gi;
/**
 * 9 or more digits with any spacing: phone numbers, accounts, cards, CNICs. The look-behind leaves
 * references (SRD-2026-000123) and UUIDs alone, because their digits follow a letter or a dash.
 */
const LONG_NUMBER = /(?<![\w-])\+?\d(?:[ ().-]{0,2}\d){8,}(?!\w)/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

function keepEnds(value: string, start: number, end: number): string {
  const compact = value.replace(/[^A-Za-z0-9]/g, '');
  const hidden = Math.max(compact.length - start - end, 1);
  return compact.slice(0, start) + BULLET.repeat(hidden) + compact.slice(-end);
}

function maskNumber(match: string): string {
  // "2026-12-01 0300 1234567": keep the date, mask only the number after it.
  if (ISO_DATE.test(match)) return match.slice(0, 10) + maskIndicators(match.slice(10));
  return keepEnds(match, 2, 2);
}

/**
 * Masks phone numbers, account numbers, IBANs and email addresses that people type into titles,
 * notes and descriptions, so the audit log never holds a full identifier.
 */
export function maskIndicators(text: string): string {
  return text
    .replace(
      EMAIL,
      (_match, first: string, domain: string) => `${first}${BULLET.repeat(3)}@${domain}`,
    )
    .replace(IBAN, (match) => keepEnds(match, 4, 4))
    .replace(LONG_NUMBER, maskNumber);
}
