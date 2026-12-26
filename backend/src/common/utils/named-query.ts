import { DataSource } from 'typeorm';

/** DataSource.query() with :named parameters, as in the query builder. */
export function namedQuery<T>(
  dataSource: DataSource,
  sql: string,
  parameters: Record<string, unknown>,
): Promise<T[]> {
  const [text, values] = dataSource.driver.escapeQueryWithParameters(sql, parameters, {});
  return dataSource.query(text, values);
}
