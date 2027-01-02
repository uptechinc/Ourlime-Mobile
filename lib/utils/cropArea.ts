type Size = { width: number; height: number };
/** Where the kept part sits in the photo: 0 is the left or top edge, 1 the right or bottom one. */
export type CropPosition = { x: number; y: number };

export const CROP_CENTRE: CropPosition = { x: 0.5, y: 0.5 };

const between = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The part of a photo that is kept, in the photo's own pixels. */
export function cropArea(photo: Size, aspect: number, zoom: number, position: CropPosition = CROP_CENTRE): { originX: number; originY: number; width: number; height: number } {
  const isWider = photo.width / photo.height > aspect;
  const scale = between(zoom, 1, 3);
  const width = (isWider ? photo.height * aspect : photo.width) / scale;
  const height = (isWider ? photo.height : photo.width / aspect) / scale;
  return {
    originX: Math.max(0, photo.width - width) * between(position.x, 0, 1),
    originY: Math.max(0, photo.height - height) * between(position.y, 0, 1),
    width,
    height,
  };
}

/** The largest frame of this shape that fits. */
export function cropFrame(aspect: number, maxWidth: number, maxHeight: number): Size {
  const width = Math.min(maxWidth, maxHeight * aspect);
  return { width, height: width / aspect };
}

/** The position after the photo was dragged this far on the screen. The photo follows the finger and stops at its edges. */
export function dragCrop(start: CropPosition, drag: CropPosition, photo: Size, frameWidth: number, aspect: number, zoom: number): CropPosition {
  const area = cropArea(photo, aspect, zoom);
  const pixelsPerPoint = area.width / frameWidth;
  const move = (from: number, distance: number, room: number): number => (room < 1 ? from : between(from - (distance * pixelsPerPoint) / room, 0, 1));
  return {
    x: move(start.x, drag.x, photo.width - area.width),
    y: move(start.y, drag.y, photo.height - area.height),
  };
}
