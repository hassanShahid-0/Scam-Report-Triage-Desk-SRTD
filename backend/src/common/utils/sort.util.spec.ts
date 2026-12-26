import { parseSort } from './sort.util';

describe('parseSort', () => {
  const allowed = { createdAt: 'r.createdAt', title: 'r.title' };
  const sort = (value?: string) => parseSort(value, allowed, ['r.createdAt', 'DESC']);

  it('translates allowed fields, with "-" for descending', () => {
    expect(sort('title')).toEqual(['r.title', 'ASC']);
    expect(sort('-title')).toEqual(['r.title', 'DESC']);
  });

  it.each([undefined, '', '-', 'password', 'title; DROP TABLE users', 'constructor', 'toString'])(
    'falls back to the default order for %j',
    (value) => {
      expect(sort(value)).toEqual(['r.createdAt', 'DESC']);
    },
  );
});
