/**
 * Layout sizes shared by every iPhone, iPad and Android tablet. Pure numbers, no React: the window can change at any
 * moment (rotation, iPad Split View, Stage Manager), so callers pass the current size instead of reading it once.
 */

/** Feeds, chats, profiles, settings and other reading screens. */
export const READABLE_COLUMN_WIDTH = 700;
/** Catalogues, courses, project boards and admin tables, which use the extra room for more columns. */
export const WIDE_COLUMN_WIDTH = 1024;
/** Bottom sheets. */
export const SHEET_MAX_WIDTH = 640;
/** Centred dialogs that had no width limit of their own. */
export const DIALOG_MAX_WIDTH = 560;

/** Under this much spare room a screen stays edge to edge: thin strips down the sides look like a mistake. */
const MIN_SPARE_WIDTH = 96;
const PHONE_MEDIA_HEIGHT = 330;
const TALLEST_MEDIA_HEIGHT = 540;
const WIDE_VIEWPORT_RATIO = 0.64;

/** Spread into a bottom sheet's style: full width on phones, a centred panel on tablets and phones held sideways. */
export const SHEET_COLUMN = { width: '100%', maxWidth: SHEET_MAX_WIDTH, alignSelf: 'center' } as const;
/** Spread into a dialog card's style. */
export const DIALOG_COLUMN = { width: '100%', maxWidth: DIALOG_MAX_WIDTH, alignSelf: 'center' } as const;

/** Market card widths by column count (the grid's gap is 10, so each share is a little under an even split). */
export const MARKET_CARD_SIZES = {
  2: { flexBasis: '47%', maxWidth: '49%' },
  3: { flexBasis: '31%', maxWidth: '32.5%' },
  4: { flexBasis: '23%', maxWidth: '24.4%' },
} as const;

/** Width of a screen's centred column: the whole window until there is real room to spare beside it. */
export function getColumnWidth(windowWidth: number, maxWidth: number): number {
  return windowWidth - maxWidth < MIN_SPARE_WIDTH ? windowWidth : maxWidth;
}

/** Space on each side of a sheet pinned with left and right (maxWidth would leave it against the left edge). */
export function getSheetSideInset(windowWidth: number): number {
  return Math.max(0, Math.floor((windowWidth - SHEET_MAX_WIDTH) / 2));
}

/** Size of one tile in a wrapping grid, rounded down so the last tile of a row never wraps. */
export function getGridTileWidth(contentWidth: number, columns: number, sidePadding: number, gap: number): number {
  return Math.floor((contentWidth - sidePadding * 2 - gap * (columns - 1)) / columns);
}

/** Lime and repost thumbnails (9:16). */
export function getLimeGridColumns(contentWidth: number): number {
  if (contentWidth >= 900) return 4;
  return contentWidth >= 600 ? 3 : 2;
}

/** Square photo and video tiles. */
export function getGalleryColumns(contentWidth: number): number {
  return contentWidth >= 600 ? 4 : 3;
}

/** Discover's sideways community cards: most of a phone, never wider than a card needs. */
export function getDiscoverCardWidth(contentWidth: number): number {
  return Math.min(contentWidth * 0.72, 320);
}

export function getMarketColumns(contentWidth: number): 2 | 3 | 4 {
  if (contentWidth >= 900) return 4;
  return contentWidth >= 600 ? 3 : 2;
}

/** Course cards in the catalogue and on the E-Learning home: one column on phones, two from 600, three from 900. */
export function getCourseColumns(contentWidth: number): 1 | 2 | 3 {
  if (contentWidth >= 900) return 3;
  return contentWidth >= 600 ? 2 : 1;
}

const NARROWEST_TABLE_CELL = 170;

/** A table column in a lesson or article: wide enough to read (the table then scrolls sideways), stretched to fill a wider page. */
export function getTableCellWidth(availableWidth: number, columns: number): number {
  return Math.max(NARROWEST_TABLE_CELL, Math.floor(availableWidth / Math.max(1, columns)));
}

/** A post's photo or video: 330 on phones, taller as the post widens, never most of a short (landscape) window. */
export function getPostMediaHeight(mediaWidth: number, windowHeight: number): number {
  return Math.round(Math.max(PHONE_MEDIA_HEIGHT, Math.min(mediaWidth * 0.72, windowHeight * 0.6, TALLEST_MEDIA_HEIGHT)));
}

