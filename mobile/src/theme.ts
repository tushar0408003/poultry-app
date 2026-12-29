import { Platform } from 'react-native';

export const colors = {
  canvas: '#F4F6F6', // the page; `background` is the white cards, rows and inputs on it
  background: '#FFFFFF',
  surface: '#EBEFEF',
  border: '#E0E6E5',
  text: '#14201F',
  textMuted: '#5C6B69',
  primary: '#0F766E', // brand teal, the one action colour; also in app.json and scripts/generate-icons.mjs
  primaryText: '#FFFFFF',
  primaryDark: '#0B5A54',
  primaryBg: '#E3F1EF',
  onPrimaryMuted: '#E0F2EF',
  textSecondary: '#354442',
  inputBorder: '#CBD4D2',
  received: '#15803D', // green: money received
  receivedBg: '#ECFDF3',
  due: '#C2410C', // orange-red: money outstanding
  dueBg: '#FFF4ED',
  danger: '#B42318',
  dangerBg: '#FEF3F2',
  partial: '#B54708',
  partialBg: '#FFFAEB',
  sales: '#14201F', // plain ink: only received and due money is coloured
  salesBg: '#EBEFEF',
  online: '#6941C6',
  onlineBg: '#F4F3FF',
  overlay: 'rgba(20, 32, 31, 0.5)',
} as const;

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
