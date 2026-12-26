import { maskIndicators } from './mask-text';

describe('maskIndicators', () => {
  it.each([
    ['call from 0311-5550101 today', 'call from 03•••••••01 today'],
    ['(0311 555 0101)', '(03•••••••01)'],
    ['+92 300 1234567', '92••••••••67'],
    ['card 4111 1111 1111 1111', 'card 41••••••••••••11'],
    ['CNIC 35202-1234567-1', 'CNIC 35•••••••••71'],
    ['pay to PK00SYNT0000000000000404 now', 'pay to PK00••••••••••••••••0404 now'],
    ['pk00 synt 0000 0000 0000 0303', 'pk00••••••••••••••••0303'],
    ['PK00 SYNT 0000 0000 0000 0303 from him', 'PK00••••••••••••••••0303 from him'],
    ['write to hr@jobs.example please', 'write to h•••@jobs.example please'],
  ])('masks an identifier in "%s"', (input, expected) => {
    expect(maskIndicators(input)).toBe(expected);
  });

  it.each([
    'Imran linked SRD-2026-000123 to CASE-2026-0042',
    'incident on 2026-12-01, reported 2026-12-03',
    'lost Rs 1500000 in 3 transfers',
    'record 7f3c1a52-0b6e-4d1c-9a55-123456789012',
    'record 7f3c1a52-0b6e-4d1c-9a55-ab12cdef3456',
    'moved from UNDER_REVIEW to CLOSED',
  ])('leaves "%s" unchanged', (text) => {
    expect(maskIndicators(text)).toBe(text);
  });

  it('keeps a date but masks the number that follows it', () => {
    expect(maskIndicators('2026-12-01 03001234567')).toBe('2026-12-01 03•••••••67');
  });
});
