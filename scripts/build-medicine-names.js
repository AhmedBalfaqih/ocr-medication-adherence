// Builds public/medicine-names.json, the list the scan matches names against (design change 58)
// Run by hand: npm run names -- <path to EMA's Article 57 product data .xlsx>
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readSheet } from 'read-excel-file/node';

const OUTPUT_FILE = path.join(import.meta.dirname, '..', 'public', 'medicine-names.json');

// Ingredients, brand names and precise ingredients from NLM's free RxNorm service
const RXNORM_URL = 'https://rxnav.nlm.nih.gov/REST/allconcepts.json?tty=IN+BN+PIN';

// EMA allows reuse when EMA is credited in each copy, so the file carries this line
const SOURCE =
  'Medicine names from RxNorm, U.S. National Library of Medicine, and from the Article 57 product data of the European Medicines Agency. Source: EMA.';

const PRODUCT_MAX_WORDS = 4;
const SUBSTANCE_MAX_WORDS = 3;

function stop(message) {
  console.error(`Could not build the medicine names: ${message}`);
  process.exit(1);
}

function plain(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordCount(text) {
  return text.split(' ').length;
}

async function rxnormNames() {
  let data;
  try {
    const response = await fetch(RXNORM_URL);
    if (!response.ok) stop(`RxNorm answered ${response.status}.`);
    data = await response.json();
  } catch {
    stop('RxNorm could not be reached. Check the internet connection and try again.');
  }
  const concepts = data?.minConceptGroup?.minConcept;
  if (!Array.isArray(concepts) || concepts.length === 0) stop('RxNorm sent no names.');
  return concepts.map((concept) => concept.name);
}

// Only the first two columns are read; the company contacts in the others are never used
async function emaNames(file) {
  let rows;
  try {
    rows = await readSheet(file);
  } catch {
    stop(`${file} could not be read as an Excel file.`);
  }
  const headerIndex = rows.findIndex((row) => plain(row[0]).startsWith('Product name'));
  if (headerIndex === -1) stop('the EMA file has no "Product name" column.');
  if (!plain(rows[headerIndex][1]).startsWith('Active substance')) {
    stop('the EMA file has no "Active substance" column after "Product name".');
  }

  const products = [];
  const substances = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const product = plain(row[0]);
    if (product && wordCount(product) <= PRODUCT_MAX_WORDS) products.push(product);

    // "|" separates the products of one entry, and "," the substances of one product
    for (const part of plain(row[1]).split(/[|,]/)) {
      const substance = plain(part);
      const isPlainName = /^[a-z][a-z -]+$/i.test(substance);
      if (isPlainName && wordCount(substance) <= SUBSTANCE_MAX_WORDS) substances.push(substance);
    }
  }
  if (products.length === 0 || substances.length === 0) stop('the EMA file has no names in it.');
  return { products, substances };
}

// Product names must match exactly, so only names made of words of 4 or more letters can be found
function canFillLine(name) {
  return /^[a-z]{4,}( [a-z]{4,})*$/i.test(name);
}

// A name with two or more marks other than letters is never one letter away from a word
function canSitInLine(name) {
  const marks = name.match(/[^a-z ]/gi) ?? [];
  return marks.length < 2;
}

// Each name once, case ignored; names with digits are left out, as the scan never looks them up
function addNames(list, names, seen) {
  for (const name of names) {
    const key = name.toLowerCase();
    if (/\d/.test(name) || seen.has(key)) continue;
    seen.add(key);
    list.push(name);
  }
}

const emaFile = process.argv[2];
if (!emaFile) stop('give the path to the EMA file: npm run names -- <file>');
if (!existsSync(emaFile)) stop(`${emaFile} does not exist.`);

const rxnorm = await rxnormNames();
const ema = await emaNames(emaFile);

// RxNorm names and EMA substances may sit inside a line; EMA product names must fill one
const seen = new Set();
const anywhere = [];
const wholeLine = [];
addNames(anywhere, rxnorm.filter(canSitInLine), seen);
addNames(anywhere, ema.substances.filter(canSitInLine), seen);
addNames(wholeLine, ema.products.filter(canFillLine), seen);

const updated = new Date().toISOString().slice(0, 10);
writeFileSync(OUTPUT_FILE, JSON.stringify({ source: SOURCE, updated, anywhere, wholeLine }));
console.log(`Wrote ${anywhere.length} names that may sit inside a line`);
console.log(`and ${wholeLine.length} that must fill a line to ${OUTPUT_FILE}`);
