// FR8 CIR4 Turn the text read from a label into draft fields that the patient checks

import { findMedicineName } from '@/features/ocr/medicine-names';

// The name is looked for in this many lines at the top of the label
const NAME_LINES = 3;

// A line with more words is an instruction, such as "Keep this medicine out of reach"
const NAME_MAX_WORDS = 4;

const NOTES_MAX_LENGTH = 500;

// Scraps of small print come out as one or two words; instructions are longer
const NOTE_MIN_WORDS = 3;

// 500 mg, 0.5mg, 5 mL, 1,000 IU or 2.5%; the % sign needs no word boundary after it
const DOSE_PATTERN = /\b\d+([.,]\d+)?\s?((mg|mcg|µg|g|ml|IU)\b|%)/i;

// Every dose in a line, taken out before the name list is searched
const ALL_DOSES = new RegExp(DOSE_PATTERN.source, 'gi');

// Anything but a letter, a digit or a bracket at the start or the end, such as "©" or "®"
const STRAY_SYMBOLS = /^[^a-z0-9(]+|[^a-z0-9)]+$/gi;

// With a name list (design change 58) the name comes from the list when one is close enough
export function parseLabel(text, names) {
  const lines = linesFromText(text);
  const dose = findDose(lines);
  const found = names ? findMedicineName(linesForNames(lines, dose), names) : null;

  let name = '';
  let nameIndex = -1;
  // A list name that fills only part of its line leaves the line in the notes, so "XR" is kept
  let keptIndex = -1;
  if (found) {
    name = found.name;
    if (found.fillsLine) {
      nameIndex = found.lineIndex;
    } else {
      keptIndex = found.lineIndex;
    }
  } else {
    nameIndex = findNameIndex(lines, dose);
    if (nameIndex !== -1) name = lines[nameIndex].replace(STRAY_SYMBOLS, '');
  }
  const dosage = dose ? dose.text : '';
  const otherLines = lines.filter(
    (line, index) => index === keptIndex || (index !== nameIndex && isNoteLine(line)),
  );
  const allNotes = otherLines.join('\n');
  const notes = allNotes.slice(0, NOTES_MAX_LENGTH).trim();

  return { name, dosage, notes };
}

// Each line trimmed, with the empty ones left out
function linesFromText(text) {
  if (!text) return [];
  const lines = [];
  for (const textLine of text.split('\n')) {
    const line = textLine.trim();
    if (line !== '') lines.push(line);
  }
  return lines;
}

// The first dose on the label, kept exactly as printed (DR2)
function findDose(lines) {
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const match = lines[lineIndex].match(DOSE_PATTERN);
    if (match) return { text: match[0], lineIndex };
  }
  return null;
}

// The name is printed above its dose, so the list is searched down to the dose line only
function linesForNames(lines, dose) {
  const lastLine = dose ? dose.lineIndex + 1 : NAME_LINES;
  return lines.slice(0, lastLine).map((line) => {
    const withoutDoses = line.replace(ALL_DOSES, ' ');
    // A long line is an instruction, so it is left blank and its words are not looked up
    if (wordsIn(withoutDoses) > NAME_MAX_WORDS) return '';
    return withoutDoses;
  });
}

function wordsIn(line) {
  return line.split(' ').filter((word) => /[a-z]/i.test(word)).length;
}

// The name is printed above the dose, so only the first lines before it are looked at
function findNameIndex(lines, dose) {
  let lastLine = Math.min(NAME_LINES, lines.length);
  if (dose && dose.lineIndex < lastLine) lastLine = dose.lineIndex;

  let best = -1;
  for (let index = 0; index < lastLine; index += 1) {
    if (!isMostlyLetters(lines[index])) continue;
    // The longest line of letters wins
    if (best === -1 || lines[index].length > lines[best].length) best = index;
  }
  return best;
}

// A line for the notes carries a dose or has enough words to be an instruction
function isNoteLine(line) {
  if (DOSE_PATTERN.test(line)) return true;
  const words = line.split(' ').filter((word) => /[a-z0-9]/i.test(word));
  return words.length >= NOTE_MIN_WORDS;
}

// More than half of the characters, spaces aside, are letters; the OCR reads English only
function isMostlyLetters(line) {
  const letters = line.match(/[a-z]/gi);
  if (!letters) return false;
  const characters = line.replace(/\s/g, '');
  return letters.length * 2 > characters.length;
}
