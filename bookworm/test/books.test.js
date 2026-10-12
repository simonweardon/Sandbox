import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { splitHeading, titleCase, buildReadings } = require('../tools/build-books.cjs');
const index = JSON.parse(fs.readFileSync(new URL('../books/index.json', import.meta.url))).books;

test('every catalogued book has its data file and sensible readings', () => {
  assert.ok(index.length >= 20);
  for (const meta of index) {
    const book = JSON.parse(fs.readFileSync(new URL(`../books/${meta.id}.json`, import.meta.url)));
    assert.equal(book.readings.length, meta.readings, meta.id);
    assert.ok(book.chapters.length > 0, meta.id);
    for (const r of book.readings) {
      assert.ok(r.w > 150 && r.w < 2000, `${meta.id}: reading of ${r.w} words`);
      assert.ok(r.c < book.chapters.length);
    }
    assert.ok(typeof book.readings[0].b[0] === 'object', `${meta.id} starts with a chapter heading`);
  }
});

test('headings split into a label and a name', () => {
  const book = { label: 'Chapter' };
  assert.deepEqual(splitHeading('CHAPTER I. Down the Rabbit-Hole', book), { label: 'Chapter I', name: 'Down the Rabbit-Hole' });
  assert.deepEqual(splitHeading('STAVE I:  MARLEY\'S GHOST', book), { label: 'Stave I', name: 'Marley\'s Ghost' });
  assert.deepEqual(splitHeading('INCIDENT OF THE LETTER', book), { label: '', name: 'Incident of the Letter' });
  assert.deepEqual(splitHeading('12', book), { label: 'Chapter 12', name: '' });
  assert.equal(titleCase('JONATHAN HARKER\'S JOURNAL--_continued_'), 'Jonathan Harker\'s Journal — Continued');
});

test('chapters are cut at paragraph boundaries into balanced readings', () => {
  const para = (n) => Array(n).fill('word').join(' ');
  const chapters = [{ paragraphs: Array(30).fill(para(100)), words: 3000 }, { paragraphs: [para(120)], words: 120 }, { paragraphs: Array(6).fill(para(100)), words: 600 }];
  const readings = buildReadings(chapters);
  assert.deepEqual(readings.map((r) => r.w), [1000, 1000, 1000, 720]);
  assert.deepEqual(readings[3].b.filter((b) => typeof b === 'object'), [{ h: 1 }, { h: 2 }], 'the tiny chapter is folded into the next');
});
