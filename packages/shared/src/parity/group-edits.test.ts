import { describe, expect, it } from 'vitest';
import { countriesInSeveralGroups, groupsLosingCountries } from './group-edits';

const groups = [
  { id: 'g1', countries: ['US', 'GB', 'DE'] },
  { id: 'g2', countries: ['BR', 'MX'] },
  { id: 'g3', countries: ['IN'] },
];

describe('groupsLosingCountries', () => {
  it('rewrites the groups a moved country leaves', () => {
    expect(groupsLosingCountries(groups, 'g3', ['IN', 'BR', 'DE'])).toEqual([
      { id: 'g1', countries: ['US', 'GB'] },
      { id: 'g2', countries: ['MX'] },
    ]);
  });

  it('never rewrites the group being saved', () => {
    expect(groupsLosingCountries(groups, 'g1', ['US', 'GB'])).toEqual([]);
  });

  it('works for a new group, and compares codes in any case', () => {
    expect(groupsLosingCountries(groups, null, ['mx'])).toEqual([{ id: 'g2', countries: ['BR'] }]);
  });

  it('can empty a group', () => {
    expect(groupsLosingCountries(groups, 'g2', ['IN', 'BR', 'MX'])).toEqual([{ id: 'g3', countries: [] }]);
  });
});

describe('countriesInSeveralGroups', () => {
  it('lists a country put in two groups through the API', () => {
    const overlap = countriesInSeveralGroups([...groups, { id: 'g4', countries: ['in', 'FR'] }]);
    expect([...overlap]).toEqual([['IN', ['g3', 'g4']]]);
  });

  it('is empty when every country is in one group', () => {
    expect(countriesInSeveralGroups(groups).size).toBe(0);
  });
});
