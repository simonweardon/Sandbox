/*
 * app.js — the screens: onboarding, the reading path, a reading session
 * (read, answer, celebrate), the library and the profile.
 *
 * Routes live in the URL hash:
 *   #/            path for the current book      #/library      all books
 *   #/book/<id>   one book's details             #/profile      stats and settings
 *   #/read/<id>/<n>  reading n of a book
 */

import * as store from './store.js';
import { makeQuestions } from './quiz.js';
import { icons, mascot } from './art.js';

const app = document.getElementById('app');
let state = store.load();
let catalogue = [];
const books = new Map();
let cleanup = () => {};

// ---- helpers ---------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => n.toLocaleString();
const minutesFor = (words) => Math.max(1, Math.round(words / store.WORDS_PER_MINUTE));
const meta = (id) => catalogue.find((b) => b.id === id);
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

// Gutenberg marks italics as _like this_.
function inline(text) {
  return esc(text)
    .replace(/(^|[^\w])_([^_\s](?:[^_]*[^_\s])?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');
}

function chapterTitle(chapter) {
  if (!chapter) return '';
  return [chapter.label, chapter.name].filter(Boolean).join(' · ');
}

function duration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m ? `${m}:${String(s).padStart(2, '0')}` : `0:${String(s).padStart(2, '0')}`;
}

function persist() { store.save(state); }

async function loadCatalogue() {
  const res = await fetch('books/index.json');
  catalogue = (await res.json()).books;
}

async function loadBook(id) {
  if (!books.has(id)) {
    const res = await fetch(`books/${id}.json`);
    if (!res.ok) throw new Error(`Could not load ${id}`);
    books.set(id, await res.json());
  }
  return books.get(id);
}

function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = state.settings.theme;
  root.style.setProperty('--reader-scale', state.settings.size);
}

function toast(message) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

function cover(book, cls = '') {
  return `<div class="cover ${cls}" style="--c:${book.color}">
    <span class="cover-title">${esc(book.title)}</span>
    <span class="cover-author">${esc(book.author)}</span>
  </div>`;
}

function render(html) {
  app.innerHTML = html;
  window.scrollTo(0, 0);
}

// ---- sound -----------------------------------------------------------------

let audio;
function chime(kind) {
  if (!state.settings.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { right: [660, 880], wrong: [220, 180], done: [523, 659, 784, 1047] }[kind];
    notes.forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      const t = audio.currentTime + i * 0.09;
      osc.type = kind === 'wrong' ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  } catch (e) { /* no audio available */ }
}

function confetti() {
  const layer = document.createElement('div');
  layer.className = 'confetti';
  const colors = ['#2fb36d', '#ffc93c', '#ff6b6b', '#4dabf7', '#ff9600', '#b197fc'];
  for (let i = 0; i < 60; i++) {
    const bit = document.createElement('i');
    bit.style.setProperty('--x', `${Math.random() * 100}vw`);
    bit.style.setProperty('--drift', `${(Math.random() - 0.5) * 40}vw`);
    bit.style.setProperty('--delay', `${Math.random() * 0.5}s`);
    bit.style.setProperty('--spin', `${Math.random() * 720 - 360}deg`);
    bit.style.background = colors[i % colors.length];
    layer.append(bit);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3200);
}

// ---- shell -----------------------------------------------------------------

function statusBar() {
  const today = store.readToday(state);
  const s = state.streak;
  const current = state.current && meta(state.current);
  return `<header class="status">
    <a class="status-book" href="#/library" aria-label="Change book">
      ${current ? cover(current, 'cover-mini') : `<span class="icon">${icons.books}</span>`}
    </a>
    <div class="status-stats">
      <span class="stat ${today ? 'stat-flame' : 'stat-off'}" title="Day streak">${icons.flame}<b>${s.count}</b></span>
      <span class="stat stat-xp" title="Total XP">${icons.bolt}<b>${fmt(state.totals.xp)}</b></span>
      <span class="stat stat-ice" title="Streak freezes">${icons.ice}<b>${s.freezes}</b></span>
    </div>
  </header>`;
}

function nav(active) {
  const item = (href, key, label, icon) =>
    `<a href="${href}" class="nav-item ${active === key ? 'active' : ''}" ${active === key ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></a>`;
  return `<nav class="nav">
    ${item('#/', 'learn', 'Read', icons.home)}
    ${item('#/library', 'library', 'Library', icons.books)}
    ${item('#/profile', 'profile', 'Profile', icons.user)}
  </nav>`;
}

