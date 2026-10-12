import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeQuestions, sentences } from '../js/quiz.js';

const book = JSON.parse(fs.readFileSync(new URL('../books/pride-and-prejudice.json', import.meta.url)));
const other = [...book.readings[40].b, ...book.readings[80].b];

test('questions are made from the reading and are stable for a seed', () => {
  const a = makeQuestions(book.readings[0].b, other, 'p:0');
  const b = makeQuestions(book.readings[0].b, other, 'p:0');
  assert.equal(a.length, 3);
  assert.deepEqual(a, b);
});

test('each question has four distinct options including the answer', () => {
  for (let i = 0; i < 20; i++) {
    for (const q of makeQuestions(book.readings[i].b, other, `p:${i}`)) {
      assert.equal(q.options.length, 4);
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4);
      assert.ok(q.options.includes(q.answer));
      if (q.type === 'blank') {
        assert.equal(q.before + q.answer + q.after, q.sentence);
        assert.ok(book.readings[i].b.join(' ').replace(/_/g, '').includes(q.answer));
      }
    }
  }
});

test('sentence splitting keeps titles like Mr. and Mrs. together', () => {
  const found = sentences(['Mr. Bennet was so odd a mixture of quick parts, sarcastic humour, reserve, and caprice.']);
  assert.equal(found.length, 1);
  assert.match(found[0], /^Mr\. Bennet/);
});

test('a reading too short for questions gets none', () => {
  assert.deepEqual(makeQuestions(['A short line.'], other, 'x'), []);
});
