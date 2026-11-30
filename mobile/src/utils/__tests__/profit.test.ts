import { profitRows } from '../profit';

const pt = (label: string, sales: number, purchases: number) => ({ label, sales, purchases });

describe('profitRows', () => {
  it('one row per day, skipping empty days', () => {
    expect(profitRows([pt('2026-10-01', 100.5, 60), pt('2026-10-02', 0, 0), pt('2026-10-03', 0, 40)], false)).toEqual([
      { from: '2026-10-01', to: '2026-10-01', soldPaise: 10050, boughtPaise: 6000, profitPaise: 4050 },
      { from: '2026-10-03', to: '2026-10-03', soldPaise: 0, boughtPaise: 4000, profitPaise: -4000 },
    ]);
  });

  it('groups days into Monday-to-Sunday weeks, labelled by the days actually in range', () => {
    // 2026-10-01 is a Thursday; 2026-10-05 is the next Monday.
    const rows = profitRows([pt('2026-10-01', 100, 50), pt('2026-10-04', 20, 0), pt('2026-10-05', 10, 30)], true);
    expect(rows).toEqual([
      { from: '2026-10-01', to: '2026-10-04', soldPaise: 12000, boughtPaise: 5000, profitPaise: 7000 },
      { from: '2026-10-05', to: '2026-10-05', soldPaise: 1000, boughtPaise: 3000, profitPaise: -2000 },
    ]);
  });
});