function shell(active, body, { status = true } = {}) {
  render(`<div class="shell">${status ? statusBar() : ''}<main class="page">${body}</main>${nav(active)}</div>`);
}

// ---- onboarding ------------------------------------------------------------

function onboarding(step = 'hello') {
  if (step === 'hello') {
    render(`<div class="onboard">
      <div class="onboard-body">
        ${mascot('cheer', 170)}
        <h1>Hi, I’m Wordsworth!</h1>
        <p>I’ll help you read a little of a great book every day. Short readings, a daily goal, and a streak to keep you going.</p>
      </div>
      <footer class="onboard-foot"><button class="btn primary" data-go="goal">Get started</button></footer>
    </div>`);
  } else if (step === 'goal') {
    render(`<div class="onboard">
      <div class="onboard-body">
        <div class="speech">${mascot('happy', 84)}<p class="bubble">How much would you like to read each day?</p></div>
        <div class="choices">
          ${store.GOALS.map((g) => `<button class="choice ${state.goal === g.readings ? 'selected' : ''}" data-goal="${g.readings}">
            <b>${g.name}</b><span>${plural(g.readings, 'reading')} · about ${g.minutes} min a day</span></button>`).join('')}
        </div>
      </div>
      <footer class="onboard-foot"><button class="btn primary" data-go="book">Continue</button></footer>
    </div>`);
    app.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => {
      state.goal = Number(b.dataset.goal);
      app.querySelectorAll('[data-goal]').forEach((x) => x.classList.toggle('selected', x === b));
    }));
  } else if (step === 'book') {
    const sorted = [...catalogue].sort((a, b) => a.readings - b.readings);
    render(`<div class="onboard">
      <div class="onboard-body wide">
        <div class="speech">${mascot('wow', 84)}<p class="bubble">Pick your first book. The short ones at the top take a few weeks.</p></div>
        <div class="pick-list">
          ${sorted.map((b) => `<button class="pick" data-book="${b.id}">
            ${cover(b, 'cover-small')}
            <span class="pick-text"><b>${esc(b.title)}</b><span>${esc(b.author)}</span>
            <small>${plural(b.readings, 'reading')} · ${daysToFinish(b)}</small></span>
          </button>`).join('')}
        </div>
      </div>
    </div>`);
    app.querySelectorAll('[data-book]').forEach((b) => b.addEventListener('click', () => {
      state.current = b.dataset.book;
      state.onboarded = true;
      persist();
      location.hash = '#/';
    }));
  }
  app.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => onboarding(b.dataset.go)));
}

function daysToFinish(book) {
  const left = book.readings - store.bookProgress(state, book.id).next;
  const days = Math.ceil(left / state.goal);
  if (days <= 0) return 'finished';
  if (days < 14) return `about ${plural(days, 'day')}`;
  if (days < 60) return `about ${plural(Math.round(days / 7), 'week')}`;
  return `about ${plural(Math.round(days / 30), 'month')}`;
}

// ---- home: the path --------------------------------------------------------

const OFFSETS = [0, 44, 70, 44, 0, -44, -70, -44];

