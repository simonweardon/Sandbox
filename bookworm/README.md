# Bookworm

A daily reading habit app in the style of Duolingo, for classic books that are
in the public domain. Every book is cut into readings of about five minutes.
You set a daily goal, read, answer a few quick questions, and keep a streak going.
Wordsworth the bookworm cheers you on.

There is no build step and nothing to install:

```sh
cd bookworm
npm start            # http://localhost:3000
```

It has to be served over HTTP, because opening `index.html` straight from disk
won't load the books. Any static server works.

## What it does

- **Daily goal.** Pick 1–4 readings a day (about 5–20 minutes). The ring on the
  home screen fills as you go.
- **Streaks.** Meeting your goal adds a day to your streak. Every 7 days in a row
  earns a **streak freeze** (you can hold up to 2), which is spent automatically
  to cover a missed day.
- **The path.** Each book is a winding path of readings, grouped by chapter
  (and part, where the book has them). Finished readings turn gold, and you can
  tap one to read it again.
- **Reading.** A calm serif page with chapter headings, verse and italics kept
  from the original. The "finished" button only unlocks once you reach the end.
  Time is counted only while the page is visible and you've interacted in the
  last minute.
- **Quick check.** Three questions made from the passage itself: two
  fill-in-the-blank questions (one from the start of the passage, one from the
  end) and one "which line was in today's reading?". The blanks come from the
  start and end on purpose, so skimming to the bottom doesn't work. Re-reading
  something you've already done is allowed but earns nothing, so a streak can't
  be padded.
- **XP, badges and stats.** 10 XP per reading plus 5 per correct answer.
  There are 13 badges (streaks, words read, books finished, early bird, night
  owl and more), a 15-week heatmap, and totals for words and time.
- **Library.** 25 classics, sorted into quick reads and long journeys, each
  with an estimate of how long it will take at your pace.
- **Reminders.** Profile → *Add to calendar* downloads an `.ics` file with a
  daily repeating event at your chosen time, so your phone's calendar does the
  nudging.
- **Installable and offline.** It's a PWA: add it to your home screen, and any
  book you've opened keeps working without a connection.
- Light, sepia and dark themes, adjustable text size, sound effects, and
  keyboard shortcuts in quizzes (`1`–`4`, `Enter`).

Progress lives in your browser's `localStorage`, so it stays on that device.
*Export* and *Import* in the profile move it to another one.

## The books

| Quick reads (under 40 readings) | Long journeys |
| --- | --- |
| Metamorphosis, Jekyll and Hyde, Alice in Wonderland, A Christmas Carol, The Call of the Wild, The Time Machine, The Wonderful Wizard of Oz | Peter Pan, The War of the Worlds, The Hound of the Baskervilles, Treasure Island, Tom Sawyer, Frankenstein, The Picture of Dorian Gray, The Secret Garden, Anne of Green Gables, The Adventures of Sherlock Holmes, Wuthering Heights, Pride and Prejudice, A Tale of Two Cities, Dracula, Little Women, Great Expectations, Jane Eyre, Moby-Dick |

All the texts are public domain and come from Project Gutenberg, via the
[GITenberg](https://github.com/GITenberg) mirrors. The processed books are
committed in `books/`, so the app needs no network access to Gutenberg.

### Adding a book

1. Add an entry to `BOOKS` in `tools/build-books.cjs`. It needs the GITenberg
   repo name, the Gutenberg number, a cover colour, a one-line blurb, and a
   `heading` regex that matches the book's chapter lines (`titleNext` if the
   chapter's name is on the following line, and `part` for part or volume
   headings).
2. Run `npm run build:books` (add `--cache DIR` to keep the downloads), then
   check the chapter list it prints.

The build script strips the Gutenberg header and footer, ignores the table of
contents, joins wrapped lines back into paragraphs, converts to curly quotes and
em dashes, and splits each chapter into evenly sized readings at paragraph
breaks. Very short chapters are folded into the next reading.

## Files

| File | Contents |
| --- | --- |
| `index.html`, `css/app.css` | The page and every style, including the themes |
| `js/app.js` | Screens and routing: onboarding, path, reading session, library, profile |
| `js/store.js` | Saved state: progress, daily goal, streak and freezes, XP, badges |
| `js/quiz.js` | Builds the questions from a reading's text |
| `js/art.js` | Inline SVG icons and the Wordsworth mascot |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and installing to the home screen |
| `books/` | Generated book data (`index.json` is the catalogue) |
| `tools/build-books.cjs` | Turns Gutenberg texts into `books/` |
| `server.js` | A small static server with no dependencies (also what Railway runs) |
| `test/` | `npm test`: streak rules, question generation, book data |

## Deploying

`bookworm/` is self-contained. On Railway, create a service from this repo and
set its root directory to `bookworm`; `railway.json` there starts `server.js`.
Any static host (GitHub Pages, Netlify and so on) also works if you point it at
this folder.
