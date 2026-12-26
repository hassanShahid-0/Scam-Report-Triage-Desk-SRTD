import { useEffect, useState } from 'react';
import { useApi } from './useApi';
import { useDebounce } from './useDebounce';
import { usePagination } from './usePagination';

/**
 * State of a list page: search, filters, sorting and page are in the address bar, and the list is
 * loaded again when one of them changes. `defaults` must be a constant outside the component.
 * filters: names of the filters that "Clear filters" resets; tab: the one that has its own row of buttons.
 */
export function useListPage(defaults, filters, fetcher, tab) {
  const pager = usePagination(defaults);
  const [search, setSearch] = useState(pager.search ?? '');
  const term = useDebounce(search);

  useEffect(() => {
    if ((pager.search ?? '') !== term) pager.update({ search: term });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const list = useApi(() => fetcher(pager.query), [JSON.stringify(pager.query)]);
  const hasFilters = ['search', ...filters].some((key) => pager[key]);
  const active = filters.filter((key) => key !== tab && pager[key]).length;
  const reset = () => {
    setSearch('');
    pager.reset();
  };
  return { pager, list, search, setSearch, hasFilters, active, reset };
}
