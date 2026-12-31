import { act } from 'react';
import { createRoot } from 'test-renderer';
import { useDateFromToday, useMoveDateToToday } from '../useToday';

let screen: ReturnType<typeof useDateFromToday>;
let formDate: string;
const getDate = () => formDate;
const setDate = (d: string) => {
  formDate = d;
};

function Probe({ isNew }: { isNew: boolean }) {
  // eslint-disable-next-line react-hooks/globals
  screen = useDateFromToday();
  useMoveDateToToday(isNew, getDate, setDate);
  return null;
}

async function openBeforeMidnight(isNew: boolean, date: string) {
  jest.useFakeTimers({ now: new Date(2026, 11, 31, 23, 59, 50) });
  formDate = date;
  await act(async () => createRoot().render(<Probe isNew={isNew} />));
}
const passMidnight = () => act(async () => jest.advanceTimersByTime(60_000));

afterEach(() => jest.useRealTimers());

test('a date left on today moves on at midnight', async () => {
  await openBeforeMidnight(true, '2026-12-31');
  expect(screen[0]).toBe('2026-12-31');
  await passMidnight();
  expect(screen[0]).toBe('2027-01-01');
  expect(formDate).toBe('2027-01-01');
});

test('a picked date stays', async () => {
  await openBeforeMidnight(true, '2026-12-20');
  await act(async () => screen[1]('2026-12-20'));
  await passMidnight();
  expect(screen[0]).toBe('2026-12-20');
  expect(formDate).toBe('2026-12-20');
});

test('editing a saved record never changes its date', async () => {
  await openBeforeMidnight(false, '2026-12-31');
  await passMidnight();
  expect(formDate).toBe('2026-12-31');
});
