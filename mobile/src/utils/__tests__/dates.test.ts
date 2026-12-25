import { monthGrid } from '../dates';

describe('monthGrid', () => {
  it('starts each month under the right weekday and has every day', () => {
    const dec = monthGrid('2026-12-25'); // 1 Dec 2026 is a Tuesday
    expect(dec.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(dec.at(-1)).toBe('2026-12-31');
    expect(monthGrid('2026-02-10')).toHaveLength(28); // starts on a Sunday
    expect(monthGrid('2028-02-10').at(-1)).toBe('2028-02-29');
  });
});
