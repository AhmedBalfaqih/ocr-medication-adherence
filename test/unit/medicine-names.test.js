import { afterEach, expect, test, vi } from 'vitest';
import { findMedicineName, prepareNames } from '@/features/ocr/medicine-names';

// Made up names only; the real list comes from scripts/build-medicine-names.js
const NAMES = prepareNames({
  anywhere: [
    'Vitamedol',
    'magnesiol',
    'Rapex',
    'Cofradine',
    'Cofradine Extra',
    'Selmoridan',
    'Selmoridin',
  ],
  wholeLine: ['Brufina', 'Forte', 'Ketodanol'],
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test('a name from the list is found, with its line', () => {
  expect(findMedicineName(['LIMITLESS', 'VITAMEDOL', '150mg'], NAMES)).toEqual({
    name: 'Vitamedol',
    lineIndex: 1,
    fillsLine: true,
  });
});

test('a word of 7 letters or more may be one letter off, a shorter one may not', () => {
  expect(findMedicineName(['VITAMEDL'], NAMES).name).toBe('Vitamedol');
  expect(findMedicineName(['MAGNESIL'], NAMES).name).toBe('Magnesiol');
  expect(findMedicineName(['RAPEZ'], NAMES)).toBeNull();
  expect(findMedicineName(['RAPEX'], NAMES).name).toBe('Rapex');
});

test('a list name inside a sentence is found, a whole line name only on its own line', () => {
  expect(findMedicineName(['Take with Vitamedol daily'], NAMES).name).toBe('Vitamedol');
  expect(findMedicineName(['Take one Brufina tablet'], NAMES)).toBeNull();
  expect(findMedicineName(['VITAMEDOL FORTE'], NAMES).name).toBe('Vitamedol');
  expect(findMedicineName(['Forte'], NAMES).name).toBe('Forte');
  expect(findMedicineName(['BRUFINA 400 ®'], NAMES).name).toBe('Brufina');
});

test('the closest match wins, then the higher line, then a longer name that starts with the other', () => {
  expect(findMedicineName(['VITAMEDL', 'RAPEX'], NAMES)).toEqual({
    name: 'Rapex',
    lineIndex: 1,
    fillsLine: true,
  });
  expect(findMedicineName(['RAPEX', 'VITAMEDOL'], NAMES)).toEqual({
    name: 'Rapex',
    lineIndex: 0,
    fillsLine: true,
  });
  expect(findMedicineName(['COFRADINE EXTRA'], NAMES).name).toBe('Cofradine Extra');
});

test('on one line the name printed first wins over a different longer name', () => {
  expect(findMedicineName(['RAPEX VITAMEDOL'], NAMES).name).toBe('Rapex');
  expect(findMedicineName(['VITAMEDOL RAPEX'], NAMES).name).toBe('Vitamedol');
});

test('a name that must fill its line is never matched one letter off', () => {
  expect(findMedicineName(['KETOFANOL'], NAMES)).toBeNull();
  expect(findMedicineName(['KETODANOL'], NAMES).name).toBe('Ketodanol');
});

test('a word one letter from two names matches neither, but an exact name still wins', () => {
  expect(findMedicineName(['SELMORIDEN'], NAMES)).toBeNull();
  expect(findMedicineName(['SELMORIDAN'], NAMES).name).toBe('Selmoridan');
});

test('a line with a short word left out is not filled by a whole line name', () => {
  expect(findMedicineName(['Forte a day'], NAMES)).toBeNull();
  expect(findMedicineName(['Use Forte'], NAMES)).toBeNull();
});

test('the result says whether the name fills its line', () => {
  expect(findMedicineName(['VITAMEDOL XR'], NAMES)).toEqual({
    name: 'Vitamedol',
    lineIndex: 0,
    fillsLine: false,
  });
  expect(findMedicineName(['VITAMEDOL ®'], NAMES)).toEqual({
    name: 'Vitamedol',
    lineIndex: 0,
    fillsLine: true,
  });
});

test('symbols, short words and numbers never match', () => {
  expect(findMedicineName(['®', 'mg', '500 mg', '-'], NAMES)).toBeNull();
  expect(findMedicineName([], NAMES)).toBeNull();
});

test('when the list cannot load there is no list, and the next scan tries again', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: false }));
  const { loadMedicineNames } = await import('@/features/ocr/medicine-names');
  expect(await loadMedicineNames()).toBeNull();

  vi.stubGlobal('fetch', async () => {
    throw new Error('offline');
  });
  expect(await loadMedicineNames()).toBeNull();

  const file = { anywhere: ['Vitamedol'], wholeLine: [] };
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => file }));
  const names = await loadMedicineNames();
  expect(findMedicineName(['VITAMEDOL'], names).name).toBe('Vitamedol');
});

test('a list file of the wrong shape counts as no list', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ names: [] }) }));
  const { loadMedicineNames } = await import('@/features/ocr/medicine-names');
  expect(await loadMedicineNames()).toBeNull();
});

test('a list that takes too long is given up, so the scan goes on', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const { loadMedicineNames } = await import('@/features/ocr/medicine-names');
  const loading = loadMedicineNames();
  await vi.advanceTimersByTimeAsync(10000);
  expect(await loading).toBeNull();
});

test('a loaded list is ready for the matcher', async () => {
  const file = { anywhere: ['Vitamedol'], wholeLine: [] };
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => file }));
  const { loadMedicineNames } = await import('@/features/ocr/medicine-names');
  const names = await loadMedicineNames();
  expect(findMedicineName(['VITAMEDOL'], names).name).toBe('Vitamedol');
});