async function home() {
  if (!state.current) { location.hash = '#/library'; return; }
  const info = meta(state.current);
  const book = await loadBook(state.current);
  const progress = store.bookProgress(state, info.id);
  const next = progress.next;
  const finished = next >= book.readings.length;
  const todayCount = state.days[store.dayKey()]?.r || 0;
  const goalDone = todayCount >= state.goal;
  const ring = Math.min(1, todayCount / state.goal);

  let nextCard = '';
  if (!finished) {
    const r = book.readings[next];
    const opening = r.b.find((x) => typeof x === 'string' && x !== '***') || '';
    nextCard = `<section class="today">
      <div class="today-head">
        <div class="ring" style="--p:${ring}" aria-label="${todayCount} of ${state.goal} readings today">
          <span>${Math.min(todayCount, state.goal)}/${state.goal}</span>
        </div>
        <div>
          <h2>${goalDone ? 'Daily goal complete!' : 'Today’s reading'}</h2>
          <p>${goalDone ? `Your streak is safe. Read on if you’re enjoying it.` : `${plural(state.goal - todayCount, 'reading')} to go to keep your streak.`}</p>
        </div>
      </div>
      <a class="next" href="#/read/${info.id}/${next}">
        <span class="next-label">Up next · ${chapterTitle(book.chapters[r.c])}</span>
        <span class="next-text">${inline(opening.slice(0, 150).replace(/\s+\S*$/, ''))}…</span>
        <span class="btn primary">${icons.play} Start reading · ${minutesFor(r.w)} min</span>
      </a>
    </section>`;
  }

  // The path, with a banner whenever a new chapter begins.
  let lastChapter = -1;
  let lastPart = null;
  const nodes = book.readings.map((r, i) => {
    let banner = '';
    const chapter = book.chapters[r.c];
    if (r.c !== lastChapter) {
      if (chapter.part && chapter.part !== lastPart) {
        banner += `<div class="part-banner">${esc(chapter.part)}</div>`;
        lastPart = chapter.part;
      }
      banner += `<div class="unit" style="--c:${info.color}">
        <span>${esc(chapter.label || 'Chapter')}</span><b>${esc(chapter.name || chapter.label)}</b></div>`;
      lastChapter = r.c;
    }
    const status = i < next ? 'done' : i === next ? 'current' : 'locked';
    const x = OFFSETS[i % OFFSETS.length];
    return `${banner}<div class="node-row ${status === 'current' ? 'row-current' : ''}" style="--x:${x}px">
      ${status === 'current' ? '<span class="node-tip">Start</span>' : ''}
      <a class="node node-${status}" href="#/read/${info.id}/${i}" data-status="${status}" aria-label="Reading ${i + 1}${status === 'done' ? ', done' : status === 'locked' ? ', locked' : ''}">
        ${status === 'done' ? icons.check : status === 'current' ? icons.star : icons.lock}
      </a>
    </div>`;
  }).join('');

  const end = `<div class="path-end">${icons.trophy}<p>${finished ? `You finished ${esc(info.title)}!` : 'The end'}</p>
    ${finished ? '<a class="btn primary" href="#/library">Choose your next book</a>' : ''}</div>`;

  shell('learn', `
    ${nextCard}
    <section class="path-head">${cover(info, 'cover-small')}
      <div><h1>${esc(info.title)}</h1><p>${esc(info.author)} · ${Math.round(next / book.readings.length * 100)}% read</p></div>
    </section>
    <section class="path">${nodes}${end}</section>
  `);

  app.querySelectorAll('.node-locked').forEach((n) => n.addEventListener('click', (e) => {
    e.preventDefault();
    n.classList.remove('shake');
    void n.offsetWidth;
    n.classList.add('shake');
    toast('Finish the readings before this one first');
  }));
  // Today's card is the main thing; a finished book jumps to its trophy.
  if (!nextCard) window.scrollTo(0, document.body.scrollHeight);

  showNotice();
}

function showNotice() {
  const n = state.notice;
  if (!n) return;
  state.notice = null;
  persist();
  const body = n.type === 'frozen'
    ? { mood: 'wow', title: 'Streak saved!', text: `A streak freeze covered ${plural(n.days, 'missed day')}. Your ${state.streak.count} day streak is still going.` }
    : { mood: 'sad', title: 'Your streak ended', text: `You had a ${n.count} day streak. Every book is read one page at a time — start a new streak today.` };
  modal(`${mascot(body.mood, 110)}<h2>${body.title}</h2><p>${body.text}</p>`, 'Let’s read');
}

function modal(inner, button) {
  const el = document.createElement('div');
  el.className = 'modal';
  el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">${inner}<button class="btn primary">${button}</button></div>`;
  document.body.append(el);
  const close = () => el.remove();
  el.querySelector('button').addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('button').focus();
}

// ---- a reading session -----------------------------------------------------

