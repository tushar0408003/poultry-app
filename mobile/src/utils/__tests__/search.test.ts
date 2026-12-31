import { filterBySearch } from '../search';

const rows = [
  { ownerName: 'Ravi Kumar', phone: '9876543210' },
  { ownerName: 'Sita (New)', phone: '' },
];
const names = (search: string) => filterBySearch(rows, search).map((r) => r.ownerName);

test('matches part of a name or phone, ignoring case and outer spaces', () => {
  expect(names(' kumar ')).toEqual(['Ravi Kumar']);
  expect(names('6543')).toEqual(['Ravi Kumar']);
  expect(names('(new')).toEqual(['Sita (New)']);
  expect(names('nobody')).toEqual([]);
});

test('an empty search keeps everyone', () => {
  expect(filterBySearch(rows, '  ')).toBe(rows);
});
