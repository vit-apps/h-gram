# Word island, advanced games: the citadel (game-designer)

Status: design, phase 1. Not built. Requested 2026-12-23 ("more advanced games and more challenging exercises for the spelling").
Reads with: `game-rules-tuning.md`, ADR-0042 (events), ADR-0047 (fuse), `src/ui/screens/exercise.ts` (the 10-step ladder).
Hebrew names are working names. The Hebrew expert has the final say, and every on-screen string goes to `src/i18n/*`.

## 0. The problem and the bet

The word island has one difficulty curve: the 10-step ladder. A strong reader reaches `hear-type` on most words quickly (fast track) and then only sees the same six screens again, plus dictation at the boss. The ceiling is low, and nothing new happens between bosses. The child is bored, not challenged.

The bet: one new place on the island, the **citadel** (working name: **מצודת האתגרים**). It has six game stations. Each one trains a skill the ladder never reaches:

| Skill (4th grade and up) | Ladder today | Citadel game |
|---|---|---|
| The root decides the hard letter (כתב → מכתב keeps ת) | none | Root forge |
| Prefixes ו/ה/ב/כ/ל/מ/ש glued to a word inside a sentence | `prefix` tag only, single words | Sentence bridge |
| Proofreading: errors of unknown number and place | find-mob: exactly 1 error, in 1 sentence | Proofreading detective |
| Meaning decides the spelling (עור/אור, תור/טור, כן/קן) | sound-alike, without meaning | Homophone duel |
| Fluency: fast, automatic spelling | the fuse at the boss only | Spelling-bee arena |
| Writing a whole short text | dictation of 1 sentence | Story scroll (the citadel's boss) |

Fun first. Each station is a block-world place with its own toy (anvil, bridge over lava, magnifying glass, duel ring, arena gates, ancient scroll) and its own run-local stakes, so it feels like a real challenge but nothing is ever lost.

Games considered and dropped:
- **Word search / memory pairs:** recognition only (already dropped in ADR-0042).
- **Free-text story writing:** it cannot be checked offline without an answer key.
- **A Hebrew "Scrabble" board:** fun, but needs a full dictionary to validate. We'd have the same problem ADR-0042 solved for the secret word, only bigger.
- **Typing race against a ghost:** this is the arena without the block-world fiction. It was folded into the arena as "beat your own best".

## 1. Where it lives and when it opens

### 1.1 Not a 7th biome (for now)

Putting the advanced games after the fire biome would hide them for weeks, and the child who needs them most (the one who finds the game too easy) needs them *now*. The citadel is a **tier across the biomes**: a structure on the word island that opens after the first boss. Each station opens with a boss **or** a fast lane, whichever comes first. The fast lane is evidence of skill, so a strong reader skips the wait. There is no placement test.

| # | Station (working name) | Opens at boss beaten | …or fast lane (built-in items) | Why this order |
|---|---|---|---|---|
| 1 | Sentence bridge, **גשר המשפטים** | meadow | 4 sentences at level ≥ 1 | Meadow already has sentences and grade-2 prefixes. It is the gentlest station and gives an instant new hook right after the first boss. |
| 2 | Homophone duel, **דו־קרב המילים** | forest | 20 words at level ≥ 4 (hear-tiles) | Needs the sound-alike traps the child has met by then. Short, 1 minute. |
| 3 | Proofreading detective, **הבלש המתקן** | desert | 8 sentences at level ≥ 2 | Needs sentence writing (missing-word) first. |
| 4 | Root forge, **נפחיית השורשים** | mountains | 30 words at level ≥ 5 | Grade-3/4 morphology. It is the heaviest learning idea, so it opens once the ladder is mostly climbed. |
| 5 | Spelling-bee arena, **זירת האיות** | caves | 40 words at level 5 with ≥ 2 correct | Fluency only makes sense on words already known. A fuse on unknown words would only measure fear (as with the timer rule, 4.1 of the math spec). |
| 6 | Story scroll, **מגילת הסיפור** (citadel boss) | fire **or** 2+ stars on all 5 stations | n/a | The climax: a 3-sentence dictation. |

- The citadel structure appears on the island the moment station 1 opens. It grows a floor for every star earned (§4.3), so the child *sees* the progress in the 3D world.
- Opening a station is a big moment: a fanfare, a goal chip "תחנה חדשה במצודה!", and the station gets a world marker like the event marker.
- Pacing check (to be guarded by a pacing sim, as in `pacing.test.ts`): strong reader, station 1 within about 11 rounds (first session) and station 2 by the fast lane within about 25 rounds. Average reader: station 1 by about round 33.

### 1.2 A later option: a 7th biome (phase 2, needs content)

Once the bank has grade-5/6 content (construct state, verb patterns, longer words), a biome after fire, working name **ממלכת העננים** (sky kingdom), can reuse the citadel stations as its round types and the scroll as its boss. It is not proposed now. It needs a `BiomeId` contract change and about 150 new items from the Hebrew expert.

### 1.3 Keys: mining stays the core loop

- A **citadel key** (working name **מפתח המצודה**) is earned for each full mining round (any score). The child can hold at most 3. The first run of the day at each station is free.
- One station run costs 1 key. A run is about 2 minutes against about 1 minute for a mining round, so play stays about half mining and half citadel at most, and new words keep entering through mining.
- Reason: without keys the child would stay in the arena, new words would stop arriving, and the scheduler (the learning engine) would starve. With keys the citadel is a reward for mining, not a replacement.
- Like events, the citadel is closed at night (mobs first) and at 0 hearts. It never interrupts a round.

## 2. Shared rules for every station

### 2.1 Hearts and run-local stakes

- **Hearts are never at stake in the citadel** (same as ADR-0042). These are harder games, and losing hearts there would make the harder game a trap.
- Each run has its own stakes: **3 lanterns** (working name **פנסים**). A wrong answer blows one out. When all 3 are out, the run ends early. The child still keeps the chest for what was done (§4.1). Stakes feel real (a 9-year-old wants to *lose* something), but nothing the child owns is lost.
- The shield and the golden apple don't apply here. The citadel has its own rules, and keeping them separate keeps them simple.

### 2.2 Which words

- **Own bank items:** only items the child has answered correctly at least once (same rule as events: no blind tests inside a bonus). Weaker and overdue items come first.
- **New content** (root families, homophone pairs, scrolls) comes from new content modules (§6). An item there that is not a bank item is **practice only**: stats and streak, no mastery. This is the letter-chest rule from ADR-0042 (c).
- Prefixed and variant items follow the `NO_PUZZLE` logic wherever a single exact form is needed (detective, forge). Elsewhere variants are accepted, as in `checkAnswer`.
- `misspell` / `misspellCandidates` (`core/exercises/misspell.ts`) produce every planted error, so errors are always the real traps (ט/ת, כ/ק, א/ע, final letters, מלא/חסר), never random noise.

### 2.3 Mastery mapping (one helper, `recordCitadelWord`, built on `recordEventWord`)

| Outcome | Records as | Reason |
|---|---|---|
| A bank item produced correctly (typed or built), with no help | **correct**: XP, Leitner on-time rule, heart regen, streak | Production at a harder level than the ladder is strong evidence. |
| The same, chosen from 2 options (duel tier 1–2) | **practice** if the item is at level ≥ 3; **correct** if below | Recognition shouldn't move a high level. For a low-level word it is real progress. |
| A wrong spelling of a bank item | **miss**: mastery rule as usual, added to `pendingMisses` | Misses must feed the night. That is the learning engine. |
| A timeout in the arena | **nothing** recorded; one lantern is lost | Arena speed is fluency, not knowledge. Turning a speed game into a night generator would punish the fast mode. |
| Help used (reveal) | **miss** | Same as events. |
| Never | fast track | A citadel game is not a ladder step. |

No ladder levels are added. `WORD_LADDER` and `SENTENCE_LADDER` stay as they are. The citadel is a parallel track. On top of the ladder it gives a per-item **gold seal** (working name **חותם זהב**): a bank item produced correctly in 3 different citadel stations gets a gold frame in the word book. That gives a visible "master" step above the ladder top without touching the scheduler.

### 2.4 Tiers inside each station: the real difficulty knob

Every station has 3 tiers: **stone, iron, diamond**. These are the familiar ore colours, so a child reads them as "harder" at once.
- Stone is open from the start. Iron opens after 2 stars at stone, and diamond after 2 stars at iron.
- The child can pick any open tier. The station suggests the highest tier where the child's last 3 runs averaged at least 2 stars. If two runs in a row get 0 to 1 stars, it suggests one tier down, gently ("נסו את דרגת הברזל"), and never forces it.
- Stars per run: 3 = no lantern lost, 2 = 1 lost, 1 = finished, 0 = ran out of lanterns.

## 3. The stations

### 3.1 Sentence bridge, גשר המשפטים (prefixes, word order)

**Fiction:** a lava river and a bridge made of word blocks. Each correct block slides into place and the avatar walks one step. When the sentence is done, the avatar crosses and the bridge glows. A run is 3 sentences (3 bridges), about 2 minutes.

| Tier | The child does | Trains |
|---|---|---|
| Stone | Puts the shuffled word blocks of a heard sentence in order. Prefixes are already glued. | Word order, reading |
| Iron | The same, but 1 to 2 focus words come bare with a prefix chip shelf (ו ה ב כ ל מ ש). The child glues the right prefix: "הלכנו ___ (בית)" → לבית. | Choosing and gluing prefixes |
| Diamond | Hears the sentence and builds it. The prefix words have to be typed in full on the keyboard. | Writing with prefixes, no scaffold |

- Sources: bank sentences. Prefix words come from a segmentation map the Hebrew expert writes (§6), because `ה` in הנחש is a prefix but in הר it is not, and code can't tell the two apart.
- A wrong block or prefix shakes and blows out a lantern. The block falls into the lava with a "plop". It is the funny "fall" moment children love in block games, with no real loss.

### 3.2 Homophone duel, דו־קרב המילים (meaning decides spelling)

**Fiction:** a duel ring with a mirror knight who copies the child's look but in grey. It is a best of 5. Each hit knocks the knight back a block, and the 3rd hit knocks him out of the ring.

- Each round is a context sentence with a gap and the two spellings of one sound: "השמש נותנת ___" אור/עור; "עמדנו ב___ לגלידה" תור/טור; "הציפור בנתה ___" קן/כן.
- The knight's lanterns are the run's stakes. A wrong pick costs a child lantern.

| Tier | The child does |
|---|---|
| Stone | The sentence is read aloud. The child taps 1 of 2 swords. |
| Iron | The sentence is not read aloud: the child has to read it. Same 2 options. Plus a 2nd gap in the same sentence (both words of the pair, in two places). |
| Diamond | Hears the sentence and types the gap word. The trap letter decides the hit. |

- Content: about 25 pairs, each with 2 context sentences, one per meaning (§6). The pairs come first from the bank's trap tags: alef-ayin, tet-tav, kaf-kuf, samech-sin, het-chaf.
- It is short (about 1 minute), so it is the best "one more" game. A 5-0 win gets a slow-motion knockback (juice).

### 3.3 Proofreading detective, הבלש המתקן (proofreading)

**Fiction:** a villager's note ("מכתב מהכפר") with a stain and ink errors. The detective's magnifying glass glows over a word when the child taps it. A run is 1 note.

- The note is 2 to 4 bank sentences on one theme (from the scroll content, or 2 to 3 bank sentences from the same biome). Errors are planted with `misspell` on words that have a trap tag.
- Tap a word → mark it as wrong → fix it with the keyboard (as in find-mob, but in a text).
- A wrong tap on a correct word blows out a lantern. Detectives "accuse" carefully. This removes the "tap everything" strategy.

| Tier | Sentences | Errors | Shown? |
|---|---|---|---|
| Stone | 2 | 2 | "2 טעויות" shown, with a counter |
| Iron | 3 | 3 | Count shown, and 1 decoy: a correct but tricky word (for example a word with ט that looks like a ת trap) |
| Diamond | 4 | 2 to 4 | **Count hidden.** The child presses "הפתק מתוקן" to finish. A missed error at the end costs a lantern and is shown. |

- The diamond tier is real proofreading, the 4th-grade skill parents ask for: "check your own writing".
- Each fixed error stamps a red "✔ נתפס". At the end, a "case closed" stamp lands on the note.

### 3.4 Root forge, נפחיית השורשים (word families)

**Fiction:** an anvil and three glowing root ingots (for example כ־ת־ב). Each family word the child forges is a hammer strike with sparks, and the forged word goes on the family shelf as an item (an icon of מכתב, a pen for כותב). A run is 1 family, 4 to 5 words, about 2 minutes.

- The clue for each word is its meaning ("מי שכותב", "מה ששולחים בדואר"). The root letters are the anchor: if the child knows כתב with ת, then מכתב, כתובת and כתיבה keep the ת. **The root is the rule behind the ט/ת, כ/ק, ס/ש, א/ע choice.** No other exercise teaches this, and it is the most useful tool for a 9-year-old's spelling.

| Tier | Root shown? | Input |
|---|---|---|
| Stone | Yes, as locked ingots in the right slots | Tiles: only the pattern letters (מ, ו, י, ה…) are added around the root |
| Iron | Yes, above the anvil | The whole word on the keyboard |
| Diamond | No. The child hears an anchor word ("כתב") and must find the root | The whole word on the keyboard, plus 1 "intruder" word to reject (a word that looks related but isn't, for example a ת/ט look-alike) |

- Content: about 30 roots from the Hebrew expert, with 4 to 6 family words each. Roots with a trap letter come first: כ.ת.ב, ט.י.ל, ק.ר.א, ס.פ.ר, ע.ב.ד, ח.ש.ב, ש.מ.ר, ת.פ.ר, ט.ב.ע, ק.ש.ר. Family words already in the bank are recorded normally. The rest are practice (§2.2).
- 3 stars on a family adds its trophy to the shelf. A full shelf of 10 families is an achievement (§4.2).

### 3.5 Spelling-bee arena, זירת האיות (fluency)

**Fiction:** an arena with 4 gates. Creatures run out in waves, each carrying a word. Spelling it in time knocks the creature back through its gate. Each 3 in a row lights a combo torch (×2, ×3). This is the replay game: **beat your best score**.

- Endless waves until 3 lanterns are out, capped at 3 minutes. Each wave has 4 words and is a little faster than the last.
- Exercise mix by wave: waves 1–2 scramble, 3–4 hear-tiles, 5 and up hear-type, using only words at level ≥ 3 (and at level 5 for hear-type).
- The fuse is the ADR-0047 adaptive timer (per type key, same samples). The arena starts every key at the child's own limit and takes 5% off per wave, never below the comfort floor. The adaptation stays honest, and the arena feels fast without being a wall.
- When the parent switch `settings.timers` is off, the arena runs without a fuse and the score counts correct answers only. Lanterns are lost on mistakes only.
- Score: 10 per word × combo. The personal best is shown at the gate ("השיא שלכם: 340"). A new best gets fireworks and +1 rare block. Only the child's own records are kept, and there is no comparison to anyone else.

### 3.6 Story scroll, מגילת הסיפור (the citadel boss: short text)

**Fiction:** an ancient scroll guarded by a dragon of ink (working name **דרקון הדיו**). Each sentence written correctly unrolls a third of the scroll and reveals a picture made of blocks (generated in code). A full scroll is a story the child "wrote".

- A dictation of 3 connected sentences (about 15 to 25 words), sentence by sentence. Each sentence can be replayed twice. Checking is by word: each wrong word is marked, and the child gets **one fix pass** per sentence, as a proofreading step. Only words still wrong after the fix pass count as misses.
- Win: at most 2 wrong words in the whole scroll after the fixes. The fuse is on (it is a boss), with the dictation limit × 1.5 per sentence.
- Hearts **are** at stake here, as at every boss, because this is the one "real boss" of the citadel. It needs hearts ≥ 3 and no mobs waiting.
- Tiers: 12 scrolls in 3 sets (stone / iron / diamond), each set longer and with more trap words. Winning the first scroll gives the citadel skin (working name **אביר המצודה**). Each new scroll is a new picture on the citadel wall.

## 4. Rewards and pacing

### 4.1 Chest per run (`CITADEL_REWARD`)

| Result | Chest |
|---|---|
| Any finished run (also 0 stars) | common ×2 per correct word + 1 apple |
| 2 stars | + 1 rare from the unlocked biomes (iron / gold / diamond by biomes, as `EVENT_REWARD`) |
| 3 stars | + 1 more rare |
| First run of the day at a station | + 1 extra rare ("daily first clear") |
| First 3 stars ever, at each tier of each station | **+1 emerald** (one-off: 5 stations × 3 tiers = 15 emeralds in total, spread over weeks) |
| Arena: a new personal best | + 1 rare block |
| Scroll win (first time per scroll) | 2 emeralds + golden apple, the scroll's picture on the wall, and the skin on the first win |

Reason: about one emerald a day comes from events (ADR-0042). Daily citadel emeralds would double the skin pace and flood trades (ADR-0035). One-off emeralds make each tier a clear goal ("one more star for the emerald") without an endless supply.

### 4.2 Achievements (new ids, lead contract change)

`citadel-open` (station 1 opened), `root-shelf` (10 forged families), `detective-diamond` (a diamond-tier note with 3 stars), `arena-500` (score 500 in the arena), `duel-flawless` (5-0), `scroll-master` (all 12 scrolls), `gold-seal-25` (25 items with a gold seal).

### 4.3 The citadel grows

Every star adds one block layer to the citadel tower on the island: about 45 stars for the full stone, iron and diamond tower over 5 stations. Each full tier gives the tower a crown (a stone, iron or diamond top). It is a building goal seen in 3D, in the world the child already loves, and it costs nothing in the economy.

### 4.4 Pacing targets (for the pacing sim)

| Child | First station | All 5 stations | First scroll win |
|---|---|---|---|
| Strong (95% correct, fast) | session 1 (about round 11) | about session 4 (fast lanes) | about week 1–2 |
| Average (80%) | session 2–3 | about week 3 | about week 4 |
| Struggling (65%) | session 4–5 | follows the bosses | follows fire |

Session shape with keys: 3 mining rounds → 3 keys → 2–3 station runs. About 50% of a session is mining at most. When the session is over, a waiting key is a reason to come back.

## 5. Fit with the existing loop

- **Night:** citadel misses go to `pendingMisses`, so a hard proofreading run feeds tonight's mobs. Mobs wait in front of the citadel gate (the citadel is closed at night), so the night stays first.
- **Bosses:** a biome boss stays the gate for new biomes. The citadel never unlocks a biome. Its own boss (the scroll) gives a skin and pictures only.
- **Events:** the citadel doesn't replace the daily event. The daily event stays a gift. The citadel is a chosen challenge. The goal chip order becomes: rest → night → boss ready → event → **new station / emerald star in reach** → ore spot → recipe → …
- **Mastery:** bank words get a strong extra signal (production in context). The ladder and the scheduler don't change, and nothing in the citadel moves a level faster than the ladder (no fast track).
- **Quests:** a parent-list quest can ask for a citadel game on the list's words: the bridge for sentences, the arena for words. That is phase 2, optional.
- **Math island:** the keys and the citadel are word-island only. The math island gets its own harder games in the math track.

## 6. Content requests (Hebrew expert)

1. `src/content/roots.ts`: about 30 roots × 4–6 family words, each with a meaning clue and nikud `speak`. Mark which members are bank items. List 1 intruder word per root for the diamond tier.
2. `src/content/homophones.ts`: about 25 pairs × 2 context sentences (one per meaning), without nikud on screen. Nikud goes in `speak` for TTS, because TTS can't tell עור from אור by text alone. Check that it reads both the same.
3. `src/content/prefix-split.ts`: for each bank sentence with the `prefix` tag, which words carry a prefix and where it splits (ל|בית, ה|נחש, וּ|ב|ה…, for multiple prefixes).
4. `src/content/scrolls.ts`: 12 three-sentence stories, grade 3 to 5, block-world themes, with nikud for TTS, plus their focus trap words.
5. Final Hebrew names for the citadel, the 6 stations, the lanterns, the key, the seal, the tiers, the dragon and the skin. All UI strings are plural imperative or infinitive, as ADR-0042 says.

## 7. Implementation outline (owners)

- **game-designer (me):** `src/core/citadel.ts` (unlocks, keys, tiers, stars, chest, `recordCitadelWord`), and pure builders in `src/core/citadel/{bridge,duel,detective,forge,arena,scroll}.ts`, each built deterministically from a seed (as the event puzzles are). Tests in `tests/unit/core/citadel/**` and a citadel pacing sim. Constants go into `game-rules-tuning.md` with reasons.
- **lead (contracts):** `CitadelStation` and `CitadelTier` types, `SaveState.citadel = { keys, opened[], stars: Record<station, [stone, iron, diamond]>, best: { arena }, seals: Record<itemId, station[]>, scrollsWon[], dailyFree: Record<station, dayKey> }` with a migration (an additive default, as ADR-0042 did), a `'citadel'` screen id with `{ station, tier }`, a world marker, the new achievement ids, and new `SfxName`s (`hammer`, `bridge-block`, `lava-plop`, `case-closed`, `combo`).
- **screens-dev:** the 6 station screens. They reuse the in-game keyboard, tiles and the fuse. The phone keyboard is never used, with no focusable inputs, as on the event screens.
- **block artist / 3D world:** the citadel tower that grows per star, the station markers, the anvil, the bridge, the arena gates and the scroll pictures (built from blocks in code).
- **sound designer:** the five new SFX and an arena loop that gets faster with the combo.
- **Hebrew expert:** §6.
- **tester:** e2e per station (unlock, a clean run, a run that runs out of lanterns, a key spent), and screenshots of each station at 360 and 412 for the fun review.

## 8. Open questions for the user

1. Is the citadel the right home (a tier that opens after the first boss), or would you rather have a 7th biome after fire? Default: the citadel now, the 7th biome later.
2. Should the arena have a fuse by default? Default: yes. It follows the parent timer switch.
3. The keys: 1 per mining round, at most 3. Too strict? Default: as written. It keeps new words flowing in.
