#!/usr/bin/env node
/*
 * build-books.cjs — turns public-domain Project Gutenberg texts into the
 * bite-sized daily readings the app serves.
 *
 *   node tools/build-books.cjs                 download every book, then build
 *   node tools/build-books.cjs --cache DIR     reuse/keep raw .txt files in DIR
 *
 * For each book it strips the Gutenberg header and footer, finds the chapter
 * headings, cleans up the paragraphs, and cuts every chapter into readings of
 * roughly READING_WORDS words (about five minutes) without ever splitting a
 * paragraph. The output is books/<id>.json plus a catalogue in books/index.json.
 */

const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'books');
const SOURCE = 'https://raw.githubusercontent.com/GITenberg';

const READING_WORDS = 1000;  // ~5 minutes at a relaxed 200 words per minute
const MIN_READING = 450;     // shorter readings are merged into the next one
const MAX_MERGED = 1600;
const MIN_CHAPTER = 50;      // anything shorter is a contents entry, not a chapter

// heading: a line that starts a chapter. titleNext: the chapter's name sits on
// the line after the heading. part: a line that starts a part or volume.
const BOOKS = [
  {
    id: 'pride-and-prejudice', repo: 'Pride-and-Prejudice_1342', gid: 1342,
    title: 'Pride and Prejudice', author: 'Jane Austen', year: 1813, color: '#c0567a',
    blurb: 'Elizabeth Bennet trades barbs with the proud Mr. Darcy in the sharpest comedy of manners ever written.',
    heading: /^Chapter \d+$/,
  },
  {
    id: 'frankenstein', repo: 'Frankenstein_84', gid: 84,
    title: 'Frankenstein', author: 'Mary Shelley', year: 1818, color: '#4f6d5a',
    blurb: 'A young scientist builds a living creature, then runs from what he has made.',
    heading: /^(Letter|Chapter) \d+$/,
  },
  {
    id: 'sherlock-holmes', repo: 'The-Adventures-of-Sherlock-Holmes_1661', gid: 1661,
    title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle', year: 1892, color: '#3d5a80',
    blurb: 'Twelve cases for the world’s first consulting detective, each one a perfect short read.',
    heading: /^(ADVENTURE )?[IVXL]+\. [A-Z][A-Z' -]+$/,
    label: 'Adventure',
  },
  {
    id: 'dracula', repo: 'Dracula_345', gid: 345,
    title: 'Dracula', author: 'Bram Stoker', year: 1897, color: '#7a1f2b',
    blurb: 'Told in diaries and letters: a solicitor visits a Transylvanian count, and something follows him home.',
    heading: /^CHAPTER [IVXL]+$/, titleNext: true,
  },
  {
    id: 'dorian-gray', repo: 'The-Picture-of-Dorian-Gray_174', gid: 174,
    title: 'The Picture of Dorian Gray', author: 'Oscar Wilde', year: 1890, color: '#b08d3c',
    blurb: 'A beautiful young man stays young while his portrait shows every sin he commits.',
    heading: /^CHAPTER \d+$/,
  },
  {
    id: 'jekyll-and-hyde', repo: 'The-Strange-Case-of-Dr.-Jekyll-and-Mr.-Hyde_43', gid: 43,
    title: 'Strange Case of Dr Jekyll and Mr Hyde', author: 'Robert Louis Stevenson', year: 1886, color: '#2e2e3a',
    blurb: 'A London lawyer investigates the link between a respected doctor and a brutal stranger.',
    heading: /^(?!THE STRANGE CASE)[A-Z][A-Z.']*( [A-Z.']+)+$/,
  },
  {
    id: 'treasure-island', repo: 'Treasure-Island_120', gid: 120,
    title: 'Treasure Island', author: 'Robert Louis Stevenson', year: 1883, color: '#c97b2a',
    blurb: 'Young Jim Hawkins, a pirate’s map, and a one-legged sea cook named Long John Silver.',
    heading: /^\d+$/, titleNext: true, part: /^PART [A-Z]+--/,
  },
  {
    id: 'time-machine', repo: 'The-Time-Machine_35', gid: 35,
    title: 'The Time Machine', author: 'H. G. Wells', year: 1895, color: '#3a7ca5',
    blurb: 'An inventor travels to the year 802,701 and finds humanity split in two.',
    heading: /^([IVXL]+|EPILOGUE|Epilogue)$/,
  },
  {
    id: 'christmas-carol', repo: 'A-Christmas-Carol_46', gid: 46,
    title: 'A Christmas Carol', author: 'Charles Dickens', year: 1843, color: '#2f6b3f',
    blurb: 'Three spirits visit the miser Ebenezer Scrooge on a single Christmas Eve.',
    heading: /^STAVE [IVX]+:/,
  },
  {
    id: 'alice-in-wonderland', repo: 'Alice-s-Adventures-in-Wonderland_11', gid: 11,
    title: 'Alice’s Adventures in Wonderland', author: 'Lewis Carroll', year: 1865, color: '#5b8bd0',
    blurb: 'Alice follows a white rabbit down a hole into a world where nothing makes sense.',
    heading: /^CHAPTER [IVXL]+\./,
  },
  {
    id: 'tale-of-two-cities', repo: 'A-Tale-of-Two-Cities_98', gid: 98,
    title: 'A Tale of Two Cities', author: 'Charles Dickens', year: 1859, color: '#8c3b2e',
    blurb: 'London and Paris before and during the French Revolution: “It was the best of times, it was the worst of times.”',
    heading: /^[IVXL]+\. [A-Z]/, part: /^Book the (First|Second|Third)--/,
  },
  {
    id: 'moby-dick', repo: 'Moby-Dick--Or-The-Whale_2701', gid: 2701,
    title: 'Moby-Dick', author: 'Herman Melville', year: 1851, color: '#1f4e79',
    blurb: '“Call me Ishmael.” Captain Ahab hunts the white whale that took his leg.',
    heading: /^(CHAPTER \d+\. .+|Epilogue)$/,
  },
  {
    id: 'jane-eyre', repo: 'Jane-Eyre_1260', gid: 1260,
    title: 'Jane Eyre', author: 'Charlotte Brontë', year: 1847, color: '#6b4c7a',
    blurb: 'An orphaned governess falls for her brooding employer, Mr. Rochester, who is keeping a secret.',
    heading: /^CHAPTER [IVXL]+(--CONCLUSION)?$/,
  },
  {
    id: 'wuthering-heights', repo: 'Wuthering-Heights_768', gid: 768,
    title: 'Wuthering Heights', author: 'Emily Brontë', year: 1847, color: '#55606e',
    blurb: 'On the Yorkshire moors, the love between Catherine and Heathcliff turns into a lifelong feud.',
    heading: /^CHAPTER [IVXL]+$/,
  },
  {
    id: 'war-of-the-worlds', repo: 'The-War-of-the-Worlds_36', gid: 36,
    title: 'The War of the Worlds', author: 'H. G. Wells', year: 1898, color: '#9c3d1e',
    blurb: 'Cylinders fall on the English countryside, and the Martians climb out.',
    heading: /^CHAPTER [A-Z-]+$/, titleNext: true, part: /^BOOK (ONE|TWO)$/,
  },
  {
    id: 'little-women', repo: 'Little-Women_514', gid: 514,
    title: 'Little Women', author: 'Louisa May Alcott', year: 1868, color: '#c4686b',
    blurb: 'Meg, Jo, Beth and Amy March grow up in New England while their father is away at war.',
    heading: /^CHAPTER [A-Z-]+$/, titleNext: true,
  },
  {
    id: 'call-of-the-wild', repo: 'The-Call-of-the-Wild_215', gid: 215,
    title: 'The Call of the Wild', author: 'Jack London', year: 1903, color: '#6d7f3a',
    blurb: 'Buck, a pampered house dog, is stolen and sold to pull sleds in the Klondike gold rush.',
    heading: /^Chapter [IVXL]+\./,
  },
  {
    id: 'peter-pan', repo: 'Peter-Pan_16', gid: 16,
    title: 'Peter Pan', author: 'J. M. Barrie', year: 1911, color: '#3f8f6b',
    blurb: 'The boy who won’t grow up takes Wendy and her brothers to Neverland.',
    heading: /^Chapter \d+ ["A-Z]/,
  },
  {
    id: 'wizard-of-oz', repo: 'The-Wonderful-Wizard-of-Oz_55', gid: 55,
    title: 'The Wonderful Wizard of Oz', author: 'L. Frank Baum', year: 1900, color: '#3c9d5d',
    blurb: 'A Kansas cyclone carries Dorothy to Oz, and the yellow brick road leads to the Emerald City.',
    heading: /^\d+\. +[A-Z]/,
  },
  {
    id: 'great-expectations', repo: 'Great-Expectations_1400', gid: 1400,
    title: 'Great Expectations', author: 'Charles Dickens', year: 1861, color: '#7b5b3a',
    blurb: 'Pip, an orphan, gets money from an unknown benefactor and sets out to become a gentleman.',
    heading: /^Chapter [IVXL]+$/,
  },
  {
    id: 'tom-sawyer', repo: 'The-Adventures-of-Tom-Sawyer_74', gid: 74,
    title: 'The Adventures of Tom Sawyer', author: 'Mark Twain', year: 1876, color: '#b5652b',
    blurb: 'Whitewashed fences, a graveyard at midnight and buried treasure on the Mississippi.',
    heading: /^CHAPTER [IVXL]+$/,
  },
  {
    id: 'anne-of-green-gables', repo: 'Anne-of-Green-Gables_45', gid: 45,
    title: 'Anne of Green Gables', author: 'L. M. Montgomery', year: 1908, color: '#c2553a',
    blurb: 'A red-haired orphan with a big imagination is sent by mistake to a farm on Prince Edward Island.',
    heading: /^CHAPTER [IVXL]+\. /,
  },
  {
    id: 'hound-of-the-baskervilles', repo: 'The-Hound-of-the-Baskervilles_2852', gid: 2852,
    title: 'The Hound of the Baskervilles', author: 'Arthur Conan Doyle', year: 1902, color: '#4a4237',
    blurb: 'Holmes and Watson look into a family curse and a spectral hound out on Dartmoor.',
    heading: /^Chapter \d+\./,
  },
  {
    id: 'metamorphosis', repo: 'Metamorphosis_5200', gid: 5200,
    title: 'Metamorphosis', author: 'Franz Kafka', year: 1915, color: '#6a6f2c',
    blurb: 'Gregor Samsa wakes up one morning to find he has turned into a giant insect.',
    heading: /^[IVX]+$/,
  },
  {
    id: 'secret-garden', repo: 'The-Secret-Garden_113', gid: 113,
    title: 'The Secret Garden', author: 'Frances Hodgson Burnett', year: 1911, color: '#5a8f3c',
    blurb: 'A lonely girl on a Yorkshire estate finds the key to a garden that has been locked for ten years.',
    heading: /^CHAPTER [IVXL]+$/, titleNext: true,
  },
];

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with']);

function titleCase(text) {
  text = text.replace(/_/g, '').replace(/\s*--\s*/g, ' \u2014 ').replace(/\s{2,}/g, ' ').trim();
  return text.split(/(: | \u2014 )/).map((segment) => {
    const upper = (segment.match(/[A-Z]/g) || []).length;
    const lower = (segment.match(/[a-z]/g) || []).length;
    if (lower >= upper) return segment;  // already mixed case: leave alone
    return segment.toLowerCase().split(' ').map((word, i) => {
      if (/^[ivxlc]+[.:]?$/.test(word) && word !== 'i') return word.toUpperCase();
      if (i > 0 && SMALL_WORDS.has(word)) return word;
      return word.replace(/[a-z]/, (c) => c.toUpperCase());
    }).join(' ');
  }).map((segment) => segment.replace(/^[a-z]/, (c) => c.toUpperCase())).join('');
}

const wordCount = (text) => (text.match(/\S+/g) || []).length;

// Split "CHAPTER I. Down the Rabbit-Hole" into a label and a name.
function splitHeading(line, book) {
  const m = line.match(/^((?:chapter|stave|letter|adventure|book)\s+[\w-]+|[IVXL]+(?=[.:]|$)|\d+(?=[.:\s]|$))\.?:?\s*(.*)$/i);
  if (!m) return { label: '', name: titleCase(line) };
  let label = titleCase(m[1]);
  if (/^([IVXL]+|\d+)$/.test(label)) label = `${book.label || 'Chapter'} ${label}`;
  return { label, name: titleCase(m[2].trim()).replace(/\.$/, '') };
}

// Straight quotes to curly ones: an opening quote follows a space or dash.
const smartQuotes = (text) => text
  .replace(/(^|[\s(\[—-])"/g, '$1\u201c').replace(/"/g, '\u201d')
  .replace(/(^|[\s(\[—-])'/g, '$1\u2018').replace(/'/g, '\u2019');

// Paragraphs: wrapped prose is re-joined into one line; verse keeps its breaks.
function cleanBlock(lines) {
  const trimmed = lines.map((l) => l.replace(/\s+$/, ''));
  const verse = trimmed.length > 1 &&
    (trimmed.every((l) => l.length <= 55) || trimmed.every((l) => /^\s/.test(l)));
  const tidy = (l) => smartQuotes(l.trim().replace(/\s{2,}/g, ' ').replace(/--/g, '—'));
  if (verse) return trimmed.map(tidy).join('\n');
  // A dash at the end of a wrapped line joins straight onto the next word.
  return tidy(trimmed.map((l) => l.trim()).reduce((text, l) => (text.endsWith('--') ? text + l : `${text} ${l}`)));
}

const BREAK = '***';

// The line after a bare "CHAPTER V" is its name unless it is already prose.
const isChapterName = (line) => line.length <= 70 &&
  (!/^["'_]/.test(line) || /^"[^"]+"$/.test(line) && wordCount(line) <= 4);

function parseBook(raw, book) {
  const lines = raw.replace(/^﻿/, '').replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^\*\*\* ?START OF/.test(l));
  let end = lines.findIndex((l) => /^\*\*\* ?END OF/.test(l) || /^End of (the )?Project Gutenberg/i.test(l));
  if (start < 0) throw new Error(`${book.id}: no Gutenberg start marker`);
  if (end < 0) end = lines.length;

  // Group the lines into blank-line separated blocks.
  const blocks = [];
  let current = [];
  for (const line of lines.slice(start + 1, end)) {
    if (line.trim()) current.push(line);
    else if (current.length) { blocks.push(current); current = []; }
  }
  if (current.length) blocks.push(current);

  const chapters = [];
  let part = null;
  let chapter = null;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const single = block.length === 1 ? block[0].trim().replace(/\s{2,}/g, ' ') : null;

    if (single && book.part && book.part.test(single)) {
      part = titleCase(single.replace(/--/g, ': '));
      // "BOOK ONE" followed by its name on the next line
      const next = blocks[i + 1];
      if (/^(BOOK|PART) \w+$/.test(single) && next && next.length === 1 && !book.heading.test(next[0].trim())) {
        part += ': ' + titleCase(next[0].trim());
        i++;
      }
      continue;
    }

    if (single && book.heading.test(single)) {
      const { label, name } = splitHeading(single, book);
      chapter = { label, name, part, paragraphs: [] };
      const next = blocks[i + 1];
      if (book.titleNext && !name && next && next.length === 1 && isChapterName(next[0].trim())) {
        chapter.name = titleCase(next[0].trim().replace(/\.$/, ''));
        i++;
      }
      chapters.push(chapter);
      continue;
    }

    if (!chapter) continue;  // front matter before the first chapter
    const text = block.join(' ').trim();
    if (/^\[Illustration/i.test(text)) continue;
    if (/^(\*\s*)+$/.test(text) || /^[IVXL]+\.?$/.test(text)) {
      if (chapter.paragraphs.length) chapter.paragraphs.push(BREAK);
      continue;
    }
    chapter.paragraphs.push(cleanBlock(block));
  }

  return chapters
    .map((c) => ({ ...c, words: c.paragraphs.reduce((n, p) => n + wordCount(p), 0) }))
    .filter((c) => c.words >= MIN_CHAPTER);
}

// Cut every chapter into evenly sized readings at paragraph boundaries.
function buildReadings(chapters) {
  const readings = [];
  chapters.forEach((chapter, ci) => {
    const count = Math.max(1, Math.round(chapter.words / READING_WORDS));
    const target = chapter.words / count;
    let reading = { c: ci, w: 0, b: [{ h: ci }] };
    let done = 0;
    let made = 0;
    for (const p of chapter.paragraphs) {
      // Start a new reading once this one has reached its share of the chapter.
      if (reading.w > 0 && made < count - 1 && done >= target * (made + 1)) {
        readings.push(reading);
        reading = { c: ci, w: 0, b: [] };
        made++;
      }
      if (p === BREAK && reading.w === 0) continue;
      reading.b.push(p);
      const n = p === BREAK ? 0 : wordCount(p);
      reading.w += n;
      done += n;
    }
    while (reading.b.length && reading.b[reading.b.length - 1] === BREAK) reading.b.pop();
    readings.push(reading);
  });

  // Fold very short readings (tiny chapters) into the one that follows.
  const merged = [];
  for (const r of readings) {
    const prev = merged[merged.length - 1];
    if (prev && prev.w < MIN_READING && prev.w + r.w <= MAX_MERGED) {
      prev.b.push(...r.b);
      prev.w += r.w;
    } else {
      merged.push({ ...r, b: [...r.b] });
    }
  }
  const last = merged[merged.length - 1];
  if (merged.length > 1 && last.w < MIN_READING / 2) {
    const prev = merged[merged.length - 2];
    prev.b.push(...last.b);
    prev.w += last.w;
    merged.pop();
  }
  return merged;
}

async function loadText(book, cacheDir) {
  const cached = cacheDir && path.join(cacheDir, `${book.gid}.txt`);
  if (cached && fs.existsSync(cached)) return fs.readFileSync(cached, 'utf8');
  const res = await fetch(`${SOURCE}/${book.repo}/master/${book.gid}.txt`);
  if (!res.ok) throw new Error(`${book.id}: download failed (${res.status})`);
  const text = await res.text();
  if (cached) {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cached, text);
  }
  return text;
}

async function main() {
  const cacheFlag = process.argv.indexOf('--cache');
  const cacheDir = cacheFlag > 0 ? path.resolve(process.argv[cacheFlag + 1]) : null;
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const catalogue = [];
  for (const book of BOOKS) {
    const chapters = parseBook(await loadText(book, cacheDir), book);
    const readings = buildReadings(chapters);
    const words = readings.reduce((n, r) => n + r.w, 0);

    const data = {
      id: book.id, title: book.title, author: book.author, year: book.year,
      chapters: chapters.map((c) => ({ label: c.label, name: c.name, part: c.part || undefined })),
      readings,
    };
    fs.writeFileSync(path.join(OUT_DIR, `${book.id}.json`), JSON.stringify(data));

    const sizes = readings.map((r) => r.w);
    console.log(`${book.id.padEnd(28)} ${String(chapters.length).padStart(3)} chapters ${String(readings.length).padStart(4)} readings ` +
      `${String(words).padStart(7)} words  (min ${Math.min(...sizes)}, max ${Math.max(...sizes)})`);

    catalogue.push({
      id: book.id, title: book.title, author: book.author, year: book.year,
      color: book.color, blurb: book.blurb, gutenberg: book.gid,
      chapters: chapters.length, readings: readings.length, words,
    });
  }
  fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify({ books: catalogue }, null, 1));
}

if (require.main === module) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = { parseBook, buildReadings, splitHeading, titleCase, cleanBlock };
