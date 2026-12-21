import {
  describe,
  expect,
  it,
} from 'vitest';

import { ColorUtil } from './ColorUtil';

describe('ColorUtil', () => {
  it('creates no colors for an empty gradient', () => {
    expect(ColorUtil.createGradient(0)).toEqual([]);
  });

  it('creates a single starting color for a one-color gradient', () => {
    const [color] = ColorUtil.createGradient(1);

    expect(color).toMatch(/^#[\da-f]{3}(?:[\da-f]{3})?$/i);
  });

  it('creates a deterministic gradient with the requested number of colors', () => {
    const gradient = ColorUtil.createGradient(3);

    expect(gradient).toHaveLength(3);
    expect(gradient.every((color) => /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(color))).toBe(true);
    expect(ColorUtil.createGradient(3)).toEqual(gradient);
    expect(new Set(gradient).size).toBe(3);
  });

  it.each([
    ['', true],
    ['-', true],
    ['NA', true],
    ['null', true],
    ['Canada', false],
  ])('recognizes missing metadata value %j as %s', (value, expected) => {
    expect(ColorUtil.isMissingValue(value)).toBe(expected);
  });

  it('uses the missing-value color for missing values and the indexed gradient color otherwise', () => {
    const gradient = ['#112233', '#445566'];

    expect(ColorUtil.getDeterministicColor(gradient, '', 1, '#ff0000')).toBe('#ff0000');
    expect(ColorUtil.getDeterministicColor(gradient, 'Canada', 1, '#ff0000')).toBe('#445566');
  });
});
