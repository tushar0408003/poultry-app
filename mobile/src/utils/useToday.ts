import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { todayString } from './dates';

/** Timers stop while the phone sleeps, so the day is also checked when the app comes back. */
function subscribe(check: () => void) {
  const timer = setInterval(check, 30_000);
  const app = AppState.addEventListener('change', check);
  return () => {
    clearInterval(timer);
    app.remove();
  };
}

/** Today's date, updated when the day changes while the app stays open. */
export const useToday = () => useSyncExternalStore(subscribe, todayString);

/** Date state for a screen: today, also after midnight, until another date is picked. */
export function useDateFromToday(): [string, (date: string) => void] {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  return [picked ?? today, (date) => setPicked(date === today ? null : date)];
}

/** For a form left open overnight: a date still on the old "today" moves to the new one; any other date stays. */
export function useMoveDateToToday(enabled: boolean, getDate: () => string, setDate: (date: string) => void) {
  const today = useToday();
  const before = useRef(today);
  useEffect(() => {
    if (before.current === today) return;
    if (enabled && getDate() === before.current) setDate(today);
    before.current = today;
  }, [today, enabled, getDate, setDate]);
}
