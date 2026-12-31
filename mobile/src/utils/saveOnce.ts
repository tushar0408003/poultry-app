import { isAxiosError } from 'axios';

const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

/**
 * Runs saves with a key that stays the same until the server has clearly answered. No reply, or a 5xx from
 * something in between, may still mean "saved", so the next try reuses the key; a 4xx means it was refused.
 * shortcut: the key lives as long as the form; leaving the screen and typing it all again counts as a new save.
 */
export function saveOnce() {
  let key: string | null = null;
  return async <R>(send: (key: string) => Promise<R>): Promise<R> => {
    key ??= newKey();
    try {
      const result = await send(key);
      key = null;
      return result;
    } catch (e) {
      const status = isAxiosError(e) ? e.response?.status : undefined;
      if (status && status >= 400 && status < 500) key = null;
      throw e;
    }
  };
}
