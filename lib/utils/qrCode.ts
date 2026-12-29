/** A small QR code maker (byte mode, medium error correction, up to 213 characters), drawn by components/ui/QrCode.tsx. */

/** Per version, from 1: error correction bytes per block, then [number of blocks, data bytes in each] groups. */
const BLOCKS: readonly { correction: number; groups: readonly (readonly [count: number, dataLength: number])[] }[] = [
  { correction: 10, groups: [[1, 16]] },
  { correction: 16, groups: [[1, 28]] },
  { correction: 26, groups: [[1, 44]] },
  { correction: 18, groups: [[2, 32]] },
  { correction: 24, groups: [[2, 43]] },
  { correction: 16, groups: [[4, 27]] },
  { correction: 18, groups: [[4, 31]] },
  { correction: 22, groups: [[2, 38], [2, 39]] },
  { correction: 22, groups: [[3, 36], [2, 37]] },
  { correction: 26, groups: [[4, 43], [1, 44]] },
];
/** Middles of the small alignment squares, per version. */
const ALIGNMENT: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

type Grid = boolean[][];
const emptyGrid = (size: number): Grid => Array.from({ length: size }, () => Array.from({ length: size }, () => false));

/** Multiplication in the field QR codes calculate in. */
function multiply(left: number, right: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((right >>> bit) & 1) * left;
  }
  return product & 0xff;
}

function correctionBytes(data: readonly number[], length: number): number[] {
  const divisor = Array.from({ length }, (_, index): number => (index === length - 1 ? 1 : 0));
  let root = 1;
  for (let step = 0; step < length; step += 1) {
    for (let index = 0; index < length; index += 1) divisor[index] = multiply(divisor[index] ?? 0, root) ^ (divisor[index + 1] ?? 0);
    root = multiply(root, 2);
  }
  const rest = Array.from({ length }, () => 0);
  data.forEach((byte) => {
    const factor = byte ^ (rest.shift() ?? 0);
    rest.push(0);
    divisor.forEach((coefficient, index) => { rest[index] = (rest[index] ?? 0) ^ multiply(coefficient, factor); });
  });
  return rest;
}

