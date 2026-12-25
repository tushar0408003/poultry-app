import { Platform } from 'react-native';

export const colors = {
  background: '#FFFFFF',
  surface: '#F6F7F9',
  border: '#E3E6EA',
  text: '#16181D',
  textMuted: '#667085',
  primary: '#1F5EFF',
  primaryText: '#FFFFFF',
  primaryDark: '#1747C8',
  primaryBg: '#EEF4FF',
  textSecondary: '#344054',
  inputBorder: '#D0D5DD',
  received: '#15803D', // green: money received
  receivedBg: '#ECFDF3',
  due: '#C2410C', // orange-red: money outstanding
  dueBg: '#FFF4ED',
  danger: '#B42318',
  dangerBg: '#FEF3F2',
  partial: '#B54708',
  partialBg: '#FFFAEB',
  sales: '#1F5EFF',
  salesBg: '#EEF4FF',
  online: '#6941C6',
  onlineBg: '#F4F3FF',
  overlay: 'rgba(16, 24, 40, 0.45)',
} as const;

/** Khata brand colours (teal), used on the login and lock screens (the rest of the app keeps `colors`). */
export const brand = { main: '#0F766E', cream: '#FFF4E0' } as const;

// Sized for a 360dp-wide phone (Galaxy S24 base: 360x780dp); larger phones just get more room.
export const spacing = { xs: 4, sm: 8, md: 12, lg: 14, xl: 20, xxl: 28 } as const;

/** Space between the content and the screen's side edges. iPhones are wider, so boxes need more to not look stretched. */
export const gutter = Platform.OS === 'ios' ? 20 : spacing.lg;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const font = {
  small: 12,
  body: 14,
  label: 13,
  title: 18,
  heading: 20,
  big: 24,
} as const;

/** Minimum touch target for large, easy buttons. */
export const touch = { minHeight: 46 } as const; // stays above the 44dp tap-target minimum
