import { describe, expect, test } from 'bun:test';
import { cropArea, cropFrame, dragCrop } from './cropArea.ts';

const wide = { width: 2000, height: 1000 };
const tall = { width: 1000, height: 2000 };
const centre = { x: 0.5, y: 0.5 };

describe('cropArea', () => {
  test('keeps the middle when nothing was dragged', () => {
    expect(cropArea(wide, 1, 1)).toEqual({ originX: 500, originY: 0, width: 1000, height: 1000 });
    expect(cropArea(tall, 1, 2)).toEqual({ originX: 250, originY: 750, width: 500, height: 500 });
  });

  test('keeps the chosen part and never leaves the photo', () => {
    expect(cropArea(wide, 1, 1, { x: 1, y: 0.5 }).originX).toBe(1000);
    expect(cropArea(wide, 1, 1, { x: 4, y: -4 })).toEqual({ originX: 1000, originY: 0, width: 1000, height: 1000 });
  });
});

describe('cropFrame', () => {
  test('keeps its shape when the height is what limits it', () => {
    expect(cropFrame(1, 360, 520)).toEqual({ width: 360, height: 360 });
    expect(cropFrame(0.5, 360, 520)).toEqual({ width: 260, height: 520 });
  });
});

describe('dragCrop', () => {
  test('follows the finger: dragging right shows what is further left', () => {
    // 1000 photo pixels over 500 points; 1000 pixels of room.
    expect(dragCrop(centre, { x: 100, y: 0 }, wide, 500, 1, 1)).toEqual({ x: 0.3, y: 0.5 });
    expect(dragCrop(centre, { x: -9999, y: 40 }, wide, 500, 1, 1)).toEqual({ x: 1, y: 0.5 });
  });

  test('moves both ways when zoomed in', () => {
    const moved = dragCrop(centre, { x: 50, y: -50 }, { width: 1000, height: 1000 }, 500, 1, 2);
    expect(moved).toEqual({ x: 0.4, y: 0.6 });
  });
});
