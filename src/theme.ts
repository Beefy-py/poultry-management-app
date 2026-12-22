// Colours, spacing, corner sizes and type shared by all screens.
export const C = {
  bg: '#E9EAEC', // screen
  card: '#FFFFFF',
  inset: '#F3F4F5', // panels and fields inside a card
  line: '#E3E5E8',
  text: '#14171C',
  muted: '#5F656D',
  faint: '#8B9199', // placeholders and icons that are off
  ink: '#14171C', // main accent: buttons, chosen chips, tab bar
  inkSoft: '#2A2F37', // raised parts on ink
  onInk: '#FFFFFF',
  onInkMuted: '#A9B0BA',
  // one colour per kind of data, used only for icons, fills and charts
  egg: '#F5A524',
  eggBg: '#FEF0D6',
  eggIcon: '#C77700',
  water: '#2F7DD1',
  waterBg: '#E1EDFA',
  waterSoft: '#A9CBEE',
  feed: '#3E9B57',
  feedBg: '#E1F2E5',
  warn: '#8A4F00',
  warnBg: '#FFEED0',
  error: '#B3261E',
  errorBg: '#FCE5E3',
  ok: '#1B7139',
  okBg: '#DDF3E3',
};

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const R = { card: 28, panel: 20, field: 14, pill: 999 };

/** Font families. Each weight is its own file, so use these instead of fontWeight. */
export const F = { regular: 'Geist-Regular', medium: 'Geist-Medium', semibold: 'Geist-SemiBold' };

/** Space to leave under scrolling content so the floating tab bar never covers it. */
export const TAB_BAR_SPACE = 104;
