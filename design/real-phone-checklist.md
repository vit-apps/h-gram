# Real-phone checklist

For the user. Run this on the **Samsung Galaxy S21** and on **one budget Android phone** (for example a Galaxy A-series with 3 to 4 GB RAM), in Chrome, on the preview build (`https://vit-apps.github.io/h-gram/preview/`). It covers what the automated tests can't: real voice quality, the microphone, WhatsApp, real book photos, real performance and, above all, whether it is fun.

Mark each item pass or fail on each phone. Write down anything odd, even if you are not sure it is a bug. Total time: about 45 minutes for items 1 to 22, plus 20 minutes of play for the battery check, plus about 40 minutes for the math island (items 23 to 36), plus about 70 minutes for math phase 2 and the citadel (items 37 to 56; some of them need several days of play, see the notes).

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

21. **Special events.**
    - After the first mining round of the day, a "אירוע מיוחד" chip appears on the island. Each day it rotates: secret lock (המנעול הסודי), wandering trader (הסוחר הנודד), treasure map crossword (מפת אוצר). Beating a boss also drops a treasure map.
    - Expected: each game is easy to understand without explanation, the crossword reads right to left, the lock's green/yellow/grey colors are clear, and finishing always opens a chest with an emerald. Pressing back mid-puzzle asks before leaving.
    - Tell me which of the three your child likes most and which is confusing.
22. **Clue sign and hear button.**
    - In every exercise, the 💡 clue is a big parchment sign right above the word.
    - In exercises where the word isn't read aloud first, the blue button says "שמעו"; after it has played once it says "שמעו שוב".

## The math island, אי המספרים (new)

Run these on the **preview build, on a phone that already has a word-island save** (the migration is the point of item 23). Items 23 to 36 are for the user and, where marked, for a child. The user is not a math reviewer, but any answer that looks wrong is the most serious thing to report: write down the exact exercise and what the game said was correct.