/** The text as the bytes of the code: data and error correction, interleaved. */
function codeBytes(bytes: Uint8Array, version: number): number[] {
  const { correction, groups } = BLOCKS[version - 1];
  const capacity = groups.reduce((sum, [count, length]) => sum + count * length, 0);
  const bits: number[] = [];
  const add = (value: number, length: number): void => { for (let bit = length - 1; bit >= 0; bit -= 1) bits.push((value >>> bit) & 1); };
  add(4, 4);
  add(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => add(byte, 8));
  add(0, Math.min(4, capacity * 8 - bits.length));
  add(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let index = 0; index < bits.length; index += 8) data.push(bits.slice(index, index + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  let offset = 0;
  const blocks = groups.flatMap(([count, length]) => Array.from({ length: count }, () => {
    const block = data.slice(offset, offset + length);
    offset += length;
    return block;
  }));
  const corrections = blocks.map((block) => correctionBytes(block, correction));
  const interleave = (parts: number[][]): number[] => Array.from({ length: Math.max(...parts.map((part) => part.length)) }, (_, index) => parts.flatMap((part) => (index < part.length ? [part[index]] : []))).flat();
  return [...interleave(blocks), ...interleave(corrections)];
}

const MASKS: readonly ((row: number, column: number) => boolean)[] = [
  (row, column) => (row + column) % 2 === 0,
  (row) => row % 2 === 0,
  (_row, column) => column % 3 === 0,
  (row, column) => (row + column) % 3 === 0,
  (row, column) => (Math.floor(row / 2) + Math.floor(column / 3)) % 2 === 0,
  (row, column) => ((row * column) % 2) + ((row * column) % 3) === 0,
  (row, column) => (((row * column) % 2) + ((row * column) % 3)) % 2 === 0,
  (row, column) => (((row + column) % 2) + ((row * column) % 3)) % 2 === 0,
];

/** How hard a code is to read: long runs, blocks, marks that look like corners, and too much of one colour. */
function penaltyOf(grid: Grid): number {
  const size = grid.length;
  let penalty = 0;
  const lines = [...grid, ...grid.map((_, column) => grid.map((row) => row[column]))];
  lines.forEach((line) => {
    const text = line.map((isDark) => (isDark ? '1' : '0')).join('');
    (text.match(/0{5,}|1{5,}/g) ?? []).forEach((run) => { penalty += run.length - 2; });
    for (let index = 0; index + 11 <= size; index += 1) {
      const part = text.slice(index, index + 11);
      if (part === '10111010000' || part === '00001011101') penalty += 40;
    }
  });
  for (let row = 0; row + 1 < size; row += 1) {
    for (let column = 0; column + 1 < size; column += 1) {
      if (grid[row][column] === grid[row][column + 1] && grid[row][column] === grid[row + 1][column] && grid[row][column] === grid[row + 1][column + 1]) penalty += 3;
    }
  }
  const dark = grid.flat().filter(Boolean).length;
  return penalty + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

/** Rows of dark (true) and light squares, without the empty edge around them; null when the text is too long. */
export function makeQrCode(text: string): Grid | null {
  const bytes = new TextEncoder().encode(text);
  const version = BLOCKS.findIndex(({ groups }, index) => bytes.length + (index + 1 < 10 ? 2 : 3) <= groups.reduce((sum, [count, length]) => sum + count * length, 0)) + 1;
  if (version === 0) return null;
  const size = version * 4 + 17;
  const grid = emptyGrid(size);
  const isFixed = emptyGrid(size);
  const fix = (row: number, column: number, isDark: boolean): void => {
    if (row < 0 || column < 0 || row >= size || column >= size) return;
    grid[row][column] = isDark;
    isFixed[row][column] = true;
  };

  for (let index = 0; index < size; index += 1) {
    fix(6, index, index % 2 === 0);
    fix(index, 6, index % 2 === 0);
  }
  [[3, 3], [3, size - 4], [size - 4, 3]].forEach(([middleRow, middleColumn]) => {
    for (let row = -4; row <= 4; row += 1) {
      for (let column = -4; column <= 4; column += 1) {
        const ring = Math.max(Math.abs(row), Math.abs(column));
        fix(middleRow + row, middleColumn + column, ring !== 2 && ring !== 4);
      }
    }
  });
  const middles = ALIGNMENT[version - 1];
  const last = middles[middles.length - 1];
  middles.forEach((middleRow) => middles.forEach((middleColumn) => {
    if ((middleRow === 6 && middleColumn === 6) || (middleRow === 6 && middleColumn === last) || (middleRow === last && middleColumn === 6)) return;
    for (let row = -2; row <= 2; row += 1) {
      for (let column = -2; column <= 2; column += 1) fix(middleRow + row, middleColumn + column, Math.max(Math.abs(row), Math.abs(column)) !== 1);
    }
  }));

  const drawFormat = (mask: number): void => {
    // Medium error correction is 00, so the five data bits are the mask.
    let rest = mask;
    for (let step = 0; step < 10; step += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const format = ((mask << 10) | rest) ^ 0x5412;
    const bit = (index: number): boolean => ((format >>> index) & 1) === 1;
    for (let index = 0; index <= 5; index += 1) fix(index, 8, bit(index));
    fix(7, 8, bit(6));
    fix(8, 8, bit(7));
    fix(8, 7, bit(8));
    for (let index = 9; index < 15; index += 1) fix(8, 14 - index, bit(index));
    for (let index = 0; index < 8; index += 1) fix(8, size - 1 - index, bit(index));
    for (let index = 8; index < 15; index += 1) fix(size - 15 + index, 8, bit(index));
    fix(size - 8, 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    let rest = version;
    for (let step = 0; step < 12; step += 1) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let index = 0; index < 18; index += 1) {
      const isDark = ((bits >>> index) & 1) === 1;
      const far = size - 11 + (index % 3);
      const near = Math.floor(index / 3);
      fix(near, far, isDark);
      fix(far, near, isDark);
    }
  }

  const bits = codeBytes(bytes, version).flatMap((byte) => Array.from({ length: 8 }, (_, index) => ((byte >>> (7 - index)) & 1) === 1));
  let next = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    // The column of the timing line is skipped.
    if (right === 6) right = 5;
    const isUpward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const row = isUpward ? size - 1 - step : step;
      [right, right - 1].forEach((column) => {
        if (isFixed[row][column]) return;
        grid[row][column] = bits[next] ?? false;
        next += 1;
      });
    }
  }

  let best: { grid: Grid; penalty: number } | null = null;
  for (let mask = 0; mask < MASKS.length; mask += 1) {
    drawFormat(mask);
    const masked = grid.map((line, row) => line.map((isDark, column) => (isFixed[row][column] ? isDark : isDark !== MASKS[mask](row, column))));
    const penalty = penaltyOf(masked);
    if (!best || penalty < best.penalty) best = { grid: masked, penalty };
  }
  return best?.grid ?? null;
}
