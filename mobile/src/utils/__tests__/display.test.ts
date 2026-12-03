import { daysAgo } from '../dates';
import { whatsappUrl } from '../whatsapp';

describe('daysAgo', () => {
  it('reads like speech', () => {
    expect(daysAgo('2026-12-03', '2026-12-03')).toBe('today');
    expect(daysAgo('2026-12-02', '2026-12-03')).toBe('yesterday');
    expect(daysAgo('2026-11-21', '2026-12-03')).toBe('12 days ago');
    expect(daysAgo('2026-03-01', '2026-04-01')).toBe('31 days ago'); // across a DST change
  });
});

describe('whatsappUrl', () => {
  it('adds +91 to Indian numbers and keeps full ones', () => {
    expect(whatsappUrl('98765 43210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi');
    expect(whatsappUrl('09876543210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi');
    expect(whatsappUrl('+91 98765-43210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi');
    expect(whatsappUrl('+1 415 555 0100', 'Hi')).toBe('https://wa.me/14155550100?text=Hi');
    expect(whatsappUrl('9876543210', 'Due ₹500 & more')).toBe('https://wa.me/919876543210?text=Due%20%E2%82%B9500%20%26%20more');
  });
});
