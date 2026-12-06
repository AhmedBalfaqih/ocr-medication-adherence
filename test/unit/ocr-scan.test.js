import { expect, test } from 'vitest';
import { sureLines } from '@/features/ocr/ocr-scan';

// Made up reader output in the shape Tesseract.js gives with blocks turned on
function block(...paragraphs) {
  return { paragraphs: paragraphs.map((lines) => ({ lines })) };
}

function line(text, confidence) {
  return { text: `${text}\n`, confidence };
}

test('lines the reader is at least 60 percent sure of are kept, one per row', () => {
  const blocks = [block([line('VITAMEDOL', 96), line('Tablets 500 mg', 60)])];
  expect(sureLines(blocks)).toBe('VITAMEDOL\nTablets 500 mg');
});

test('lines under 60 percent are left out, as they are mostly foil texture and patterns', () => {
  const blocks = [block([line('RRR ®', 59), line('VITAMEDOL', 88), line('i She te ts', 12)])];
  expect(sureLines(blocks)).toBe('VITAMEDOL');
});

test('lines keep their order across blocks and paragraphs', () => {
  const blocks = [
    block([line('VITAMEDOL', 90)], [line('Tablets 500 mg', 80)]),
    block([line('Take as directed', 75)]),
  ];
  expect(sureLines(blocks)).toBe('VITAMEDOL\nTablets 500 mg\nTake as directed');
});

test('spaces around a line are trimmed and empty lines are left out', () => {
  const blocks = [block([line('  VITAMEDOL  ', 90), line('   ', 95)])];
  expect(sureLines(blocks)).toBe('VITAMEDOL');
});

test('no blocks, or no sure lines, give an empty text', () => {
  expect(sureLines(null)).toBe('');
  expect(sureLines([])).toBe('');
  expect(sureLines([block([line('Hyc', 20)])])).toBe('');
});
