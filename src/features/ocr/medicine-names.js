// FR7 FR8 Match the words read from a label to a list of medicine names kept in the app

// Made by scripts/build-medicine-names.js from RxNorm (NLM) and EMA's Article 57 product data
const NAMES_FILE = '/medicine-names.json';

// A slow connection gets this long to send the list, then the scan goes on without it
const NAMES_WAIT_MS = 10000;

// Words with fewer letters, such as "mg" or "Rx", are never looked up
const WORD_MIN_LETTERS = 4;

// Shorter words must match exactly, as many short words are one letter away from a brand
const ONE_OFF_MIN_LETTERS = 7;

// The list once loaded, so a second scan in the same visit does not fetch it again
let loadedNames = null;

// Each name with its lower case copy beside it, ready to compare
export function prepareNames(file) {
  return {
    anywhere: file.anywhere.map(withKey),
    wholeLine: file.wholeLine.map(withKey),
  };
}

function withKey(name) {
  return { name, key: name.toLowerCase() };
}

// The closest list name in the lines, with its line and whether it fills that line, or null
export function findMedicineName(lines, names) {
  let best = null;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    for (const piece of piecesOf(lines[lineIndex])) {
      const match = matchPiece(piece, names);
      if (match === null) continue;
      if (isBetter(match, lineIndex, best)) best = { ...match, lineIndex };
    }
  }
  if (best === null) return null;

  const name = best.entry.name;
  return {
    name: name[0].toUpperCase() + name.slice(1),
    lineIndex: best.lineIndex,
    fillsLine: best.fillsLine,
  };
}

// The line's words of 4 or more letters, together and one by one; words with digits are left out
function piecesOf(line) {
  const tokens = line
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(' ')
    .filter((token) => token !== '');
  const words = tokens.filter(isWord);
  if (words.length === 0) return [];

  // A left out word, such as "a" in "Twice a day", means the words do not fill the line
  const leftOut = tokens.some((token) => /[a-z]/.test(token) && !isWord(token));
  const pieces = [{ text: words.join(' '), wholeLine: !leftOut }];
  if (words.length > 1) {
    for (const word of words) pieces.push({ text: word, wholeLine: false });
  }
  return pieces;
}

function isWord(token) {
  return token.length >= WORD_MIN_LETTERS && !/\d/.test(token);
}

// The list name for one piece, or null when none is close enough
function matchPiece(piece, names) {
  const exact = findExact(piece, names);
  if (exact) return { entry: exact, distance: 0, fillsLine: piece.wholeLine };
  if (piece.text.length < ONE_OFF_MIN_LETTERS) return null;

  // Only the names that may sit inside a line can be one letter off; product names are too alike
  let close = null;
  for (const entry of names.anywhere) {
    if (!oneLetterOff(piece.text, entry.key)) continue;
    // One letter from two names, the word could be either, so neither is used
    if (close !== null) return null;
    close = entry;
  }
  if (close === null) return null;
  return { entry: close, distance: 1, fillsLine: piece.wholeLine };
}

function findExact(piece, names) {
  const found = names.anywhere.find((entry) => entry.key === piece.text);
  if (found) return found;
  // Product names such as "Forte" count only when they fill the whole line
  if (!piece.wholeLine) return null;
  return names.wholeLine.find((entry) => entry.key === piece.text) ?? null;
}

// The closer match wins; lines are read from the top, so a tie on a lower line never wins
function isBetter(match, lineIndex, best) {
  if (best === null || match.distance < best.distance) return true;
  if (match.distance > best.distance || lineIndex !== best.lineIndex) return false;
  // On one line the first name stays, unless a longer one starts with it, as "Cofradine Extra"
  return match.entry.key.startsWith(`${best.entry.key} `);
}

// One letter changed, or one letter more or less
function oneLetterOff(a, b) {
  if (a.length === b.length) {
    let changes = 0;
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) changes += 1;
      if (changes > 1) return false;
    }
    return changes === 1;
  }
  if (Math.abs(a.length - b.length) !== 1) return false;

  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  let index = 0;
  while (index < shorter.length && shorter[index] === longer[index]) index += 1;
  // Skip the one extra letter, and the rest must be the same
  return shorter.slice(index) === longer.slice(index + 1);
}

// FR7 The list loads once per visit; without it in time, the scan uses the plain rules
export async function loadMedicineNames() {
  if (loadedNames) return loadedNames;
  const giveUp = new Promise((resolve) => setTimeout(() => resolve(null), NAMES_WAIT_MS));
  return Promise.race([fetchNames(), giveUp]);
}

async function fetchNames() {
  try {
    const response = await fetch(NAMES_FILE);
    if (!response.ok) return null;
    loadedNames = prepareNames(await response.json());
    return loadedNames;
  } catch {
    return null;
  }
}
