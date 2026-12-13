# Real-phone checklist

For the user. Run this on the **Samsung Galaxy S21** and on **one budget Android phone** (for example a Galaxy A-series with 3 to 4 GB RAM), in Chrome, on the preview build (`https://vit-apps.github.io/h-gram/preview/`). It covers what the automated tests can't: real voice quality, the microphone, WhatsApp, real book photos, real performance and, above all, whether it is fun.

Mark each item pass or fail on each phone. Write down anything odd, even if you are not sure it is a bug. Total time: about 45 minutes, plus 20 minutes of play for the battery check.

## Setup

1. **Install to the home screen and launch fullscreen.**
   Open the preview URL in Chrome, open the menu and choose "הוספה למסך הבית", then open the new icon.
   Expected: the icon shows the game logo with a Hebrew name; the game opens fullscreen with no browser bar; the "תצוגה מקדימה" ribbon is visible (see item 16).

2. **Hebrew voice quality.**
   Go through onboarding (the sound test), then play and listen to **10 different words** read aloud (the hear-and-type and hear-and-tiles exercises).
   Expected: every word is clearly Hebrew and pronounced correctly (for example ספר read as sefer when it means a book).
   Note any mispronounced word: write the Hebrew word and what you heard. If the phone has no Hebrew voice, the game should say so, switch to exercises without sound, and never go silent mid-exercise; then install a voice (the parents' guide explains how) and test again.
   **Late voices:** on the S21 a Hebrew voice IS installed, so the "no Hebrew voice" notice on onboarding step 1 must disappear within a second or two, and the first mining round must include listening exercises once the child reaches them. If the notice stays although a voice exists, report it (Chrome on Android loads voices late).
   **Back button:** pressing the Android back button inside the game goes back to the island and never closes the game in the middle of an exercise.

## The island

3. **Touch controls on the island.**
   Try each: a one-finger drag rotates the island and a two-finger pinch zooms; a tap on a far spot walks the figure there and places no block; a tap on a block near the figure (inside the dashed circle) opens two buttons, ⛏ and 🧱, and both work; walking over a dropped mini-block collects it with a pop; a glowing סלע נוצץ starts a short 3-word round; holding a finger down for a second does nothing special.
   Expected: no accidental placing while rotating or walking; no way to break the island's bottom layer; building uses one block from the hotbar and breaking drops one block that the figure collects when walking over it; 🧱 is disabled with a short Hebrew hint when nothing is selected or none are left; the two tutorial hints appear once, can be skipped with ✕ and never come back; the camera follows the figure without fighting a manual rotation; during night, tapping a creature walks to it and starts its exercise instead of placing a block.
   **Ore and night:** after the first full mining round a סלע נוצץ should appear on the island (it must look clearly different from the glowing stone block). Walking to it opens a 3-word round, and the loot should spill on the ground next to it. At night one creature should drift slowly toward the figure and the fight should open on contact, never within the first few seconds.

4. **Frame rate feel.**
   Rotate and zoom for 30 seconds.
   Expected: smooth on the S21. On the budget phone it should stay playable (about 30 fps); it may look a little less sharp after a few seconds (the game lowers its quality automatically). Note any stutter, black flashes or a frozen picture.

## Game flow

5. **A mining round.**
   Tap "כרייה" and play a full round of about 5 exercises.
   Expected: each right answer breaks a block with a sound and drops materials into the bag; a wrong answer shows the right spelling with the wrong letter highlighted and a "המשך" button; the round takes about 30 to 60 seconds; the in-game keyboard is the only keyboard (the phone's keyboard never appears).

6. **The game keyboard layout.**
   In an exercise, and again in the name entry at onboarding, compare the game keyboard with the phone's own Hebrew keyboard. Check each row from left to right: top row ק ר א ט ו ן ם פ, middle row ש ד ג כ ע י ח ל ך ף, bottom letter row ז ס ב ה נ מ צ ת ץ. Type one word with a final letter (for example שלום) and check that the right letters appear.
   Expected: the three letter rows run in the same order as on the phone's Hebrew keyboard, so ק is at the top left and פ at the top right. ⌫ is at the right edge and ✔ at the left. Note that this bottom row is the game's own layout; the phone's keyboard puts Enter elsewhere. Note any letter that is not where your thumb expects it.

7. **Hearts and recovery.**
   Make mistakes on purpose until hearts run out.
   Expected: each mistake costs one heart and offers the golden apple (an easier exercise for the same word, +1 heart when right); at zero hearts the character rests and goes to recovery exercises; nothing in the bag or on the island disappears; mobs and boss can't be started at zero hearts.

8. **Night and mobs.**
   After about 5 mistakes, or after leaving the game for more than 30 minutes and coming back, a night should fall.
   Expected: the sky darkens in about 1.5 seconds; a banner shows the creatures; tapping one starts its exercise; defeating all of them brings the day back; creatures never destroy anything.

9. **Crafting.**
   Craft planks and then a crafting table (the starter kit has the materials for planks).
   Expected: you hear the item's name and write it; a right answer pays the cost and adds the item; a wrong answer pays nothing and costs a heart.

10. **Building.**
   Build something for a few minutes.
   Expected: you can build with the starter blocks right away; when a block runs out the game says so and points back to mining.

## Phone features

11. **The microphone in "Broken AI" (הרובוט התקלקל).**
    This exercise sits at the top of the ladder, so it only appears once words are well known; if it hasn't appeared after a long play session, say so in your report. Allow the microphone when asked, hold the microphone button and repeat the robot's sentence.
    Expected: the robot then "types" the sentence with errors and you fix them. It should work even if the recognition is wrong, and tapping "דלג" must also work. Turn voice input off in the parents' settings and check that the exercise still works without the microphone.

12. **Share clip to WhatsApp.**
    Tap "צילום" and record a short tour, then share it to WhatsApp.
    Record the 6 s clip, send it to WhatsApp, and check that WhatsApp shows the length as about 0:06 (not 0:01) before sending.
    Expected: the share sheet opens; the video plays in WhatsApp; the video has sound if you tapped something before recording (the audio starts at the first tap). After sending, check that it plays to the end on the receiving phone, with picture and sound in sync. If sharing doesn't work, the clip should be saved to the phone instead; tell me what happened.

13. **OCR photo of a real book page.**
    In the parents' area (long-press the gear, solve the sum) go to word lists, choose the photo option and photograph a page from a real school book.
    Expected: a progress bar, then editable text. About 60 percent or more of the words should be right; you fix the rest and add the list. Try once with poor light, to see that the failure message is clear. Note the book, the light and what went wrong.

14. **Offline launch.**
    Open the game once with internet, close it, switch on airplane mode, and open it from the home screen.
    Expected: the game loads and plays. (The photo reader needs one online use of the photo screen first to be available offline.)

15. **Backup and restore.**
    In the parents' area, settings, save a backup to a file. Then restore from it (do this on one phone, ideally after changing something small, so you can see the restore worked).
    Expected: the file is named "גיבוי-בונים-מילים-<date>.json"; restore asks for confirmation; after restore the world and progress match the backup.

16. **Preview ribbon and separate storage.**
    Expected: the "תצוגה מקדימה" ribbon is visible on the preview. Progress made in the preview does not appear in the live game (and the other way round), because they store separately. Check this once the live version exists.

## Feel and endurance

17. **Battery and heat after 20 minutes.**
    Note the battery percentage, play for 20 minutes with the screen on, and note it again.
    Expected: no more than about 10 to 15 percent used on the S21; the phone is warm but not hot. Report the numbers for both phones.

18. **Audio by ear.**
    Play through at least one day, one night and one boss fight with sound on.
    Expected: the music changes between day, night and boss with smooth crossfades (no clicks or abrupt cuts); the boss music is exciting but not too busy or tiring; the place and break sounds feel solid and not too thin; nothing is harsh at normal volume. Note what you'd change.

19. **Performance on the budget phone.**
    Repeat a mining round, a night and the boss on the budget phone.
    Expected: the first load is acceptable (note the seconds); play stays smooth enough; there are no crashes or reloads from running out of memory.

20. **Is it fun?**
    Watch a child (or at least yourself) play for 10 minutes without helping.
    Expected: the child understands what to do without explanation, wants one more round, and is not frustrated by mistakes. This is the most important item: write down where the child got bored, confused or stuck.

20. **Special events (new).**
    - After the first mining round of the day, a "אירוע מיוחד" chip appears on the island. Each day it rotates: secret lock (המנעול הסודי), wandering trader (הסוחר הנודד), treasure map crossword (מפת אוצר). Beating a boss also drops a treasure map.
    - Expected: each game is easy to understand without explanation, the crossword reads right to left, the lock's green/yellow/grey colors are clear, and finishing always opens a chest with an emerald. Pressing back mid-puzzle asks before leaving.
    - Tell me which of the three your child likes most and which is confusing.
21. **Clue sign and hear button (new).**
    - In every exercise, the 💡 clue is a big parchment sign right above the word.
    - In exercises where the word isn't read aloud first, the blue button says "שמעו"; after it has played once it says "שמעו שוב".

## How to report

How to report: tell Claude in plain words what you saw (the phone model, what you did, what you expected, what happened, and a screenshot or screen recording if you can). Claude will then run `/improve` with your request: the game designer and the Hebrew expert shape it, the team builds and tests it, and the result appears in the preview for you to try again. For a mispronounced word, just write the Hebrew word and how it sounded; Claude will fix its pronunciation form or ask you to record it from the parents' area.
