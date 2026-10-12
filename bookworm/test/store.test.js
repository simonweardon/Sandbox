import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/store.js';

const at = (key, hour = 12) => new Date(`${key}T${String(hour).padStart(2, '0')}:00:00`);

function read(state, key, index, extra = {}) {
  return store.recordReading(state, {
    bookId: 'b', index, total: 10, words: 1000, seconds: 300, correct: 3, questions: 3, ...extra,
  }, at(key));
}

test('a reading earns XP and the first one starts a streak', () => {
  const s = store.freshState();
  const r = read(s, '2026-03-01', 0);
  assert.equal(r.xp, store.XP_PER_READING + 3 * store.XP_PER_CORRECT);
  assert.equal(r.streakUp, true);
  assert.equal(s.streak.count, 1);
  assert.equal(s.books.b.next, 1);
  assert.ok(r.badges.some((b) => b.id === 'first-page'));
});

test('the streak only moves once the whole daily goal is met', () => {
  const s = store.freshState();
  s.goal = 2;
  assert.equal(read(s, '2026-03-01', 0).streakUp, false);
  assert.equal(s.streak.count, 0);
  assert.equal(read(s, '2026-03-01', 1).streakUp, true);
  assert.equal(read(s, '2026-03-01', 2).streakUp, false, 'extra readings the same day do not add to it');
  assert.equal(s.streak.count, 1);
});

test('consecutive days grow the streak; a gap resets it', () => {
  const s = store.freshState();
  read(s, '2026-03-01', 0);
  read(s, '2026-03-02', 1);
  read(s, '2026-03-03', 2);
  assert.equal(s.streak.count, 3);
  store.checkStreak(s, '2026-03-06');
  assert.equal(s.streak.count, 0);
  assert.deepEqual(s.notice, { type: 'lost', count: 3 });
  read(s, '2026-03-06', 3);
  assert.equal(s.streak.count, 1);
  assert.equal(s.streak.best, 3);
});

test('streaks cross month and year boundaries', () => {
  const s = store.freshState();
  read(s, '2026-12-31', 0);
  store.checkStreak(s, '2027-01-01');
  read(s, '2027-01-01', 1);
  assert.equal(s.streak.count, 2);
});

test('a 7 day streak earns a freeze, which covers a missed day', () => {
  const s = store.freshState();
  for (let d = 1; d <= 7; d++) read(s, `2026-03-0${d}`, d - 1);
  assert.equal(s.streak.count, 7);
  assert.equal(s.streak.freezes, 1);
  store.checkStreak(s, '2026-03-09');  // missed the 8th
  assert.equal(s.streak.count, 7);
  assert.equal(s.streak.freezes, 0);
  assert.deepEqual(s.streak.frozen, ['2026-03-08']);
  read(s, '2026-03-09', 7);
  assert.equal(s.streak.count, 8);
});

test('freezes cannot cover more days than you have', () => {
  const s = store.freshState();
  for (let d = 1; d <= 7; d++) read(s, `2026-03-0${d}`, d - 1);
  store.checkStreak(s, '2026-03-10');  // missed two days, one freeze
  assert.equal(s.streak.count, 0);
  assert.equal(s.streak.freezes, 1, 'an unused freeze is kept');
});

test('re-reading earns nothing and does not count toward the goal', () => {
  const s = store.freshState();
  read(s, '2026-03-01', 0);
  const again = read(s, '2026-03-02', 0);
  assert.equal(again.fresh, false);
  assert.equal(again.xp, 0);
  assert.equal(s.streak.count, 1);
  assert.equal(s.totals.readings, 1);
});

test('finishing the last reading finishes the book', () => {
  const s = store.freshState();
  s.books.b = { next: 9, started: '2026-03-01', finished: null };
  const r = read(s, '2026-03-01', 9);
  assert.equal(r.finishedBook, true);
  assert.equal(s.books.b.finished, '2026-03-01');
  assert.ok(r.badges.some((b) => b.id === 'first-book'));
});

test('time-of-day badges', () => {
  const s = store.freshState();
  const r = store.recordReading(s, { bookId: 'b', index: 0, total: 10, words: 900, seconds: 200, correct: 0, questions: 3 }, at('2026-03-01', 23));
  assert.ok(r.badges.some((b) => b.id === 'night-owl'));
  assert.ok(!r.badges.some((b) => b.id === 'early-bird'));
});

test('week strip shows met, frozen, missed and today', () => {
  const s = store.freshState();
  read(s, '2026-03-02', 0);
  s.streak.frozen.push('2026-03-03');
  const week = store.weekStrip(s, '2026-03-05');
  assert.deepEqual(week.map((d) => d.status), ['missed', 'missed', 'missed', 'met', 'frozen', 'missed', 'today']);
  assert.equal(week[6].label, 'T');  // 5 March 2026 is a Thursday
});