const SHORTEST_WHOLE_IMAGE = 120;
const TALLEST_WHOLE_IMAGE = 760;

/** A picture shown whole at full width: its own height, up to most of the window (a taller one is fitted, not cropped). */
export function getWholeImageHeight(width: number, windowHeight: number, aspect: number): number {
  const limit = Math.max(PHONE_MEDIA_HEIGHT, Math.min(windowHeight * 0.7, TALLEST_WHOLE_IMAGE));
  const natural = Number.isFinite(aspect) && aspect > 0 ? width / aspect : PHONE_MEDIA_HEIGHT;
  return Math.round(Math.max(SHORTEST_WHOLE_IMAGE, Math.min(natural, limit)));
}

/** Vertical videos fill a phone; on a wider area filling would cut off the top and bottom, so they are fitted. */
export function getVerticalVideoFit(width: number, height: number): 'contain' | 'cover' {
  return height > 0 && width >= 600 && width / height > WIDE_VIEWPORT_RATIO ? 'contain' : 'cover';
}

/** A Lime at least this wide for its height (4:5, square, landscape) is shown whole in the middle instead of filling the screen. */
const TALL_VIDEO_MAX_ASPECT = 0.7;
/** The most empty space above a tall Lime; past this it fills the screen and loses a little off each side instead. */
const TALL_VIDEO_MAX_SPACE_ABOVE = 0.16;

type LimeVideoFrame = { top: number; fit: 'contain' | 'cover' };

/**
 * Where a Lime's video sits. Tall videos are shown full width and resting on the tab bar, so the small space left over is
 * behind the clock and words burned into the top of the picture land under the tabs, not behind them.
 */
export function getLimeVideoFrame(width: number, height: number, aspect: number): LimeVideoFrame {
  if (height <= 0) return { top: 0, fit: 'cover' };
  if (getVerticalVideoFit(width, height) === 'contain' || aspect > TALL_VIDEO_MAX_ASPECT) return { top: 0, fit: 'contain' };
  const spaceAbove = Math.floor(height - width / aspect);
  return { top: spaceAbove > 0 && spaceAbove <= height * TALL_VIDEO_MAX_SPACE_ABOVE ? spaceAbove : 0, fit: 'cover' };
}

/** The Limes button column: four buttons with a count (50) and four without (36), above the seek bar and below the top bar. */
const LIME_RAIL_BUTTONS = 8;
const LIME_RAIL_BUTTON_HEIGHT = 50;
const LIME_RAIL_CONTENT_HEIGHT = 4 * LIME_RAIL_BUTTON_HEIGHT + 4 * 36;
const LIME_RAIL_COLUMN_WIDTH = 52;
const LIME_RAIL_GAP = 12;
const LIME_RAIL_MIN_GAP = 2;
/** Height of the strip at the bottom of a Lime that drags the seek bar; buttons and text stay above it. */
export const LIME_SEEK_STRIP = 24;
const LIME_TOP_BAR_HEIGHT = 58;

type LimeRailLayout = { gap: number; columns: number; height?: number; width?: number };

/** Short screens close the gaps first (iPhone SE), then use more columns (phones held sideways), so no button hides under the top bar. */
export function getLimeRailLayout(viewportHeight: number, topInset: number): LimeRailLayout {
  const available = viewportHeight - topInset - LIME_TOP_BAR_HEIGHT - LIME_SEEK_STRIP;
  const spareGap = Math.floor((available - LIME_RAIL_CONTENT_HEIGHT) / (LIME_RAIL_BUTTONS - 1));
  if (spareGap >= LIME_RAIL_MIN_GAP) return { gap: Math.min(LIME_RAIL_GAP, spareGap), columns: 1 };
  const rows = Math.max(2, Math.floor((available + LIME_RAIL_MIN_GAP) / (LIME_RAIL_BUTTON_HEIGHT + LIME_RAIL_MIN_GAP)));
  const columns = Math.ceil(LIME_RAIL_BUTTONS / rows);
  return {
    gap: LIME_RAIL_MIN_GAP,
    columns,
    height: rows * (LIME_RAIL_BUTTON_HEIGHT + LIME_RAIL_MIN_GAP),
    width: columns * (LIME_RAIL_COLUMN_WIDTH + LIME_RAIL_MIN_GAP),
  };
}
