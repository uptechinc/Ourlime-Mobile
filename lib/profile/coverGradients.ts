export type CoverGradient = { id: string; name: string; gradient: string };

/** The website's cover colours (lib/utils/gradients.ts). The CSS text is what is stored, so it must stay the same. */
export const COVER_GRADIENTS: CoverGradient[] = [
  { id: 'ocean', name: 'Ocean Breeze', gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' },
  { id: 'sunset', name: 'Sunset', gradient: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' },
  { id: 'forest', name: 'Forest', gradient: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' },
  { id: 'purple', name: 'Purple Dream', gradient: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)' },
  { id: 'orange', name: 'Orange Sunset', gradient: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' },
  { id: 'blue', name: 'Blue Sky', gradient: 'linear-gradient(135deg, #30cfd0 0%, #330867 100%)' },
  { id: 'green', name: 'Green Theme', gradient: 'linear-gradient(135deg, #01eb53 0%, #2dd4bf 100%)' },
  { id: 'pink', name: 'Pink Blush', gradient: 'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)' },
  { id: 'dark', name: 'Dark Mode', gradient: 'linear-gradient(135deg, #434343 0%, #000000 100%)' },
  { id: 'violet', name: 'Violet', gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' },
  { id: 'teal', name: 'Teal', gradient: 'linear-gradient(135deg, #2dd4bf 0%, #14b8a6 100%)' },
  { id: 'coral', name: 'Coral', gradient: 'linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%)' },
];

const DEFAULT_COLORS = ['#059669', '#10b981', '#34d399'] as const;

/** Colours of a website CSS gradient ("linear-gradient(135deg, #a, #b)"), or the default when none can be read. */
export function readGradientColors(gradient: string | null): readonly [string, string, ...string[]] {
  const [first, second, ...rest] = gradient?.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
  return first && second ? [first, second, ...rest] : DEFAULT_COLORS;
}
