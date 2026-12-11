// @vitest-environment node
import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  AminoAcidSymbol,
  NucleotideSymbol,
} from '../../models/palette.models';
import {
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE_COLORS,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE_COLORS,
  AMINO_ACID_SYMBOLS,
  NUCLEOTIDE_SYMBOLS,
} from '../../constants/palette';

import { PaletteUtil } from './PaletteUtil';

describe('PaletteUtil', () => {
  it('includes NO_DIFF in the editable nucleotide and amino-acid palettes', () => {
    expect(NUCLEOTIDE_SYMBOLS).toContain(NucleotideSymbol.NO_DIFF);
    expect(AMINO_ACID_SYMBOLS).toContain(AminoAcidSymbol.NO_DIFF);
    expect(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors[NucleotideSymbol.NO_DIFF])
      .toEqual(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE_COLORS[NucleotideSymbol.NO_DIFF]);
    expect(ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.NO_DIFF])
      .toEqual(ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE_COLORS[AminoAcidSymbol.NO_DIFF]);
  });

  it('accepts and normalizes a complete nucleotide palette', () => {
    expect(PaletteUtil.parseNucleotidePalette(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE)).toEqual({
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      name: 'Custom',
    });
  });

  it('accepts and normalizes a complete amino-acid palette', () => {
    expect(PaletteUtil.parseAminoAcidPalette(ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE)).toEqual({
      ...ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      name: 'Custom',
    });
  });

  it('accepts an optional schema URL on imported palettes', () => {
    const schemaUrl = 'https://example.test/assets/palette.schema.json';

    expect(PaletteUtil.parseNucleotidePalette({
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      $schema: schemaUrl,
    })).toMatchObject({
      $schema: schemaUrl,
      name: 'Custom',
    });
  });

  it('adds a default NO_DIFF color when importing a legacy palette', () => {
    const paletteColors = Object.fromEntries(
      Object.entries(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors)
        .filter(([symbol]) => symbol !== String(NucleotideSymbol.NO_DIFF)),
    );

    expect(PaletteUtil.parseNucleotidePalette({
      name: 'Legacy',
      paletteColors,
    }, ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE_COLORS[NucleotideSymbol.NO_DIFF])).toEqual({
      name: 'Custom',
      paletteColors: {
        ...paletteColors,
        [NucleotideSymbol.NO_DIFF]: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE_COLORS[NucleotideSymbol.NO_DIFF],
      },
    });
  });

  it('adds the amino-acid default NO_DIFF color when importing a legacy palette', () => {
    const paletteColors = Object.fromEntries(
      Object.entries(ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors)
        .filter(([symbol]) => symbol !== String(AminoAcidSymbol.NO_DIFF)),
    );

    expect(PaletteUtil.parseAminoAcidPalette({
      name: 'Legacy',
      paletteColors,
    }, ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE_COLORS[AminoAcidSymbol.NO_DIFF])).toEqual({
      name: 'Custom',
      paletteColors: {
        ...paletteColors,
        [AminoAcidSymbol.NO_DIFF]: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE_COLORS[AminoAcidSymbol.NO_DIFF],
      },
    });
  });

  it('rejects a non-string schema URL on imported palettes', () => {
    expect(() => PaletteUtil.parseNucleotidePalette({
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      $schema: 1,
    })).toThrow('Invalid nucleotide palette');
  });

  it('rejects palettes with missing symbols', () => {
    expect(() => PaletteUtil.parseNucleotidePalette({
      name: 'Incomplete',
      paletteColors: {},
    })).toThrow('Invalid nucleotide palette');
  });

  it('rejects palette entries with invalid colors', () => {
    expect(() => PaletteUtil.parseNucleotidePalette({
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      paletteColors: {
        ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors,
        A: {
          ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors.A,
          background: 'not-a-color',
        },
      },
    })).toThrow('Invalid nucleotide palette');
  });

  it('rejects a palette from the wrong symbol group', () => {
    expect(() => PaletteUtil.parseAminoAcidPalette(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE)).toThrow('Invalid amino-acid palette');
  });
});
