# My Chessboard

A chess game for students, with a **Lesson Mode** that turns a Wilson lesson into earned chess breaks. Host it with GitHub Pages.

## Files
| File | What's in it |
|---|---|
| `index.html` | Page layout only |
| `css/style.css` | All styling |
| `js/engine.js` | Chess rules and the computer player |
| `js/engine-worker.js` | Runs the engine in the background so the board stays smooth |
| `js/firebase-config.js` | Firebase settings for two-device play and Lesson Mode |
| `js/app.js` | The regular game: board, coach, hints, two-device play |
| `js/lesson.js` | Lesson Mode: teacher panel, time bank, capture cards, dictation pad |

When you change a CSS or JS file, bump the `?v=` number on its line in `index.html` so iPads load the new version instead of a cached one.

## Features
- **Play the computer** at 10 levels, from Beginner to Grandmaster.
- **Adaptive difficulty:**
  - The level goes up after a win (+2 for a clean win with few hints) and down after a loss.
  - During a game, the computer eases off when it's far ahead and pushes back when the student is crushing it.
- **Hints in two steps:** the first tap shows which piece to look at. The second tap shows the move and explains why it's good.
- **Coach:** grades each move (Great, Good, Okay, Mistake). After a big mistake it pauses, shows the threat with a red arrow, and offers to take the move back.
- **Two-device play** (teacher and student) through a room code, using Firebase Realtime Database.
- Saves the game and level on the device. Works by tap or keyboard (arrows, Enter, H for a hint, U to take back, N for a new game).

## Two-device setup
1. In `index.html`, find `var FIREBASE_CONFIG = null;` and replace `null` with your Firebase web app config (including `databaseURL`).
2. Make sure your Realtime Database rules allow reads and writes under `chessRooms`. For example:

```json
{ "rules": { "chessRooms": { ".read": true, ".write": true } } }
```

Merge that into your existing rules rather than replacing them.

## Two-device use
1. On one device, tap **📱 Two devices**, then **Create game**.
2. On the other device, enter the 4-character code.
3. Colors swap on each rematch. Take back undoes the last move on both devices.

## Lesson Mode
Tap **📚 Lesson Mode**. Pick **teacher device** on yours and **student's iPad** on his, then type the 4-character student code on the iPad once. Each device remembers its role after that.

- **Sessions:** start **Day A (Parts 1–5)** or **Day B (Parts 6–10)**. Each session starts with a fresh chess time bank (5:00 by default).
- **Earning chess:** tap **✅ Part done** after each part, and he gets a short chess break (2–3 moves by default, or the rest of his time after the last part).
- **Time bank:** his clock runs only while it's his move during a break. When the bank hits 0:00, chess is done for the day. Nobody loses the game; it's saved for next time.
- **Locked board:** between breaks the iPad shows only the current lesson part. Tapping does nothing.
- **Capture cards:** when he captures, a card pops up for him to read aloud (pawn → sound card or word to know, knight/bishop → real word, rook → nonsense word, queen → sentence). Tap ✓ on your device to add bonus seconds. The capture counts either way.
- **Dictation pad:** opens on its own in Part 8 (or tap *Show the pad now*). Choose 1, 2 or 3 boxes (baseword | suffix | suffix) or Sentence. He writes big on Wilson-style lines. You see his writing live, tap **⭐ Neat** for bonus time, then **Next item** to shrink it onto his dictation sheet. Once a stylus is used, finger and palm touches on the pad are ignored.
- **Settings & word lists:** starting time, bonus amounts, the bonus cap (2:00 by default), moves after each part, and the word lists for capture cards. All of these are saved per student.

Lesson data is stored under `chessRooms/_lessons` and `chessRooms/_lessonIndex`, so the same database rule as two-device play covers it.
