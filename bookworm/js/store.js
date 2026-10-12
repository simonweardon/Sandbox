/*
 * store.js — everything the app remembers: progress through each book, the
 * daily goal, the streak, XP and badges. It is all kept in localStorage on
 * this device. The functions that change state are pure enough to test in Node.
 */

const KEY = 'bookworm.v1';
export const XP_PER_READING = 10;
export const XP_PER_CORRECT = 5;
export const MAX_FREEZES = 2;
export const WORDS_PER_MINUTE = 200;

export const GOALS = [
  { readings: 1, name: 'Casual', minutes: 5 },
  { readings: 2, name: 'Regular', minutes: 10 },
  { readings: 3, name: 'Serious', minutes: 15 },
  { readings: 4, name: 'Intense', minutes: 20 },
];

export const BADGES = [
  { id: 'first-page', name: 'First Page', text: 'Finish your first reading', icon: 'star' },
  { id: 'streak-3', name: 'Warming Up', text: 'Reach a 3 day streak', icon: 'flame' },
  { id: 'streak-7', name: 'Week of Words', text: 'Reach a 7 day streak', icon: 'flame' },
  { id: 'streak-30', name: 'Habit Formed', text: 'Reach a 30 day streak', icon: 'flame' },
  { id: 'streak-100', name: 'Centurion', text: 'Reach a 100 day streak', icon: 'flame' },
  { id: 'sharp-eye', name: 'Sharp Eye', text: 'Get every question right 10 times', icon: 'eye' },
  { id: 'words-10k', name: 'Ten Thousand', text: 'Read 10,000 words', icon: 'scroll' },
  { id: 'words-100k', name: 'Bookish', text: 'Read 100,000 words', icon: 'scroll' },
  { id: 'words-1m', name: 'Million Words', text: 'Read 1,000,000 words', icon: 'crown' },
  { id: 'first-book', name: 'The End', text: 'Finish a whole book', icon: 'trophy' },
  { id: 'three-books', name: 'Bookshelf', text: 'Finish three books', icon: 'trophy' },
  { id: 'early-bird', name: 'Early Bird', text: 'Finish a reading before 8am', icon: 'sun' },
  { id: 'night-owl', name: 'Night Owl', text: 'Finish a reading after 10pm', icon: 'moon' },
];

export function freshState() {
  return {
    v: 1,
    onboarded: false,
    goal: 1,
    current: null,
    books: {},
    days: {},
    streak: { count: 0, last: null, best: 0, freezes: 0, frozen: [] },
    totals: { xp: 0, words: 0, seconds: 0, readings: 0, perfect: 0, finished: 0 },
    settings: { size: 1, theme: 'auto', sound: true, reminder: '20:00' },
    badges: {},
    notice: null,
  };
}

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.v === 1) return merge(freshState(), saved);
  } catch (e) { /* private mode or corrupt data: start fresh */ }
  return freshState();
}

export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
}

// Fill in any fields added since the save was written.
function merge(base, saved) {
  for (const [k, v] of Object.entries(saved)) {
    base[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object'
      ? merge(base[k], v) : v;
  }
  return base;
}

// ---- dates -----------------------------------------------------------------

export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const toUTC = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export function addDays(key, n) {
  const d = new Date(toUTC(key) + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// ---- streak ----------------------------------------------------------------

/*
 * Called when the app opens. If days were missed since the goal was last met,
 * spend streak freezes to cover them, or end the streak if there aren't enough.
 */
export function checkStreak(state, today = dayKey()) {
  const s = state.streak;
  if (!s.last || s.count === 0) return;
  const missed = daysBetween(s.last, today) - 1;
  if (missed <= 0) return;
  if (s.freezes >= missed) {
    for (let i = 1; i <= missed; i++) s.frozen.push(addDays(s.last, i));
    s.freezes -= missed;
    s.last = addDays(today, -1);
    state.notice = { type: 'frozen', days: missed };
  } else {
    state.notice = { type: 'lost', count: s.count };
    s.count = 0;
  }
}

export const goalMet = (state, day = dayKey()) => (state.days[day]?.r || 0) >= state.goal;
export const readToday = (state, day = dayKey()) => state.streak.last === day;

// ---- progress --------------------------------------------------------------

export function bookProgress(state, id) {
  return state.books[id] || { next: 0, started: null, finished: null };
}

/*
 * Record a finished reading. Re-reading something already done is allowed but
 * earns nothing, so the streak can't be padded by repeating an easy page.
 */
export function recordReading(state, { bookId, index, total, words, seconds, correct, questions }, now = new Date()) {
  const today = dayKey(now);
  const book = state.books[bookId] || (state.books[bookId] = { next: 0, started: today, finished: null });
  const result = { xp: 0, fresh: index === book.next, goalNow: false, streakUp: false, freezeEarned: false, finishedBook: false, badges: [] };

  if (!result.fresh) return result;

  book.next = index + 1;
  result.xp = XP_PER_READING + correct * XP_PER_CORRECT;

  const day = state.days[today] || (state.days[today] = { r: 0, xp: 0, w: 0, s: 0 });
  day.r += 1;
  day.xp += result.xp;
  day.w += words;
  day.s += seconds;

  const t = state.totals;
  t.xp += result.xp;
  t.words += words;
  t.seconds += seconds;
  t.readings += 1;
  if (questions > 0 && correct === questions) t.perfect += 1;

  if (book.next >= total && !book.finished) {
    book.finished = today;
    t.finished += 1;
    result.finishedBook = true;
  }

  const s = state.streak;
  if (day.r >= state.goal && s.last !== today) {
    s.count = s.last && daysBetween(s.last, today) === 1 ? s.count + 1 : 1;
    s.last = today;
    s.best = Math.max(s.best, s.count);
    result.goalNow = true;
    result.streakUp = true;
    if (s.count % 7 === 0 && s.freezes < MAX_FREEZES) {
      s.freezes += 1;
      result.freezeEarned = true;
    }
  }

  result.badges = awardBadges(state, now);
  return result;
}

function awardBadges(state, now) {
  const t = state.totals;
  const hour = now.getHours();
  const earned = {
    'first-page': t.readings >= 1,
    'streak-3': state.streak.count >= 3,
    'streak-7': state.streak.count >= 7,
    'streak-30': state.streak.count >= 30,
    'streak-100': state.streak.count >= 100,
    'sharp-eye': t.perfect >= 10,
    'words-10k': t.words >= 10000,
    'words-100k': t.words >= 100000,
    'words-1m': t.words >= 1000000,
    'first-book': t.finished >= 1,
    'three-books': t.finished >= 3,
    'early-bird': hour < 8,
    'night-owl': hour >= 22,
  };
  const fresh = [];
  for (const badge of BADGES) {
    if (earned[badge.id] && !state.badges[badge.id]) {
      state.badges[badge.id] = dayKey(now);
      fresh.push(badge);
    }
  }
  return fresh;
}

// What the last seven days look like: met, frozen, missed, or today (pending).
export function weekStrip(state, today = dayKey()) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const key = addDays(today, -i);
    let status = 'missed';
    if (state.days[key]?.r >= state.goal || (state.streak.last === key)) status = 'met';
    else if (state.streak.frozen.includes(key)) status = 'frozen';
    else if (key === today) status = 'today';
    days.push({ key, status, label: 'SMTWTFS'[new Date(toUTC(key)).getUTCDay()] });
  }
  return days;
}
