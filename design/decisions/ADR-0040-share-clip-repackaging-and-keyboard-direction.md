# ADR-0040: Share clip repackaging and keyboard row direction

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER for the request itself (two bugs found on a real Galaxy S21); CALL (lead, with screens developer, phone features developer and Hebrew expert) for each design decision below

## Context

On a real Galaxy S21 the user reported two bugs:

1. The three letter rows of the in-game keyboard run in the wrong direction. The letters are the right ones, but each row is mirrored.
2. A clip recorded with the share button showed a few seconds in the game, but the file that reached WhatsApp was exactly 1 second long.

Causes found:

- `KEYBOARD_ROWS` in `src/ui/components/keyboard.ts` is already in the SI-1452 left-to-right order (קראטוןםפ / שדגכעיחלךף / זסבהנמצתץ). The Hebrew expert checked it against the standard Israeli layout, including the five final letters ן ם ך ף ץ. The bug is the `dir="rtl"` on the `.kb` root: the letter rows inherit it, so flex puts ק at the right.
- `recordClip` in `src/platform/share.ts` returns the MediaRecorder output as is. For `video/mp4` that is fragmented MP4 with no duration in the header, so WhatsApp keeps only the first fragment (about 1 s). WebM from MediaRecorder has the same gap: no Duration in Info.

Why it matters (fun first): the keyboard is touched in every exercise, and a child who types on a phone has muscle memory for ק at the top left. The shared clip is the game's bragging reward, and a 1 s clip turns that moment into a letdown. Learning second: mirrored keys cause slips that are counted as spelling misses, especially on final and non-final pairs (ן/נ, ם/מ, ך/כ, ף/פ, ץ/צ), which pulls mastery data down for words the child knows.

## Options considered

Keyboard:

- Reverse the arrays in `KEYBOARD_ROWS`. Rejected: the arrays are already correct and pinned by a test, so reversing would break the SI-1452 order.
- CSS `direction` or `row-reverse`. Rejected in favor of a DOM attribute, which also gives screen readers and tests a left-to-right order.
- `dir="ltr"` on the three letter rows only. Chosen.

Clip:

- Ship fragmented MP4 as is (status quo). Rejected: this is the bug.
- Add a library or ffmpeg.wasm to repackage. Rejected: the project forbids external downloads (no `npm install`), and the clip is small (6 s, about 2 MB).
- Record WebM only. Rejected: it removes the MP4 preference of ADR-0016, and WebM has the same missing-duration gap.
- Pure TypeScript converters in `src/platform`, tested on real recorder output. Chosen.

## Decision

Keyboard:

- Set `dir="ltr"` on the three `.kb-row-1..3` elements only. Keep `dir="rtl"` on the `.kb` root. The bottom row keeps inheriting RTL, so ⌫ is at the right edge and ✔ at the left, with the space bar and ׳ between them. This is the game's own layout, not an exact copy of phone keyboards (Gboard puts Enter at the bottom right).
- Do not reorder the arrays. One fix covers the exercise keyboard and the onboarding name keyboard, because both use `createHebrewKeyboard`.
- The unit test pins the rendered DOM order of each letter row as the exact strings קראטוןםפ / שדגכעיחלךף / זסבהנמצתץ, because the bug was in rendering, not in the array, and the final and non-final neighbours (ם/פ, מ/צ) are where a mirrored slip would be scored as a real spelling error.

Clip:

- `src/platform/mp4-defrag.ts` exports `defragmentMp4(buf)`, which turns fragmented MP4 into progressive MP4, with `src/platform/mp4-box.ts` for the box reading and writing. `src/platform/webm-duration.ts` exports `fixWebmDuration(buf, fallbackMs)`, which writes the missing Duration. Both are pure. `recordClip` applies the right one (by blob type) before it resolves.
- Output layout is ftyp, moov, mdat with moov first (fast start). Movie header timescale is 1000; each track keeps its own media timescale. WhatsApp and gallery apps read the header first and many expect fast start.
- One chunk per (fragment, track) run, in the recorder's original order. This keeps the A/V interleave natural without re-sorting and gives a short `stsc`.
- A track whose first decode time is greater than 0 gets an empty edit (`edts/elst`), and a gap inside a track is closed by stretching the previous sample's duration. Game audio can start later than video (it starts at the first tap) and must stay in sync.
- A last sample with duration 0 takes the previous sample's duration, because fragmented writers often leave it empty.
- A truncated trailing fragment is dropped, not treated as a failure. A clip that loses its last 0.7 s or so is far better than a 1 s clip.
- WebM duration is the last cluster timecode plus the block's relative timecode plus one frame, with the measured recording time as fallback. Info's size is rewritten as an 8-byte vint, so the file never has to be shifted twice.
- Both functions never throw and return their input on any parse or self-check failure. `recordClip` resolves the original blob on any error, so sharing never breaks; at worst it behaves as before. The preview and the shared file use the same repackaged blob, so what the child previews is what gets sent.
- Test inputs are real recorder output: `record-fixtures.mjs` is committed, and records `frag-av.mp4`, `frag-v.mp4` and `rec.webm` at low resolution and bitrate (under about 400 KB each).
- If Playwright's Chromium cannot decode avc1, the mp4 duration e2e assertions are skipped with a stated reason, not faked. The unit tests and the real-phone WhatsApp check carry the proof.
- The e2e specs (`tests/e2e/keyboard-layout.spec.ts`, the `share.spec.ts` extension, `tests/e2e/clip-duration.spec.ts`) belong to the tester per the ownership table. The task schema has no tester owner, so the lead dispatches them after each change.

Scope:

- No change in `src/core`, rules, tuning or content (`game-rules-tuning.md` and `src/content/**` unchanged). Both bugs are presentation and platform bugs. The keyboard fix does remove mis-typing noise from mastery outcomes.
- No new child-facing or parent-facing strings. Any future error message for a failed share goes through `src/i18n` and needs Hebrew expert review.
- No contract change. `recordClip` keeps its signature, the new functions are internal to `src/platform`, and `src/core/types.ts`, `src/app/contracts.ts` and `src/art/types.ts` are untouched.

## Consequences

- The keyboard rows match the standard Israeli layout in both the exercises and the name entry.
- Shared clips should report their real length (about 0:06) in WhatsApp. This is checked on a real phone: checklist item 12 (share clip) and item 6 (keyboard layout).
- The defragmenter is byte-level code that depends on the recorder's output. It is safe by design (any failure falls back to the original bytes), but a Chrome update that changes the fragment layout could silently bring the 1 s clip back. The fixtures and the real-phone check are the guard.
- Supplements ADR-0016 (MP4 preferred, share sheet); that decision is unchanged.