async function session(bookId, index) {
  const info = meta(bookId);
  const book = await loadBook(bookId);
  const progress = store.bookProgress(state, bookId);
  if (!info || index < 0 || index >= book.readings.length) { location.hash = '#/'; return; }
  if (index > progress.next) { toast('Finish the readings before this one first'); location.hash = '#/'; return; }

  const reading = book.readings[index];
  const n = book.readings.length;
  const elsewhere = [book.readings[(index + Math.floor(n / 3)) % n], book.readings[(index + Math.floor(2 * n / 3)) % n]]
    .filter((r) => r !== reading).flatMap((r) => r.b);
  const s = {
    info, book, index, reading,
    questions: makeQuestions(reading.b, elsewhere, `${bookId}:${index}`),
    seconds: 0, correct: 0, q: 0, scroll: 0,
  };

  // Count active reading time: visible, and touched in the last minute.
  let lastActive = Date.now();
  const poke = () => { lastActive = Date.now(); };
  const events = ['scroll', 'pointerdown', 'keydown', 'wheel', 'touchmove', 'mousemove'];
  events.forEach((e) => window.addEventListener(e, poke, { passive: true }));
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - lastActive < 60000) s.seconds += 1;
  }, 1000);
  cleanup = () => {
    clearInterval(timer);
    events.forEach((e) => window.removeEventListener(e, poke));
  };

  readStep(s);
}

function sessionTop(s, fraction) {
  return `<header class="session-top">
    <a class="icon-btn" href="#/" aria-label="Close">${icons.close}</a>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(fraction * 100)}"><span style="width:${fraction * 100}%"></span></div>
    <span class="eta">${icons.clock}${minutesFor(s.reading.w)} min</span>
  </header>`;
}

const READ_SHARE = 0.7;  // the reading fills most of the progress bar
const progressAt = (s, extra = 0) => READ_SHARE + (1 - READ_SHARE) * ((s.q + extra) / Math.max(1, s.questions.length));

function readStep(s) {
  const { book, reading, info, index } = s;
  const blocks = reading.b.map((b) => {
    if (typeof b === 'object') {
      const c = book.chapters[b.h];
      return `<h2 class="chapter">${c.part ? `<small>${esc(c.part)}</small>` : ''}${c.label ? `<span>${esc(c.label)}</span>` : ''}${c.name ? esc(c.name) : ''}</h2>`;
    }
    if (b === '***') return '<p class="break" aria-hidden="true">⁂</p>';
    return `<p${b.includes('\n') ? ' class="verse"' : ''}>${inline(b)}</p>`;
  }).join('');
  const continuing = typeof reading.b[0] !== 'object';

  render(`<div class="session">
    ${sessionTop(s, 0)}
    <article class="reader">
      <p class="kicker">${esc(info.title)} · Reading ${index + 1} of ${book.readings.length}</p>
      ${continuing ? `<p class="continued">${esc(chapterTitle(book.chapters[reading.c]))}, continued</p>` : ''}
      ${blocks}
      <div class="reader-end" id="end">${icons.book}<span>End of today’s reading</span></div>
    </article>
    <footer class="session-foot"><div class="foot-inner">
      <button class="btn primary" id="done" disabled>Keep reading</button>
    </div></footer>
  </div>`);

  const bar = app.querySelector('.bar span');
  const done = app.querySelector('#done');
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const f = max <= 0 ? 1 : Math.min(1, window.scrollY / max);
    s.scroll = Math.max(s.scroll, f);
    bar.style.width = `${s.scroll * READ_SHARE * 100}%`;
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const prev = cleanup;
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      done.disabled = false;
      done.textContent = s.questions.length ? 'I’ve finished reading' : 'Finish';
    }
  });
  observer.observe(app.querySelector('#end'));
  cleanup = () => { prev(); observer.disconnect(); window.removeEventListener('scroll', onScroll); };
  onScroll();

  done.addEventListener('click', () => {
    observer.disconnect();
    window.removeEventListener('scroll', onScroll);
    s.scroll = 1;
    if (s.questions.length) questionStep(s);
    else finish(s);
  });
}

const PRAISE = ['Nicely read!', 'Spot on!', 'You were paying attention!', 'Excellent!', 'Sharp reading!', 'Exactly right!'];

