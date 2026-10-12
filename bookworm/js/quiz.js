/*
 * quiz.js — a few quick questions after each reading, made from the text
 * itself. They aren't a test; they are a gentle nudge to actually read the
 * whole passage rather than scroll to the bottom.
 *
 *   blank:  a sentence from the passage with one word missing
 *   which:  pick the line that appeared today, from lines elsewhere in the book
 *
 * Questions are seeded by book and reading, so a retry asks the same ones.
 */

const STOP = new Set(`about above after again against almost along already also although always among another anything around because before behind being below beneath beside besides between beyond cannot could didn't doesn't during either enough every everything except further hardly having herself himself however indeed itself myself neither never nothing perhaps rather really scarcely several should shall since something sometimes still their theirs them themselves then there therefore these thing things think those though through thus together toward towards under until upon very what whatever when whenever where whether which while whom whose without would yourself yourselves little great quite which might must shall these other others such where while every first last made make said says told upon unto thee thou thine thy`.split(/\s+/));

export function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {  // mulberry32
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const ABBREVIATIONS = /\b(Mr|Mrs|Dr|St|Messrs|Mme|Mlle|Capt|Col|Gen|Rev|Prof|Sr|Jr)\./g;
const plain = (text) => text.replace(/_/g, '');
const paragraphs = (blocks) => blocks.filter((b) => typeof b === 'string' && b !== '***' && !b.includes('\n'));

export function sentences(blocks) {
  const out = [];
  for (const p of paragraphs(blocks)) {
    // Keep "Mr. Darcy" in one piece: hide the abbreviation's dot while splitting.
    const guarded = plain(p).replace(ABBREVIATIONS, '$1․');
    const found = guarded.match(/[^.!?]+[.!?]+["'”’)]*/g) || [];
    for (const s of found) {
      let text = s.trim().replace(/․/g, '.');
      // A sentence cut out of longer dialogue can carry half a pair of quotes.
      if (/^\u201c/.test(text) && !text.includes('\u201d')) text = text.slice(1);
      if (/\u201d$/.test(text) && !text.includes('\u201c')) text = text.slice(0, -1);
      // Chapters often open in capitals ("THERE was..."), which would give the answer away.
      text = text.replace(/^([\u201c\u2018]?)((?:[A-Z][A-Z\u2019]+[\s,]*)+)(?=\s[a-z]|[,;])/, (m, q, caps) =>
        q + caps.toLowerCase().replace(/(^|\s)([a-z])/g, (x, sp, c) => sp + c.toUpperCase()));
      const words = text.split(/\s+/).length;
      if (words >= 8 && words <= 32 && /^["'“‘]?[A-Z]/.test(text)) out.push(text);
    }
  }
  return out;
}

// Words of the same kind look alike as options, so no answer stands out by shape.
function kind(word) {
  if (/^[A-Z]/.test(word)) return 'name';
  if (/ly$/.test(word)) return 'ly';
  if (/ing$/.test(word)) return 'ing';
  if (/ed$/.test(word)) return 'ed';
  if (/s$/.test(word)) return 's';
  return 'word';
}

function wordPool(blocks) {
  const pool = new Map();
  for (const p of paragraphs(blocks)) {
    for (const m of plain(p).matchAll(/(^|[^A-Za-z'])([A-Za-z]{5,})(?=[^A-Za-z']|$)/g)) {
      const w = m[2];
      if (STOP.has(w.toLowerCase())) continue;
      const k = kind(w);
      if (!pool.has(k)) pool.set(k, new Set());
      pool.get(k).add(w);
    }
  }
  return pool;
}

function blankQuestion(sentence, pool, rand) {
  const words = [...sentence.matchAll(/[A-Za-z]{5,}/g)]
    .filter((m) => m.index > 0 && !STOP.has(m[0].toLowerCase()))
    .filter((m) => !/[A-Za-z']/.test(sentence[m.index - 1] || '') && !/[A-Za-z']/.test(sentence[m.index + m[0].length] || ''));
  for (const m of shuffle(words, rand)) {
    const answer = m[0];
    const lower = sentence.toLowerCase();
    const options = shuffle([...(pool.get(kind(answer)) || [])], rand)
      .filter((w) => w.toLowerCase() !== answer.toLowerCase() && !lower.includes(w.toLowerCase()))
      .filter((w) => Math.abs(w.length - answer.length) <= 3);
    const distractors = [];
    for (const w of options) {
      if (!distractors.some((d) => d.toLowerCase() === w.toLowerCase())) distractors.push(w);
      if (distractors.length === 3) break;
    }
    if (distractors.length < 3) continue;
    return {
      type: 'blank',
      prompt: 'Fill in the missing word',
      before: sentence.slice(0, m.index),
      after: sentence.slice(m.index + answer.length),
      answer,
      options: shuffle([answer, ...distractors], rand),
      sentence,
    };
  }
  return null;
}

function whichQuestion(sentence, elsewhere, rand) {
  const fit = elsewhere.filter((s) => Math.abs(s.length - sentence.length) < sentence.length * 0.5 && s !== sentence);
  if (fit.length < 3) return null;
  const distractors = shuffle(fit, rand).slice(0, 3);
  return {
    type: 'which',
    prompt: 'Which line is from today’s reading?',
    answer: sentence,
    options: shuffle([sentence, ...distractors], rand),
    sentence,
  };
}

/*
 * blocks:    the reading's blocks (paragraph strings, headings, breaks)
 * elsewhere: blocks from other readings of the same book, for decoy lines
 */
export function makeQuestions(blocks, elsewhere, seed) {
  const rand = rng(seed);
  const lines = sentences(blocks);
  if (lines.length < 3) return [];
  const pool = wordPool(blocks);
  const third = Math.ceil(lines.length / 3);
  const early = lines.slice(0, third);
  const middle = lines.slice(third, third * 2);
  const late = lines.slice(third * 2);

  const questions = [];
  const tryBlank = (group) => {
    for (const s of shuffle(group, rand).slice(0, 6)) {
      const q = blankQuestion(s, pool, rand);
      if (q) return q;
    }
    return null;
  };
  const decoys = sentences(elsewhere);
  const which = () => {
    for (const s of shuffle(middle.length ? middle : lines, rand).slice(0, 6)) {
      const q = whichQuestion(s, decoys, rand);
      if (q) return q;
    }
    return null;
  };

  for (const q of [tryBlank(early), which() || tryBlank(middle), tryBlank(late.length ? late : lines)]) {
    if (q && !questions.some((x) => x.sentence === q.sentence)) questions.push(q);
  }
  return questions;
}

