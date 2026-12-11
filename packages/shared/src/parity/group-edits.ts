// What saving one parity group in the dashboard's editor writes. The editor
// keeps each country in one group: choosing a country that another group has
// moves it, so those groups are rewritten without it. (Through the API a
// country can still be put in several groups; the lowest sort order wins.)

export type EditableGroup = { id: string; countries: readonly string[] };

/**
 * The other groups whose countries change when the group `groupId` (null for
 * a new one) is saved with `countries`: each with its new country list, in the
 * order the groups were given. Groups that lose nothing are left out.
 */
export function groupsLosingCountries(
  groups: readonly EditableGroup[],
  groupId: string | null,
  countries: readonly string[],
): Array<{ id: string; countries: string[] }> {
  const taken = new Set(countries.map((c) => c.toUpperCase()));
  const changes: Array<{ id: string; countries: string[] }> = [];
  for (const group of groups) {
    if (group.id === groupId) continue;
    const kept = group.countries.filter((c) => !taken.has(c.toUpperCase()));
    if (kept.length !== group.countries.length) changes.push({ id: group.id, countries: kept });
  }
  return changes;
}

/** Countries listed in more than one group, each with the ids of its groups. */
export function countriesInSeveralGroups(groups: readonly EditableGroup[]): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  for (const group of groups) {
    for (const c of new Set(group.countries.map((x) => x.toUpperCase()))) {
      seen.set(c, [...(seen.get(c) ?? []), group.id]);
    }
  }
  return new Map([...seen].filter(([, ids]) => ids.length > 1));
}
