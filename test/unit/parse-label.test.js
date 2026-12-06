import { expect, test } from 'vitest';
import { prepareNames } from '@/features/ocr/medicine-names';
import { parseLabel } from '@/features/ocr/parse-label';

// Made up label text only; never a real product photo or a real person's data
const LABEL = 'VITAMEDOL\nTablets 500 mg\nTake as directed';

// A made up name list in the shape of public/medicine-names.json
const NAMES = prepareNames({ anywhere: ['Vitamedol', 'Light'], wholeLine: ['Brufina'] });

test('a dose is found in each common form, at the end or in the middle of a line', () => {
  for (const dose of ['500 mg', '0.5mg', '5 mL', '1,000 IU', '2.5%']) {
    expect(parseLabel(`VITAMEDOL\nStrength ${dose}`).dosage).toBe(dose);
    expect(parseLabel(`VITAMEDOL\n${dose} in each dose`).dosage).toBe(dose);
  }
});

test('the first dose is kept exactly as printed', () => {
  expect(parseLabel('VITAMEDOL\nEach tablet 0,5 MG').dosage).toBe('0,5 MG');
  expect(parseLabel('VITAMEDOL\nCapsules 1,000 IU').dosage).toBe('1,000 IU');
  expect(parseLabel(`${LABEL}\nNo more than 4 g a day`).dosage).toBe('500 mg');
});

test('a label with no dose leaves the dose empty', () => {
  expect(parseLabel('VITAMEDOL\nTake with 2 glasses of water\nBatch 7741').dosage).toBe('');
});

test('the name is the longest line of letters above the dose', () => {
  const result = parseLabel(
    '| 2 4 |\nRx\nVITAMEDOL FORTE\nTablets 500 mg\nTake as directed with food',
  );
  expect(result.name).toBe('VITAMEDOL FORTE');

  const longInstruction = parseLabel(
    'VITAMEDOL\nTablets 500 mg\nTake as directed by your pharmacist',
  );
  expect(longInstruction.name).toBe('VITAMEDOL');
});

test('stray symbols at the ends of the name are left out', () => {
  expect(parseLabel('VITAMEDOL ©\nTablets 500 mg').name).toBe('VITAMEDOL');
  expect(parseLabel('VITAMEDOL®\nTablets 500 mg').name).toBe('VITAMEDOL');
  expect(parseLabel('‘VITAMEDOL”.\nTablets 500 mg').name).toBe('VITAMEDOL');
  expect(parseLabel('| VITAMEDOL FORTE -\nTablets 500 mg').name).toBe('VITAMEDOL FORTE');
});

test('brackets and marks inside the name are kept', () => {
  expect(parseLabel('VITAMEDOL (VITAMIN D)\nTablets 500 mg').name).toBe('VITAMEDOL (VITAMIN D)');
  expect(parseLabel('CO-VITAMEDOL D3\nTablets 500 mg').name).toBe('CO-VITAMEDOL D3');
});

test('notes hold the other lines but not the name', () => {
  expect(parseLabel(LABEL).notes).toBe('Tablets 500 mg\nTake as directed');
});

test('a later line that repeats the name stays in the notes', () => {
  expect(parseLabel('VITAMEDOL FORTE TABLETS\nTablets 500 mg\nVITAMEDOL FORTE TABLETS').notes).toBe(
    'Tablets 500 mg\nVITAMEDOL FORTE TABLETS',
  );
});

test('short scraps with no dose are left out of the notes', () => {
  const text = 'VITAMEDOL\nTablets 500 mg\nduction\nous\ned by\n®\noe © Ope\nTake as directed';
  expect(parseLabel(text).notes).toBe('Tablets 500 mg\nTake as directed');
});

test('a short line with a dose stays in the notes', () => {
  expect(parseLabel('VITAMEDOL\n150mg\nCaffeine 65mg\n48 film').notes).toBe('150mg\nCaffeine 65mg');
});

test('notes are capped at 500 characters', () => {
  const warning = 'Keep out of reach of children. '.repeat(30);
  const result = parseLabel(`${LABEL}\n${warning}`);
  expect(result.notes.length).toBeLessThanOrEqual(500);
  expect(result.notes.startsWith('Tablets 500 mg\nTake as directed\nKeep out of reach')).toBe(true);
});

test('the text fills the three fields and nothing else', () => {
  expect(parseLabel(LABEL)).toEqual({
    name: 'VITAMEDOL',
    dosage: '500 mg',
    notes: 'Tablets 500 mg\nTake as directed',
  });
});

test('with a name list, the name comes from the list and its line stays out of the notes', () => {
  const text = 'LIMITLESS\nVITAMEDL\n150 mg tablets\nTake one tablet twice a day';
  expect(parseLabel(text, NAMES)).toEqual({
    name: 'Vitamedol',
    dosage: '150 mg',
    notes: '150 mg tablets\nTake one tablet twice a day',
  });
});

test('with no list, the plain rules fill the fields', () => {
  expect(parseLabel(LABEL, null)).toEqual(parseLabel(LABEL));
  expect(parseLabel(LABEL, null).name).toBe('VITAMEDOL');
});

test('with no match in the list, the plain rules fill the name', () => {
  expect(parseLabel('TESTAMOL\n500 mg tablets', NAMES).name).toBe('TESTAMOL');
});

test('a list name on the dose line leaves the dose as printed', () => {
  expect(parseLabel('Rx\nVITAMEDOL 0,5 MG', NAMES)).toEqual({
    name: 'Vitamedol',
    dosage: '0,5 MG',
    notes: '',
  });
});

test('a list name below the dose is never the name', () => {
  expect(parseLabel('TESTAMOL\n200 mg capsules\nProtect from light', NAMES).name).toBe('TESTAMOL');
});

test('a list name inside an instruction of five words or more is never the name', () => {
  expect(parseLabel('TESTAMOL FORTE TABLETS\n20 tablets\nNo light for a day', NAMES).name).toBe(
    'TESTAMOL FORTE TABLETS',
  );
});

test('a list name with its dose on the same line still fills the line', () => {
  expect(parseLabel('BRUFINA 400 mg\nTake one tablet', NAMES).name).toBe('Brufina');
});

test('words beside a list name, such as XR, stay in the notes', () => {
  expect(parseLabel('VITAMEDOL XR\n500 mg tablets', NAMES)).toEqual({
    name: 'Vitamedol',
    dosage: '500 mg',
    notes: 'VITAMEDOL XR\n500 mg tablets',
  });
});

test('empty text gives empty fields', () => {
  for (const text of ['', '  \n \n', undefined]) {
    expect(parseLabel(text)).toEqual({ name: '', dosage: '', notes: '' });
  }
});