23. **An old save migrates with nothing lost.**
    Use a phone that played the word island before this version (or restore an old backup file from the parents' area, which also has to work). Open the game.
    Expected: you land on the word island exactly as you left it: the same world, blocks, bag, hearts, skins, parent lists, recordings, an active night if there was one, and the next heart comes after about the same number of right answers as before. The map shows the math island with "חדש!". Nothing on the math island exists until the first visit.
    Note anything missing or different on the word island, even a small thing.

24. **Switching islands.**
    Open the map. Two tabs, אי המילים and אי המספרים. Tap the other island's tab: its path shows, and the big button "עוברים לאי" appears. Tap it.
    Expected: a short portal swirl with a rising sound (under a second), then the new island. Two taps are needed, so it never happens by accident. Switching also works during a night. Close the game on the math island and reopen it: you land on the math island. Hearts, bag, emeralds and skins are the same on both islands; the world, the creatures and the bosses are separate. The Android back button on the map goes back to the island and never closes the game.

25. **The first five minutes on the math island (watch a child if you can).**
    On the first arrival there is a welcome chest (number stones, terracotta, wood, a torch). The first exercise points a finger at the ones column with "מתחילים מהאחדות". The first round is about 2 minutes. After it a סלע נוצץ appears next to the rails.
    Expected: the child understands what to do without help, gets something broken or filled on every right digit, and wants a second round. Write down where the child stopped, asked or got bored.

26. **Digit keypad and the largest layouts on 360×640.**
    Open, on the budget phone: a 5-digit subtraction with borrow blocks (the canyon), a 3-digit by 2-digit tower (the mountains), and a mixed-number well (the meadow of wells). These come late in the ladder. If you do not want to play for days to see them, tell Claude and a preview link that opens them directly can be prepared (the test hooks allow it).
    Expected: the whole exercise and the keypad are visible with no scrolling; the digits are big and clear; keys are easy to hit with a thumb; the phone's own keyboard never appears; numbers, columns and fractions read left to right as in a notebook, even though the rest of the screen is right to left.

27. **The five games, one by one.**
    Play each for a few minutes: מכרה העמודות (add and subtract in columns), מסילת הקרונות (facts), בניית המגדל (multiplication floors), מי גדול יותר? (fractions) and מילוי הבאר (adding fractions).
    Expected, for every game: every right input breaks, fills or moves something at once; a wrong input is soft (a shake, no harsh sound); carry and borrow blocks are visible and make sense; the explanation after a miss is kind and short. In the well, write 11/8 where a mixed number is asked and check that it is a friendly nudge and does not cost a try or a heart. In the compare game, check the equal pair (2/4 and 1/2). In a subtraction, check a result with leading zeros (for example 10000 minus 9999).
    Tell me which game the child likes most and which is confusing or boring.

28. **Facts: the minecart.**
    Expected: a streak speeds the cart up and lays track; a miss brakes it, but it never derails; in a mining round the single fact is a quick hop. A סלע נוצץ on the math island starts a ride of six facts that ends at a station where the loot spills.

29. **The fuse (timer).**
    Fight a boss on the **word island** and one on the math island. Let a fuse run out once on purpose.
    Expected: a burning fuse is shown next to the exercise, and there is no number counting down. The first limits feel generous. When the fuse runs out it pops softly, shows the answer, costs exactly one heart and the item comes back at night; nothing else is lost. Switching to another app and back pauses the fuse. The first night on an island has no fuse. A fast creature (a lit fuse on its head, an orange glow, "זריז" in its name) shows up on later nights. A mining round and the golden apple never have a fuse.
    Say how it felt: exciting, or stressful for the child.

30. **The timer switch.**
    In the parents' area, settings, turn the fuse off, then fight a boss and a night creature.
    Expected: no fuse anywhere, no timeouts, and fast creatures look and act like normal ones. Turning it on again brings the fuse back.

31. **The parents' math progress.**
    After a few rounds, open the math progress screen in the parents' area.
    Expected: each skill shows the highest level learned, in plain Hebrew; the multiplication table from 2 to 9 is a heat map (green learned, yellow in progress, red recent misses, grey unseen) with a strip for the ×10 facts; each island shows its worlds, the current world and how close the boss is. Facts you got wrong in the game are red. Open the parents' guide and read the math sections: do they match what you see?

32. **Night on the math island.**
    Make a few mistakes on purpose until a night falls on the math island.
    Expected: creatures with a small number or sign badge; defeating one means solving a fresh exercise of the same kind and level; the same creature shows the same exercise if you close and reopen the game; creatures never destroy anything; a waiting night on one island does not block the other.

33. **The boss and the fork.**
    Play to the boss of the math island's third world (עמק הקרונות). If you do not want to wait, tell Claude and a preview link that gets you there can be prepared.
    Expected: two warm-up facts in a cart ride, then six timed exercises from easy to hard; each right warm-up gives a spark that absorbs one lost heart; four right out of six win; afterwards two paths open on the map (towers and wells) and you can choose.

34. **Performance, battery and offline on the math island.**
    Repeat items 4, 17 and 19 and item 14 (offline launch) on the math island.
    Expected: about 30 fps on the budget phone with the island, a number-block creature and the exercise overlay; no more battery use than the word island; after one online visit, the math island and all five games load and play in airplane mode.

35. **Sound by ear.**
    Listen on both phones to: the digit cracks (the pitch should rise one step per column), the carry "tok", the cart whistle and brake, the tower clunk, the well glug, the fuse hiss and soft pop, and the portal chord.
    Expected: nothing harsh at normal volume; no clicks; each sound is easy to tell from the others. Note what you would change.

36. **Is the math island fun?**
    Watch a child (ideally one who finds math hard) play for 10 minutes without helping, then ask what the child would do next.
    Expected: they want one more round and the fuse does not frighten them. This is the most important math item: write down where they got bored, confused, stuck or scared, and whether the first level was too easy or too hard.

## Math phase 2, the multiplication wall and the citadel (new)

Run these on the **preview build**, on the same two phones. They cover what the automated tests can't: a real child's save, real voices, real thumbs and real days. The user asked for harder math from the school worksheets, a multiplication table the child crafts, and harder spelling, so the main question is whether it is **still too easy, now too hard, or fun**. A few items need days of play (the table's iron and gold take days and weeks by design). Do not rush them; say what you see after one session and again after a week. As in items 23 to 36, any answer that looks wrong is the most serious thing to report: write down the exact exercise and what the game said was correct.

37. **A real phase-1 save moves up with nothing lost (the most important item of this section).**
    Use the phone that already has a save from the previous version, with both islands played (the math island parked with a night, some drops, a builder's order, word lists with recordings). Take a backup file first (parents' area, settings and backup), and keep it. Then open the new preview.
    Expected: you land where you were. The word and math worlds look the same, the bag, hearts, skins, parent lists and recordings are all there, an active night is still there, and the next heart comes after about the same number of right answers. No error screen. Then open the parents' area, restore the **old backup file** and check that it also loads, as a word island plus a math island.
    Note anything missing, even a small thing.

38. **The new worlds open from an old save.**
    If the old save had beaten the valley boss (עמק הקרונות) and the wells boss, open the map of the math island.
    Expected: the new worlds that those wins open (היכל הגבישים, מפלי השברים, and חוות הגדרות if the towers boss was beaten) are open without a new fight, and every beaten world with new levels shows a "חדש" dot. Nothing beaten is lost. The village (כפר הסיפורים) stays locked until both the farm and the temple bosses are beaten, and the card says so in words.
    Also, over a few days in the valley (with a child who is not on the jump): new multiplication facts soon come from ×6 to ×9, the valley's own group, and the boss opens after about a week of one session a day, not after weeks. Write down how many sessions it took.

39. **The jump challenge (קפיצת יהלום).**
    On a world that is open and not beaten, tap the jump button, and play the five exercises. Try once to get four or five right, and (on another day) once to get three or fewer.
    Expected: four or five right: a "קפצתם!" banner, the right levels are learned and the boss is ready. Three or fewer: nothing is lost, the right answers still count, and the button says it opens again after one mining round. Hearts are never taken. You can try only once a day per world, and there is no jump in the multiplication table.

40. **The awakened boss.**
    On a world whose boss was beaten before but that has new levels (the valley or the mountain towers), learn the new levels and open the boss.
    Expected: a bigger boss with gold trim and the old name plus "הגדול" or "הגדולה"; six exercises, at least three from the new levels; a win gives two emeralds and an apple, once, with no second skin.

41. **The seven new games, one by one.**
    Play each for a few minutes (a preview link that opens a level directly can be prepared if you do not want to climb): מדף השברים (order four fractions), the multiplication row (skip counting with blanks), the farm (area and perimeter), the temple (diagonals), מכונת הסדר (order of operations), גבעות העיגול (rounding and estimates) and the story village (word problems).
    Expected, for every game: every right input breaks, fills or moves something within a moment; a wrong input is soft; the explanation after a miss is kind, short and says the real mistake. A right answer in another form is never a miss: an area written without its unit gets a friendly nudge, 1 3/9 and 1 1/3 are both accepted, a square called מלבן gets a nudge, a perimeter typed as twice the sum of the sides is right, any valid first step in the merge machine is right, and any valid hexagon split is right. Tell me which game the child likes most and which is confusing, boring or too long.

42. **The comparison signs read in the right direction.**
    In the fraction comparison with signs (a late level of the wells and the falls), find a pair like 5/8 and 5/6.
    Expected: the row reads left to right as in a notebook, with the sign between the two fractions and pointing to the right one. The sign must never look mirrored. If you are unsure, take a screenshot and send it.

43. **The largest layouts on the budget phone, 360×640.**
    Open: an order-of-operations exercise with parentheses and four steps, a six-digit subtraction, a word problem (the read-aloud button visible) and a decagon in the temple.
    Expected: the whole exercise and the keypad are visible with no scrolling, the digits are big, and the phone's own keyboard never appears.

44. **A word problem with the real Hebrew voice.**
    In a story, press the read-aloud button.
    Expected: the Hebrew voice reads the story clearly, numbers over a thousand are read as numbers ("אלף שבע מאות" and not digit by digit), and the story can also be read without sound. On a phone with no Hebrew voice, the story and the exercise still work.

45. **The multiplication wall, the first visit.**
    Open the math island, then open the table (tap the frame, or the grid button).
    Expected: an 11 by 11 grid that fits the screen with no scrolling, with row 1 and column 1 already lit as a gift. The numbers read left to right like the printed table. On a save that already knew facts, those blocks fly in one after the other (at most about two seconds) with a friendly message, and nothing the child knew is missing.

46. **Crafting a row.**
    Get row 5 (or 2, or 10) to stone (answer its facts in rounds, or ask Claude for a preview link that sets them up), then tap "יוצרים שורה".
    Expected: a skip-counting row with three blanks, no fuse and no hearts at stake. Two right out of three craft the row: the ten blocks fuse, the row slides into the frame on the island, you get an emerald and ten number lamps, and the achievement. Try failing it twice on purpose: the row says "השורה מחכה לסיבוב הבא", the button stays off even after you close and reopen the game, and a finished mining round opens it again.

47. **Cracks and repair, and no farming (several days).**
    Make a mistake on a fact that is already a stone: a crack appears on the block (on the screen and on the island), and the block keeps its colour. Answer it right twice: the crack seals.
    Then try to cheat the table: drill the same fact many times in one day, and ride the same row four times in one day.
    Expected: iron and gold do not come from drilling in one day (they take days and weeks), the row card shows how many rides with materials are left today, the fourth ride in a day gives table progress, one stone and a "you strengthened N cells" chip but no other materials, and nothing can be bought or crafted to fill a block. Report if you can fill a block any other way.

48. **The wall and the beacon (long term, ask Claude for a preview link).**
    With every row crafted, tap the last window and answer it.
    Expected: the frame becomes the wall, it glows at night and lights the island, you get the new look "אלוף לוח הכפל" and three emeralds. With every block at gold, a beam of light rises into the sky and shows on the map.

49. **The citadel opens (word island).**
    After the first word boss (or with a strong child, by the fast lane), look at the island.
    Expected: a fanfare, the message "תחנה חדשה במצודה!", and the citadel on the island, with a key count in the corner. A key comes after each full mining round (at most three). The first run in each station each day is free. The citadel is closed at night and when the character rests.

50. **The six stations, one by one (use the real Hebrew voice).**
    Play each station once on stone and, if the child can, once on iron: גשר המשפטים, דו־קרב המילים, בלש השגיאות, נפחיית השורשים, זירת האיות and מגילת הסיפור.
    Expected: every station is clear within a few seconds without help; a mistake blows out a lantern, never a heart (except in the scroll); a run ends gently when the lanterns are out and still gives a chest; the sentences are read in a clear Hebrew voice, and in the duel the two words that sound the same are read the same way; the in-game Hebrew keyboard is used and the phone's own keyboard never appears. In the arena, the fuse is fair (it starts from the child's own speed). In the scroll, the child can hear each sentence twice, gets one fix pass, and wins with two or fewer wrong words. Say which station is the most fun and which is confusing or too hard.

51. **Citadel layouts at 360×640 and on a larger phone.**
    Open the bridge on diamond (typed prefixes), the detective on diamond (hidden count) and the scroll.
    Expected: the sentence, the blocks or the note and the keyboard are visible with no scrolling, and the keyboard keys are easy to hit with a thumb.

52. **A citadel mistake comes back at night.**
    Make a spelling mistake on purpose in a station on a word from the game, then let a night fall.
    Expected: that word returns as a creature in the night, and it is still there after you leave the world and come back.

53. **The citadel tower and the table frame: performance, battery, offline.**
    Repeat items 4, 17 and 19 and item 14 on both islands, with the tower on the word island and the frame on the math island.
    Expected: about 30 fps on the budget phone; no more battery use than before; after one online visit, both new areas load and play in airplane mode.

54. **Sound by ear.**
    Listen on both phones to the new sounds: the block landing with its twin an octave higher, the row chord, the fence tock and the tile slap, the beam zap and fizzle, the merge chunk, the cart whoosh, the drain, the anvil hammer, the bridge block and the lava plop, the case-closed stamp, the combo, the lantern going out, and the arena music getting faster with the combo.
    Expected: nothing harsh at normal volume, no clicks, and each sound is easy to tell from the others. Note what you would change.

55. **The parents' guide and the parents' screens.**
    Read the new sections of the guide (the citadel, the six stations, advanced spelling, the seven new games, the multiplication wall, the jump), and open the parents' progress screens.
    Expected: the guide matches what you saw in the game, with no sentence that is wrong or confusing and no Latin letters. The parents' view shows each new skill, the child's multiplication table (read-only, with a button to see it as the child does) and the citadel stars. Say what is missing.

56. **Is it still too easy? Is it fun?**
    Watch the child play for 10 minutes on the math island and 10 minutes in the citadel, without helping, then ask what the child would do next. Try the jump with a strong child.
    Expected: the math feels like the school worksheets and not like a game for younger children, the child wants one more round, and the fuse does not frighten. This is the most important item of this section: write down where the child got bored, confused, stuck or scared, which level felt too easy and which too hard, and whether the table or the citadel is the reason to come back tomorrow.

## How to report

How to report: tell Claude in plain words what you saw (the phone model, what you did, what you expected, what happened, and a screenshot or screen recording if you can). Claude will then run `/improve` with your request: the game designer and the Hebrew expert shape it, the team builds and tests it, and the result appears in the preview for you to try again. For a mispronounced word, just write the Hebrew word and how it sounded; Claude will fix its pronunciation form or ask you to record it from the parents' area.
