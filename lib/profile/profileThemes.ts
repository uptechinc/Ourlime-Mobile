/**
 * Profile background presets, shared by the website (lib/profile/profileThemes.ts) and the app
 * (Ourlime-Mobile/lib/profile/profileThemes.ts). The two files must stay byte-identical:
 * `node scripts/check-profile-themes.cjs` in the website repo fails when they differ.
 *
 * users/{uid}.profileTheme stores only { kind, value, effects, updatedAt }; `value` is a preset id from this list, never
 * free CSS (firestore.rules validProfileTheme). Floating elements are small SVG shapes drawn from the paths below.
 * Each preset's text colours keep at least 4.5:1 contrast against every one of its background stops.
 */

export type ProfileThemeKind = 'default' | 'color' | 'gradient' | 'seasonal';

export type ProfileTheme = {
	kind: ProfileThemeKind;
	value: string;
	effects: boolean;
};

export type FloatingShapePart = {
	d: string;
	fill?: string;
	stroke?: string;
	strokeWidth?: number;
};

/** A floating element drawn in a 24 x 24 box. */
export type FloatingShape = {
	id: string;
	parts: FloatingShapePart[];
};

export type ProfileThemePreset = {
	id: string;
	kind: ProfileThemeKind;
	label: string;
	/** Background stops, top-left to bottom-right. A solid colour has one stop. */
	stops: string[];
	/** Text drawn straight on the background. */
	text: string;
	/** Secondary text drawn straight on the background. */
	mutedText: string;
	/** Floating elements, empty when the preset has none. */
	shapes: FloatingShape[];
	/** Months (1-12) when the picker shows a "Seasonal" tag. */
	seasonMonths: number[];
};

export type FloatingElement = {
	key: string;
	shape: FloatingShape;
	/** Horizontal position, percent of the width. */
	left: number;
	/** Vertical position, percent of the height. */
	top: number;
	/** Size in px. */
	size: number;
	/** Seconds for one drift cycle. */
	duration: number;
	/** Seconds before the first cycle. */
	delay: number;
	rotate: number;
	opacity: number;
};

export const DEFAULT_PROFILE_THEME: ProfileTheme = { kind: 'default', value: 'default', effects: false };

/** Circle as a path, so every shape is drawn the same way on both platforms. */
function circle(cx: number, cy: number, r: number): string {
	return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
}

const PALM_LEAF: FloatingShape = {
	id: 'palm-leaf',
	parts: [
		{ d: 'M12 2C7 6 5 11 6 22c1-6 4-10 6-12 2 2 5 6 6 12 1-11-1-16-6-20z', fill: '#6ee7b7' },
		{ d: 'M12 4v17', stroke: '#065f46', strokeWidth: 1 },
	],
};

const HIBISCUS: FloatingShape = {
	id: 'hibiscus',
	parts: [
		{ d: circle(12, 6.5, 4.5), fill: '#fb7185' },
		{ d: circle(17.2, 10.4, 4.5), fill: '#f43f5e' },
		{ d: circle(15.2, 16.6, 4.5), fill: '#fb7185' },
		{ d: circle(8.8, 16.6, 4.5), fill: '#f43f5e' },
		{ d: circle(6.8, 10.4, 4.5), fill: '#fb7185' },
		{ d: circle(12, 12, 2.2), fill: '#fde68a' },
	],
};

const FEATHER: FloatingShape = {
	id: 'feather',
	parts: [
		{ d: 'M20 3C12 4 6 10 4 20l1 1c3-6 7-10 11-13-3 4-6 7-8 11 7-2 11-9 12-17z', fill: '#fbbf24' },
		{ d: 'M18 6C12 10 8 15 5 21', stroke: '#be185d', strokeWidth: 1 },
	],
};

const CONFETTI: FloatingShape = {
	id: 'confetti',
	parts: [
		{ d: 'M3 8l5-2 1 2.5-5 2z', fill: '#facc15' },
		{ d: 'M14 4l4 3-1.5 2-4-3z', fill: '#22d3ee' },
		{ d: 'M10 15l5 1-0.5 2.6-5-1z', fill: '#a3e635' },
		{ d: circle(19, 17, 1.8), fill: '#f9a8d4' },
	],
};

const STEELPAN_NOTE: FloatingShape = {
	id: 'steelpan-note',
	parts: [{ d: 'M9 18a3 3 0 1 1-2-2.8V5l10-2v11a3 3 0 1 1-2-2.8V6.5l-6 1.2V18z', fill: '#fde68a' }],
};

const SNOWFLAKE: FloatingShape = {
	id: 'snowflake',
	parts: [{ d: 'M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5', stroke: '#ffffff', strokeWidth: 1.6 }],
};

const ORNAMENT: FloatingShape = {
	id: 'lime-ornament',
	parts: [
		{ d: circle(12, 14, 7), fill: '#a3e635' },
		{ d: 'M10 4.5h4v3h-4z', fill: '#facc15' },
		{ d: 'M6 13.5c4 2 8 2 12 0', stroke: '#ffffff', strokeWidth: 1 },
	],
};

