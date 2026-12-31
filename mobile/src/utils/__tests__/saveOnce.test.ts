import { AxiosError, type AxiosResponse } from 'axios';
import { saveOnce } from '../saveOnce';

const failure = (status?: number) => new AxiosError('x', undefined, undefined, undefined, status ? ({ status } as AxiosResponse) : undefined);

test('keeps the key while the outcome is unknown, and changes it once the server has answered', async () => {
  const once = saveOnce();
  const keys: string[] = [];
  const attempt = (error?: Error) =>
    once(async (key) => {
      keys.push(key);
      if (error) throw error;
    }).catch(() => {});

  await attempt(failure()); // no reply
  await attempt(failure(503));
  await attempt(); // saved
  await attempt(failure(400)); // refused
  await attempt();

  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toBe(keys[0]);
  expect(new Set(keys).size).toBe(3);
});