function questionStep(s) {
  const q = s.questions[s.q];
  const blank = q.type === 'blank';
  const prompt = blank
    ? `<div class="speech">${mascot('happy', 80)}<p class="bubble quote">${esc(q.before)}<span class="gap">   </span>${esc(q.after)}</p></div>`
    : '';
  render(`<div class="session">
    ${sessionTop(s, progressAt(s))}
    <main class="question">
      <p class="q-kind">${blank ? 'Fill in the blank' : 'Remember it?'}</p>
      <h2>${esc(q.prompt)}</h2>
      ${prompt}
      <div class="options ${blank ? 'options-grid' : ''}">
        ${q.options.map((o, i) => `<button class="option" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join('')}
      </div>
    </main>
    <footer class="session-foot" id="foot"><div class="foot-inner">
      <div class="verdict" id="verdict"></div>
      <button class="btn primary" id="check" disabled>Check</button>
    </div></footer>
  </div>`);

  let chosen = -1;
  let checked = false;
  const options = [...app.querySelectorAll('.option')];
  const check = app.querySelector('#check');
  const choose = (i) => {
    if (checked) return;
    chosen = i;
    options.forEach((o, j) => o.classList.toggle('selected', j === i));
    check.disabled = false;
  };
  options.forEach((o, i) => o.addEventListener('click', () => choose(i)));

  const submit = () => {
    if (chosen < 0) return;
    if (!checked) {
      checked = true;
      const right = q.options[chosen] === q.answer;
      if (right) s.correct += 1;
      options.forEach((o, j) => {
        o.disabled = true;
        o.classList.remove('selected');
        if (q.options[j] === q.answer) o.classList.add('right');
        else if (j === chosen) o.classList.add('wrong');
      });
      const foot = app.querySelector('#foot');
      foot.classList.add(right ? 'is-right' : 'is-wrong');
      app.querySelector('#verdict').innerHTML = right
        ? `<span class="verdict-icon">${icons.check}</span><div><b>${PRAISE[Math.floor(Math.random() * PRAISE.length)]}</b></div>`
        : `<span class="verdict-icon">${icons.close}</span><div><b>Not quite</b><p>${blank ? `The word was <em>${esc(q.answer)}</em>.` : 'The highlighted line is from today’s reading.'}</p></div>`;
      check.textContent = 'Continue';
      chime(right ? 'right' : 'wrong');
      if (navigator.vibrate) navigator.vibrate(right ? 15 : [30, 40, 30]);
      app.querySelector('.bar span').style.width = `${progressAt(s, 1) * 100}%`;
      check.focus();
    } else {
      s.q += 1;
      if (s.q < s.questions.length) questionStep(s);
      else finish(s);
    }
  };
  check.addEventListener('click', submit);

  const onKey = (e) => {
    if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1);
    else if (e.key === 'Enter' && document.activeElement !== check) submit();
  };
  window.addEventListener('keydown', onKey);
  const prev = cleanup;
  cleanup = () => { prev(); window.removeEventListener('keydown', onKey); };
}

function finish(s) {
  cleanup();
  cleanup = () => {};
  const { info, book, index, reading } = s;
  const result = store.recordReading(state, {
    bookId: info.id, index, total: book.readings.length, words: reading.w,
    seconds: s.seconds, correct: s.correct, questions: s.questions.length,
  });
  persist();
  chime('done');
  confetti();

  const todayCount = state.days[store.dayKey()]?.r || 0;
  const more = index + 1 < book.readings.length;
  const left = state.goal - todayCount;
  const goalLine = !result.fresh
    ? 'Re-reads don’t count toward your goal, but they’re good for the soul.'
    : left > 0 ? `${plural(left, 'more reading')} to reach today’s goal.` : 'You’ve hit today’s goal.';

  const screens = [];
  screens.push(() => `
    <div class="celebrate">
      ${mascot('cheer', 150)}
      <h1>${result.fresh ? 'Reading complete!' : 'Read again!'}</h1>
      <p>${goalLine}</p>
      <div class="tiles">
        <div class="tile tile-xp"><span>Total XP</span><b>${icons.bolt}${result.xp}</b></div>
        <div class="tile tile-time"><span>Time</span><b>${icons.clock}${duration(s.seconds)}</b></div>
        <div class="tile tile-acc"><span>Recall</span><b>${icons.target}${s.questions.length ? `${s.correct}/${s.questions.length}` : '—'}</b></div>
      </div>
    </div>`);

  if (result.streakUp) {
    const week = store.weekStrip(state);
    screens.push(Object.assign(() => `
      <div class="celebrate streak-screen">
        <div class="big-flame">${icons.flame}<b>${state.streak.count}</b></div>
        <h1>${state.streak.count === 1 ? 'Streak started!' : `${state.streak.count} day streak!`}</h1>
        <p>${state.streak.count === 1 ? 'Come back tomorrow to keep it growing.' : 'You’ve read every day. Keep it up!'}</p>
        <div class="week">${week.map((d) => `<div class="day day-${d.status}"><span>${d.label}</span><i>${d.status === 'met' ? icons.flame : d.status === 'frozen' ? icons.ice : ''}</i></div>`).join('')}</div>
        ${result.freezeEarned ? `<p class="freeze-note">${icons.ice} You earned a streak freeze! It will save your streak if you miss a day.</p>` : ''}
      </div>`, { chime: true }));
  }

  if (result.finishedBook) {
    screens.push(() => `
      <div class="celebrate">
        ${cover(info, 'cover-large')}
        <h1>You finished ${esc(info.title)}!</h1>
        <p>${fmt(info.words)} words by ${esc(info.author)}, read a little at a time.</p>
      </div>`);
  }

  for (const badge of result.badges) {
    screens.push(() => `
      <div class="celebrate">
        <div class="badge badge-big earned">${icons[badge.icon]}</div>
        <p class="eyebrow">New badge</p>
        <h1>${esc(badge.name)}</h1>
        <p>${esc(badge.text)}</p>
      </div>`);
  }

  let i = 0;
  const show = () => {
    const last = i === screens.length - 1;
    const keepGoing = last && more && result.fresh && left > 0;
    render(`<div class="session">
      <main class="results">${screens[i]()}</main>
      <footer class="session-foot"><div class="foot-inner ${keepGoing ? 'two' : ''}">
        ${keepGoing ? `<a class="btn ghost" href="#/">Done for now</a><a class="btn primary" href="#/read/${info.id}/${index + 1}">Keep going</a>`
          : `<button class="btn primary" id="next">Continue</button>`}
      </div></footer>
    </div>`);
    app.querySelector('#next')?.addEventListener('click', () => {
      i += 1;
      if (i < screens.length) show();
      else location.hash = '#/';
    });
    if (screens[i].chime) chime('done');
  };
  show();
}

// ---- library ---------------------------------------------------------------

function libraryCard(b) {
  const p = store.bookProgress(state, b.id);
  const pct = Math.round(p.next / b.readings * 100);
  return `<a class="book-card" href="#/book/${b.id}">
    ${cover(b)}
    <span class="book-text">
      <b>${esc(b.title)}</b>
      <span>${esc(b.author)}, ${b.year}</span>
      <small>${plural(b.readings, 'reading')} · ${daysToFinish(b)}</small>
      ${p.next ? `<span class="meter"><i style="width:${pct}%"></i></span>` : ''}
      ${state.current === b.id ? '<em class="tag">Reading now</em>' : p.finished ? '<em class="tag tag-gold">Finished</em>' : ''}
    </span>
  </a>`;
}

function library() {
  const started = catalogue.filter((b) => state.books[b.id] || state.current === b.id);
  const rest = catalogue.filter((b) => !started.includes(b));
  const quick = rest.filter((b) => b.readings <= 40).sort((a, b) => a.readings - b.readings);
  const long = rest.filter((b) => b.readings > 40).sort((a, b) => a.readings - b.readings);
  const section = (title, list, note = '') => list.length
    ? `<section class="shelf"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}<div class="book-grid">${list.map(libraryCard).join('')}</div></section>` : '';
  shell('library', `
    <header class="page-head"><h1>Library</h1><p class="muted">${catalogue.length} public-domain classics, cut into readings of about ${store.GOALS[0].minutes} minutes.</p></header>
    ${section('Your books', started)}
    ${section('Quick reads', quick, 'Finish one in a few weeks.')}
    ${section('Long journeys', long, 'Settle in for a season.')}
  `);
}

function bookPage(id) {
  const b = meta(id);
  if (!b) { location.hash = '#/library'; return; }
  const p = store.bookProgress(state, id);
  const isCurrent = state.current === id;
  const action = p.finished ? 'Read it again' : p.next ? 'Continue reading' : 'Start reading';
  shell('library', `
    <a class="back" href="#/library">${icons.back} Library</a>
    <section class="book-hero">
      ${cover(b, 'cover-large')}
      <h1>${esc(b.title)}</h1>
      <p class="muted">${esc(b.author)} · ${b.year}</p>
      <p class="blurb">${esc(b.blurb)}</p>
      <div class="facts">
        <div><b>${b.readings}</b><span>readings</span></div>
        <div><b>${fmt(Math.round(b.words / 1000))}k</b><span>words</span></div>
        <div><b>${b.chapters}</b><span>chapters</span></div>
      </div>
      <p class="muted">At ${plural(state.goal, 'reading')} a day: ${daysToFinish(b)}.</p>
      ${p.next ? `<div class="meter big"><i style="width:${Math.round(p.next / b.readings * 100)}%"></i></div><p class="muted">${p.next} of ${b.readings} readings done</p>` : ''}
      <button class="btn primary" id="choose">${isCurrent && !p.finished ? 'Go to today’s reading' : action}</button>
      <p class="source">Public domain text from Project Gutenberg (#${b.gutenberg}).</p>
    </section>
  `);
  app.querySelector('#choose').addEventListener('click', () => {
    if (p.finished) {
      state.books[id] = { next: 0, started: store.dayKey(), finished: p.finished };
    }
    state.current = id;
    persist();
    location.hash = '#/';
  });
}

// ---- profile ---------------------------------------------------------------

function heatmap() {
  const today = store.dayKey();
  const weeks = 15;
  // Columns are weeks (Sunday to Saturday); the last column is this week.
  const end = store.addDays(today, 6 - new Date().getDay());
  const start = store.addDays(end, -(weeks * 7 - 1));
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const key = store.addDays(start, i);
    const future = store.daysBetween(today, key) > 0;
    const r = state.days[key]?.r || 0;
    const level = future ? 'future' : r === 0 ? (state.streak.frozen.includes(key) ? 'ice' : 0) : Math.min(4, Math.ceil(r / state.goal * 2));
    cells.push(`<i class="cell l${level}" title="${key}: ${plural(r, 'reading')}"></i>`);
  }
  return `<div class="heatmap">${cells.join('')}</div>`;
}

function profile() {
  const t = state.totals;
  const s = state.streak;
  const hours = t.seconds / 3600;
  shell('profile', `
    <header class="page-head"><h1>Your reading</h1></header>
    <section class="stats">
      <div class="stat-tile"><span class="ico flame">${icons.flame}</span><b>${s.count}</b><span>Day streak</span></div>
      <div class="stat-tile"><span class="ico gold">${icons.crown}</span><b>${s.best}</b><span>Best streak</span></div>
      <div class="stat-tile"><span class="ico xp">${icons.bolt}</span><b>${fmt(t.xp)}</b><span>Total XP</span></div>
      <div class="stat-tile"><span class="ico green">${icons.scroll}</span><b>${fmt(t.words)}</b><span>Words read</span></div>
      <div class="stat-tile"><span class="ico blue">${icons.clock}</span><b>${hours >= 1 ? hours.toFixed(1) + 'h' : Math.round(t.seconds / 60) + 'm'}</b><span>Time reading</span></div>
      <div class="stat-tile"><span class="ico purple">${icons.trophy}</span><b>${t.finished}</b><span>Books finished</span></div>
    </section>

    <section class="card"><h2>Last 15 weeks</h2>${heatmap()}
      <p class="muted small">${icons.ice} ${plural(s.freezes, 'streak freeze')} ready. You earn one for every 7 days in a row (up to ${store.MAX_FREEZES}).</p></section>

    <section class="card"><h2>Badges</h2>
      <div class="badges">${store.BADGES.map((b) => `<div class="badge-item ${state.badges[b.id] ? 'earned' : ''}" title="${esc(b.text)}">
        <div class="badge">${icons[b.icon]}</div><b>${esc(b.name)}</b><span>${esc(b.text)}</span></div>`).join('')}</div>
    </section>

    <section class="card settings"><h2>Settings</h2>
      <label class="setting"><span>Daily goal</span>
        <select id="goal">${store.GOALS.map((g) => `<option value="${g.readings}" ${state.goal === g.readings ? 'selected' : ''}>${g.name}: ${plural(g.readings, 'reading')} (~${g.minutes} min)</option>`).join('')}</select></label>
      <label class="setting"><span>Text size</span>
        <input type="range" id="size" min="0.85" max="1.4" step="0.05" value="${state.settings.size}"></label>
      <p class="size-preview">It was the best of times, it was the worst of times…</p>
      <label class="setting"><span>Theme</span>
        <select id="theme">${['auto', 'light', 'sepia', 'dark'].map((th) => `<option value="${th}" ${state.settings.theme === th ? 'selected' : ''}>${th[0].toUpperCase() + th.slice(1)}</option>`).join('')}</select></label>
      <label class="setting"><span>Sound effects</span><input type="checkbox" id="sound" class="switch" ${state.settings.sound ? 'checked' : ''}></label>
      <div class="setting"><span>Daily reminder</span>
        <span class="row"><input type="time" id="reminder" value="${state.settings.reminder}"><button class="btn small" id="ics">Add to calendar</button></span></div>
      <p class="muted small">Adds a repeating event to your calendar app, so your phone can nudge you to read.</p>
      <div class="setting"><span>Your progress</span>
        <span class="row"><button class="btn small" id="export">Export</button><label class="btn small">Import<input type="file" id="import" accept="application/json" hidden></label></span></div>
      <p class="muted small">Progress is saved in this browser only. Export it to move to another device.</p>
      <button class="btn danger small" id="reset">Reset all progress</button>
    </section>
  `);

  const on = (id, ev, fn) => app.querySelector(id).addEventListener(ev, fn);
  on('#goal', 'change', (e) => { state.goal = Number(e.target.value); persist(); toast('Daily goal updated'); });
  on('#size', 'input', (e) => { state.settings.size = Number(e.target.value); applySettings(); persist(); });
  on('#theme', 'change', (e) => { state.settings.theme = e.target.value; applySettings(); persist(); });
  on('#sound', 'change', (e) => { state.settings.sound = e.target.checked; persist(); });
  on('#reminder', 'change', (e) => { state.settings.reminder = e.target.value; persist(); });
  on('#ics', 'click', () => download('bookworm-reminder.ics', reminderICS(state.settings.reminder), 'text/calendar'));
  on('#export', 'click', () => download(`bookworm-progress-${store.dayKey()}.json`, JSON.stringify(state, null, 1), 'application/json'));
  on('#import', 'change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.v !== 1 || !data.totals) throw new Error('not a Bookworm export');
      localStorage.setItem('bookworm.v1', JSON.stringify(data));
      state = store.load();
      applySettings();
      toast('Progress imported');
      profile();
    } catch (err) {
      toast('That file isn’t a Bookworm export');
    }
  });
  on('#reset', 'click', () => {
    if (!confirm('Erase all your progress, streaks and badges? This can’t be undone.')) return;
    state = store.freshState();
    persist();
    applySettings();
    location.hash = '#/';
    route();
  });
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reminderICS(time) {
  const [h, m] = time.split(':');
  const start = `${store.dayKey().replace(/-/g, '')}T${h}${m}00`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const link = location.href.split('#')[0];
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bookworm//Daily reading//EN', 'BEGIN:VEVENT',
    `UID:bookworm-daily-${stamp}@bookworm`, `DTSTAMP:${stamp}`, `DTSTART:${start}`, 'DURATION:PT10M',
    'RRULE:FREQ=DAILY', 'SUMMARY:Read a little with Bookworm',
    `DESCRIPTION:Keep your streak going: ${link}`, `URL:${link}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Time for today’s reading', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

// ---- routing ---------------------------------------------------------------

async function route() {
  cleanup();
  cleanup = () => {};
  document.querySelector('.modal')?.remove();
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  try {
    if (!state.onboarded) return onboarding();
    if (parts[0] === 'library') return library();
    if (parts[0] === 'profile') return profile();
    if (parts[0] === 'book') return bookPage(parts[1]);
    if (parts[0] === 'read') return await session(parts[1], Number(parts[2]));
    return await home();
  } catch (err) {
    console.error(err);
    render(`<div class="onboard"><div class="onboard-body">${mascot('sad', 130)}<h1>Something went wrong</h1>
      <p>${esc(err.message)}. Check your connection and try again.</p></div>
      <footer class="onboard-foot"><a class="btn primary" href="#/">Back to safety</a></footer></div>`);
  }
}

async function start() {
  applySettings();
  store.checkStreak(state);
  persist();
  try {
    await loadCatalogue();
  } catch (err) {
    render(`<div class="onboard"><div class="onboard-body">${mascot('sleepy', 130)}<h1>Can’t reach the library</h1><p>Check your connection and reload.</p></div></div>`);
    return;
  }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// A new day may begin while the app sits open in a tab.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const before = state.streak.count;
  store.checkStreak(state);
  if (state.streak.count !== before || state.notice) { persist(); if (!location.hash.startsWith('#/read')) route(); }
});

start();
