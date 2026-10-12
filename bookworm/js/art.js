/*
 * art.js — inline SVG icons and Wordsworth, the bookworm mascot.
 */

const svg = (body, view = '0 0 24 24') =>
  `<svg viewBox="${view}" aria-hidden="true" focusable="false">${body}</svg>`;

export const icons = {
  flame: svg('<path d="M12 2c1 3.2 4.9 5.6 4.9 10.3A4.9 4.9 0 0 1 12 17.2a4.9 4.9 0 0 1-4.9-4.9c0-2 .9-3.5 2-4.6.2 1.5 1 2.6 2.1 2.9C10.6 7.6 11.3 4.4 12 2z" fill="currentColor"/><path d="M12 22a7 7 0 0 1-7-7c0-1.7.6-3.3 1.6-4.6a6.4 6.4 0 0 0 10.8 0A7 7 0 0 1 12 22z" fill="currentColor" opacity=".55"/>'),
  bolt: svg('<path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.6L13.5 2z" fill="currentColor"/>'),
  ice: svg('<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3.5 12 6l3-2.5M9 20.5 12 18l3 2.5M2.8 10.6 6.5 12l-.6 3.9M21.2 13.4 17.5 12l.6-3.9M5.9 8.1l.6 3.9-3.7 1.4M18.1 15.9l-.6-3.9 3.7-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>'),
  home: svg('<path d="M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/>'),
  books: svg('<rect x="3" y="4" width="4" height="16" rx="1" fill="currentColor"/><rect x="8.5" y="2.5" width="4" height="17.5" rx="1" fill="currentColor" opacity=".7"/><path d="m14.3 4.6 3.7-1 4 15.6-3.7 1z" fill="currentColor"/>'),
  user: svg('<circle cx="12" cy="8" r="4.2" fill="currentColor"/><path d="M3.8 21a8.2 8.2 0 0 1 16.4 0z" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" stroke-width="2.4" fill="none"/>'),
  star: svg('<path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z" fill="currentColor"/>'),
  book: svg('<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H11v17H5.5A1.5 1.5 0 0 1 4 18.5zM13 3h5.5A1.5 1.5 0 0 1 20 4.5v14a1.5 1.5 0 0 1-1.5 1.5H13z" fill="currentColor"/>'),
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="currentColor" opacity=".35"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/>'),
  scroll: svg('<path d="M6 3h11a2 2 0 0 1 2 2v12H8v2a2 2 0 1 1-4 0V5a2 2 0 0 1 2-2z" fill="currentColor" opacity=".45"/><path d="M8 17h13v2a2 2 0 0 1-2 2H6a2 2 0 0 0 2-2zM9 7h7M9 10.5h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  crown: svg('<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/>'),
  trophy: svg('<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" stroke="currentColor" stroke-width="2" fill="none"/><path d="M7 3h10v6a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M10 14h4v3h3v4H7v-4h3z" fill="currentColor"/>'),
  sun: svg('<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  moon: svg('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" fill="currentColor"/>'),
  clock: svg('<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.4" fill="none"/><path d="M12 7v5l3.5 2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>'),
  target: svg('<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.4" fill="none"/><circle cx="12" cy="12" r="4.5" stroke="currentColor" stroke-width="2.4" fill="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>'),
  play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'),
  back: svg('<path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
};

/*
 * Wordsworth: a green bookworm in round spectacles peeking over a book.
 * mood: happy | cheer | wow | sad | sleepy
 */
export function mascot(mood = 'happy', size = 120) {
  const mouths = {
    happy: '<path d="M52 66q8 7 16 0" stroke="#1d3b22" stroke-width="3.2" fill="none" stroke-linecap="round"/>',
    cheer: '<path d="M50 63q10 14 20 0z" fill="#1d3b22"/><path d="M54 68q6 4 12 0" fill="#ff8a9b"/>',
    wow: '<ellipse cx="60" cy="67" rx="5" ry="6" fill="#1d3b22"/>',
    sad: '<path d="M52 70q8-7 16 0" stroke="#1d3b22" stroke-width="3.2" fill="none" stroke-linecap="round"/>',
    sleepy: '<path d="M54 67h12" stroke="#1d3b22" stroke-width="3.2" stroke-linecap="round"/>',
  };
  const eyes = mood === 'sleepy'
    ? '<path d="M41 52q6 4 12 0M67 52q6 4 12 0" stroke="#1d3b22" stroke-width="3" fill="none" stroke-linecap="round"/>'
    : `<circle cx="47" cy="52" r="6.5" fill="#fff"/><circle cx="73" cy="52" r="6.5" fill="#fff"/>
       <circle cx="${mood === 'sad' ? 46 : 48}" cy="${mood === 'wow' ? 51 : 53}" r="3.4" fill="#1d3b22"/>
       <circle cx="${mood === 'sad' ? 72 : 74}" cy="${mood === 'wow' ? 51 : 53}" r="3.4" fill="#1d3b22"/>
       <circle cx="49.3" cy="51.5" r="1.1" fill="#fff"/><circle cx="75.3" cy="51.5" r="1.1" fill="#fff"/>`;
  const arms = mood === 'cheer'
    ? '<path d="M30 78q-12-8-14-22M90 78q12-8 14-22" stroke="#4caf50" stroke-width="7" stroke-linecap="round" fill="none"/>'
    : '';
  return `<svg class="mascot mascot-${mood}" style="width:${size}px;height:${size}px" viewBox="0 0 120 120" role="img" aria-label="Wordsworth the bookworm">
    <ellipse cx="60" cy="112" rx="40" ry="5" fill="currentColor" opacity=".08"/>
    ${arms}
    <path d="M34 92q-4-30 8-48" stroke="#43a047" stroke-width="22" stroke-linecap="round" fill="none"/>
    <circle cx="60" cy="56" r="27" fill="#5cbf60"/>
    <path d="M40 38q-6-14 2-20M80 38q6-14-2-20" stroke="#43a047" stroke-width="3.4" stroke-linecap="round" fill="none"/>
    <circle cx="42" cy="17" r="4" fill="#ffc93c"/><circle cx="78" cy="17" r="4" fill="#ffc93c"/>
    <circle cx="38" cy="63" r="4.5" fill="#ff8a9b" opacity=".55"/><circle cx="82" cy="63" r="4.5" fill="#ff8a9b" opacity=".55"/>
    ${eyes}
    <circle cx="47" cy="52" r="10" stroke="#3b2a1a" stroke-width="2.6" fill="none"/>
    <circle cx="73" cy="52" r="10" stroke="#3b2a1a" stroke-width="2.6" fill="none"/>
    <path d="M57 51q3-2 6 0" stroke="#3b2a1a" stroke-width="2.6" fill="none"/>
    ${mouths[mood] || mouths.happy}
    <path d="M14 86q23-8 46 0q23-8 46 0v22q-23-8-46 0q-23-8-46 0z" fill="#c0392b"/>
    <path d="M18 88q21-6 42 1v17q-21-7-42-1zM102 88q-21-6-42 1v17q21-7 42-1z" fill="#fff8ec"/>
    <path d="M60 89v17" stroke="#a5301f" stroke-width="2"/>
    <path d="M24 94q14-3 28 1M24 99q14-3 28 1M68 95q14-4 28-1M68 100q14-4 28-1" stroke="#d9cbb3" stroke-width="1.6" fill="none"/>
  </svg>`;
}
