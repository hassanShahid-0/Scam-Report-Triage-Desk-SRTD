/** Query strings are text: "true" becomes true, everything else false; empty means "not given". */
export const toBool = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : value === true || value === 'true';

/** "A,B" becomes ['A', 'B']. */
export const toList = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : value;
