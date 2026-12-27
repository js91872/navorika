// Accept only real UTC calendar dates. Unknown routes can safely omit lastmod.
export function latestDate(path: string, ...values: (string | Date | undefined)[]) {
  const today = new Date().toISOString().slice(0, 10);
  let latest: string | undefined;
  for (const value of values) {
    if (value === undefined) continue;
    const day = value instanceof Date ? value.toISOString().slice(0, 10) : value;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day ||
        day > today) {
      throw new Error(`Invalid sitemap date for ${path}: ${day}`);
    }
    if (!latest || day > latest) latest = day;
  }
  return latest;
}