export const PROFILE_THEME_PRESETS: ProfileThemePreset[] = [
	{ id: 'mint', kind: 'color', label: 'Mint', stops: ['#ecfdf5'], text: '#064e3b', mutedText: '#065f46', shapes: [], seasonMonths: [] },
	{ id: 'sand', kind: 'color', label: 'Sand', stops: ['#fef3c7'], text: '#451a03', mutedText: '#78350f', shapes: [], seasonMonths: [] },
	{ id: 'ocean', kind: 'color', label: 'Ocean', stops: ['#0c4a6e'], text: '#ffffff', mutedText: '#e0f2fe', shapes: [], seasonMonths: [] },
	{ id: 'night', kind: 'color', label: 'Night', stops: ['#0f172a'], text: '#f8fafc', mutedText: '#cbd5e1', shapes: [], seasonMonths: [] },
	{ id: 'lime-sunrise', kind: 'gradient', label: 'Lime Sunrise', stops: ['#ecfccb', '#fef9c3', '#ffedd5'], text: '#1a2e05', mutedText: '#365314', shapes: [], seasonMonths: [] },
	{ id: 'caribbean-sea', kind: 'gradient', label: 'Caribbean Sea', stops: ['#0e7490', '#155e75', '#164e63'], text: '#ffffff', mutedText: '#cffafe', shapes: [], seasonMonths: [] },
	{ id: 'dusk', kind: 'gradient', label: 'Dusk', stops: ['#312e81', '#581c87', '#831843'], text: '#ffffff', mutedText: '#f5d0fe', shapes: [], seasonMonths: [] },
	{ id: 'tropical', kind: 'seasonal', label: 'Tropical', stops: ['#065f46', '#047857', '#0f766e'], text: '#ffffff', mutedText: '#d1fae5', shapes: [PALM_LEAF, HIBISCUS], seasonMonths: [] },
	{ id: 'carnival', kind: 'seasonal', label: 'Carnival', stops: ['#7c2d12', '#9d174d', '#581c87'], text: '#ffffff', mutedText: '#fce7f3', shapes: [FEATHER, CONFETTI, STEELPAN_NOTE], seasonMonths: [1, 2, 3] },
	{ id: 'christmas', kind: 'seasonal', label: 'Christmas', stops: ['#14532d', '#166534', '#7f1d1d'], text: '#ffffff', mutedText: '#dcfce7', shapes: [SNOWFLAKE, ORNAMENT], seasonMonths: [12] },
];

const PRESET_BY_ID = new Map(PROFILE_THEME_PRESETS.map((preset) => [preset.id, preset]));
const THEME_KINDS: ProfileThemeKind[] = ['default', 'color', 'gradient', 'seasonal'];

/** The preset a stored theme points at, or null for the default look (or an unknown id). */
export function getProfileThemePreset(theme: ProfileTheme | null | undefined): ProfileThemePreset | null {
	if (!theme || theme.kind === 'default') return null;
	const preset = PRESET_BY_ID.get(theme.value);
	return preset && preset.kind === theme.kind ? preset : null;
}

/** Reads users/{uid}.profileTheme defensively; anything malformed falls back to the default look. */
export function parseProfileTheme(value: unknown): ProfileTheme {
	if (!value || typeof value !== 'object') return DEFAULT_PROFILE_THEME;
	const record = value as Record<string, unknown>;
	const kind = THEME_KINDS.find((candidate) => candidate === record.kind);
	const themeValue = typeof record.value === 'string' ? record.value : '';
	if (!kind || kind === 'default') return DEFAULT_PROFILE_THEME;
	const theme: ProfileTheme = { kind, value: themeValue, effects: record.effects === true };
	return getProfileThemePreset(theme) ? theme : DEFAULT_PROFILE_THEME;
}

export function themeForPreset(preset: ProfileThemePreset, effects: boolean): ProfileTheme {
	return { kind: preset.kind, value: preset.id, effects: preset.shapes.length > 0 && effects };
}

/** Whether a preset is in season (shows the "Seasonal" tag). Months are 1-12. */
export function isProfileThemeInSeason(preset: ProfileThemePreset, date: Date): boolean {
	return preset.seasonMonths.includes(date.getMonth() + 1);
}

/** A repeatable scatter of floating elements, so the web and the app place them the same way. */
export function floatingElementsFor(preset: ProfileThemePreset, count: number): FloatingElement[] {
	if (!preset.shapes.length || count <= 0) return [];
	let seed = 0;
	for (const character of preset.id) seed = (seed * 31 + character.charCodeAt(0)) >>> 0;
	const next = (): number => {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	return Array.from({ length: count }, (_, index) => {
		const shape = preset.shapes[index % preset.shapes.length];
		// Spread across columns so elements do not bunch up, then jitter inside each column.
		const column = (index + 0.5) / count;
		return {
			key: `${preset.id}-${index}`,
			shape,
			left: Math.round((column * 92 + next() * 6) * 10) / 10,
			top: Math.round(next() * 88 * 10) / 10,
			size: Math.round(18 + next() * 18),
			duration: Math.round(14 + next() * 12),
			delay: Math.round(next() * 8 * 10) / 10,
			rotate: Math.round(next() * 360),
			opacity: Math.round((0.35 + next() * 0.3) * 100) / 100,
		};
	});
}

function channel(value: number): number {
	const scaled = value / 255;
	return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
	const clean = hex.replace('#', '');
	const red = parseInt(clean.slice(0, 2), 16);
	const green = parseInt(clean.slice(2, 4), 16);
	const blue = parseInt(clean.slice(4, 6), 16);
	return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(first: string, second: string): number {
	const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
	return (lighter + 0.05) / (darker + 0.05);
}

/** The lowest contrast of the preset's text colours against any of its stops (must be at least 4.5). */
export function minimumTextContrast(preset: ProfileThemePreset): number {
	return Math.min(...preset.stops.flatMap((stop) => [contrastRatio(preset.text, stop), contrastRatio(preset.mutedText, stop)]));
}
