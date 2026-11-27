# scoundrel.exe Changelog

Newest first. Times are Hawaii time (HST).

---

## v0.11.9
**Fri Nov 27, 2026 · 1:19 AM HST**

- **HISTORY** under the rooms bar now shows. It has been cut off the bottom of the screen since it was added. Removed: one blank line above ROOMS, to make room for it.

## v0.11.8
**Sun Nov 8, 2026 · 10:02 PM HST**

- New names: random names come from new word lists, the same ones every 88x31 game will use ("Neon Modem", "Sleepy Webring"). Names you already have stay until you reroll.
- Names can't be typed any more: you can only reroll for a new random one. Removed: the old words (Heron, Lantern and the rest of the old lists), and typing your own name.

## v0.11.7
**Sat Oct 31, 2026 · 10:35 PM HST**

- A calmer tab icon: just "88 x 31" in this game's accent colour, wider, inside a bold ASCII `+--+` border, on this page's own background colour (transparent on this black page). Removed: the busy pastel background with the big X, and the numbers' dark outline, white tops and shadow bar.

## v0.11.6
**Sat Oct 31, 2026 · 1:35 PM HST**

- Behind the scenes only: nothing in the game changes. The repo's working notes (`CLAUDE.md`) now hold only notes for this game. Removed: the shared working-rules block that was copied into that file.

## v0.11.5
**Sat Oct 31, 2026 · 11:30 AM HST**

- A tab icon: a pastel pixel-art favicon (88 over 31 on a big X, in this game's colours), so the browser tab and home-screen bookmark show the game instead of a blank default. Removed: nothing (the page had no icon before).

## v0.11.4
**Sat Oct 31, 2026 · 5:35 AM HST**

- The footer is drawn into its own spot under the screen and stays hidden until the game has drawn, so it no longer shows up alone in the middle of the screen. Removed: the footer's old wait-for-page-load.
- The ≡ in the footer is only a mark now; it no longer opens the save codes and passkeys window. The accounts still work behind the scenes. Removed: the popup.

## v0.11.3
**Thu Oct 29, 2026 · 10:00 PM HST**

- The screen no longer scrolls inside itself, so no scrollbar shows beside it. Removed: the screen box's own scrolling (`overflow-x: auto` on `.frame`).
- The shared footer (from dungeon-items) waits until the page has loaded before it shows, so it no longer appears alone in the middle of the screen first, and its text can be selected. Removed: nothing in this game (the change is in dungeon-items `footer.js`).
- The comment above the footer in `index.html` shows the footer's current text ("🄯 ~*~88x31~*~ · § ≡ version"). Removed: the old text in that comment ("© ~*~88x31~*~ cLuB, year · ≡ version").

---

## v0.11.2
**Thu Oct 29, 2026 · 2:35 PM HST**

- The 88x31 BBS can sign its users in as guests: `POST /api/bbs-enter` with no account makes a guest player (like a web visitor's) and answers its login token. The BBS keeps one per BBS user. Removed: nothing (signing in with an account still works).

---

## v0.11.1
**Thu Oct 29, 2026 · 1:50 PM HST**

- The shared footer reads `© ~*~88x31~*~ cLuB, 2026 · ≡ v0.11.1`, the same in every game (dungeon-items sets it). Removed: `scoundrel.exe` as the footer's name, and the unused `data-name` on its script line.

---

## v0.11.0 — "Same Footer"
**Thu Oct 29, 2026 · 1:45 PM HST**

- The footer is the one every game shares (dungeon-items `/footer.js`): `© scoundrel.exe, 2026 · ≡ v0.11.0`, with the ≡ in the BBS blue. ≡ still pops up the save codes / passkeys window. Removed: this game's own ≡, its pop-up code and the version label under the screen.
- The version is written in one place: the footer's script line in `index.html` (`data-version`); `app.js` reads it from there. Removed: the second copy of the version in `app.js`.

---

## v0.10.0 — "Behind the Scenes"
**Thu Oct 29, 2026 · 1:30 PM HST**

- Your name and account stay behind the scenes. The header is `SCOUNDREL.EXE // <screen>` and the title screen has no PLAYING AS. Removed: your name (or GUEST) in every header, PLAYING AS, and "(no name yet)" next to your rank.
- Save codes, passkeys and logging in or out pop up in a small window above a `≡` before the version under the screen, over whatever screen is up (`≡` again, a click elsewhere or Esc closes it). It is the same shared window as before. Removed: the PLAYER screen (and its LOADED ON line), [U]SER and [L]OG IN on the title bar, and the hidden A / P keys on the end screen.
- You still have a rolled name: the board and the ledger show it, your own row in white as before. The admin on/off switch is gone from the page for now (the server still has `/api/admin`). Removed: the name screen, [N]AME and [R]EROLL on PLAYER, the NAME row there, and the name box code (`nameScreen`, `whoRows`, `saveName`, `whoOk`, `rerollName`). The server's `/api/name` is unchanged.

---

## v0.9.6 — "Side Door"
**Thu Oct 29, 2026 · 10:35 AM HST**

- The 88x31 BBS can sign its users in: `POST /api/bbs-enter {accountId}` with the shared accounts key (`x-accounts-key`, the `ACCOUNTS_KEY` secret, the same value as dungeon-items) answers with that account's player here and a login token, making and linking the player the first time. Without the key it answers 404. So a BBS user and their scoundrel.exe player are one 88x31 account. Removed: nothing; save codes and passkeys work as before.
- Needs the `ACCOUNTS_KEY` secret set on this Worker.

---

## v0.9.0 — "Carry"
**Mon Oct 26, 2026 · 12:22 AM HST**

- The title screen shows CARRYING: your account's pinned copy from any game (a 4Dungeon find, an 88x31 button, a Dawn Baton relic), or your newest copy when nothing is pinned, in gold if the Moon blessed it. Shown until today's run is over. Removed: nothing on the title screen said what you hold elsewhere.
- Clearing the deck marks the carried copy "cleared_deck" in the shared registry (one mark per run). Removed: runs leaving no trace on the copies players hold.
- PLAYER has [C]ARRY: every copy your account holds in any game, newest first; press its number to pin it, and every game carries it from your next run. Removed: no way to choose which copy you carry.
- Needs dungeon-items with the pinned copy (its migration 007) live first.

---

## v0.8.15 — "Light Check"
**Wed Oct 21, 2026 · 7:50 PM HST**

- Sending a finished run to the shared registry reads only that run's ledger entry and the one before it. Removed: reading and re-checking the whole ledger after every finished run, which got slower with every run (the ledger itself is unchanged).

## v0.8.14 — "Run Page"
**Wed Oct 21, 2026 · 3:50 AM HST**

- **Every finished run has its own page,** once its day is over: `scoundrel.88x31.app/?run=` and the fingerprint of its ledger entry. It shows the result, score, rank that day, HP left, room, moves, demons left, when it started and finished, the route, the deck's seed, the deck's ledger entry, and the run's entry with its record, previous fingerprint and fingerprint. Before the day ends it says the page opens at 00:00 UTC, so nobody's route is shown early.
- Removed: nothing. The ledger and leaderboard are as they were.

## v0.8.13 — "Pocket Guide"
**Tue Oct 20, 2026 · 8:11 AM HST**

- **The screen fills a phone.** On screens under 700px wide the text is about 60% bigger (11.8px on a 390px phone, up from 7.3px), and the screen uses the full width instead of the middle 60%. Desktop is unchanged.
- **New players are pointed at free play.** If you haven't played before, the title screen says "New here? Try [F]REE PLAY first. It never counts." so your one ranked run isn't spent learning the rules.
- Removed: the wide side margins on phones (16px each side, now 4px), and the blank third line on a first-timer's title screen.

## v0.8.12 — "Reroll"
**Tue Oct 20, 2026 · 3:29 AM HST**

- **Don't like your random name? Reroll it.** Press [R]EROLL next to your name on the PLAYER screen for a new one. You can still type your own with [N]AME.
- **Admins can switch admin mode off and on** from the PLAYER screen. Off, you play like everyone else and your runs count; switching off throws away your admin runs, which never counted. You can switch it back on before you play that day.
- **[C]ONTINUE** on the title screen when you have a run going (it was [P] CONTINUE). P still works.
- Removed: the [P] label on CONTINUE.

## v0.8.11 — "Name Tag"
**Tue Oct 20, 2026 · 3:24 AM HST**

- **Every player now has a name.** New players start with a random two-word one, like the other 88x31 games (Quiet Heron, Lucky Otter), and players without a name get one the next time they visit. Change it any time from your player screen. No more GUEST at the top after logging in.
- **Removed: the "put your name on the board?" question** after a guest's first run, and the line saying runs without a name don't show. Everyone is on the board now.

## v0.8.10 — "On the Record"
**Tue Oct 20, 2026 · 2:55 AM HST**

- **Every finished run is now written into the shared item registry** used by all the 88x31.app games: the ledger's length and newest fingerprint, so the registry's hourly Bitcoin timestamp covers this game's ledger too. Each line tells how the run ended: the day, cleared or deleted, HP or the room, demons left, score and moves. If you picked a leaderboard name it shows there too (not sealed into the record); without one you're "A Scoundrel". Your cards and moves stay here. You can see these lines on the registry's ledger page.

## v0.8.9 — "One Key"
**Sat Oct 17, 2026 · 2:45 AM HST**

- **Save codes and passkeys now come from one shared accounts system** with the other 88x31 games, so a passkey made on any `88x31.app` address will work on all of them. Your save code keeps working: it moves to your account the first time you're seen.
- **Passkeys you made here before can't carry over** (a passkey belongs to the exact address it was made on), so make a new one. Your save code covers you until then.

## v0.8.8 — "Steady Screen"
**Thu Oct 15, 2026 · 10:25 AM HST**

- **No more full-screen redraws.** The whole screen used to be torn down and rebuilt every second and on every hover, which made the pointer flicker to an arrow, dropped hovers and cut animations short. Now only the lines that actually changed are updated (the countdown, the little v).
- A card **squeezes the instant you pick it**, instead of after the server answers.
- The line under each card is part of the card: pointer and click work there too.
- (Fixes the page not picking up new versions: the script's cache tag was stuck at 0.8.6.)

## v0.8.7 — "Click Through"
**Thu Oct 15, 2026 · 10:20 AM HST**

- **Fixed cards ignoring clicks.** A card used to shrink while you held the click, so pressing near its edge could slide it out from under the cursor and the click got lost. Cards no longer move on press; they squeeze once the pick is made.
- A click made while a move is still going is **held and played** instead of dropped (only if the room is still the same one).

## v0.8.6 — "Countdown"
**Wed Oct 14, 2026 · 6:47 AM HST**

- The top right shows **NEXT DECK DEALT IN** and a countdown again.

## v0.8.5 — "Battle Log"
**Wed Oct 14, 2026 · 6:44 AM HST**

- **HISTORY** under the rooms bar: one mark per room as you go, like the share card. ↷ skipped, ⚔ blade, ‼ bare hands, ♥ healed.
- **LAST** at the bottom right shows your last two moves in words, newest first: `#14 ⚔ slew 7♠`.
- **SLAIN** sits right under CAN HIT.
- New top line: `SCOUNDREL.EXE // NAME // DECK #1` on the left, the date and time on the right.
- Admins can see every move on the ledger.

## v0.8.4 — "Free Play"
**Wed Oct 14, 2026 · 6:35 AM HST**

- **[F]REE PLAY:** a random deck, just for you. It never counts anywhere: not on the board, not on the ledger.
- New here? You get **one free run to learn the rules** before your first daily run.
- After that, free play opens once you've played **today's deck**. Play as many as you like while you wait for tomorrow.
- Your **best free score** is kept on this device.

## v0.8.3 — "Sign Here"
**Wed Oct 14, 2026 · 6:20 AM HST**

- Finished a run as a guest? The game asks **PUT YOUR NAME ON THE BOARD?** Type a name and press ENTER, and your run shows up on the leaderboard. **[ESC] NO THANKS** skips it.
- Taking a card: it **pushes in** while you hold the click and pops back out when you let go.
- The cards sit in the middle of the table.
- What's left in the deck says **IN DECK**, so it's not mixed up with your HP.
- **35 new flavor lines.** Darker, with more static.

## v0.8.2 — "Click Means Click"
**Wed Oct 14, 2026 · 6:12 AM HST**

- **Clicks always count now.** Sometimes a click on a card or a button didn't do anything. Fixed everywhere.
- A card **squeezes** when you take it.
- **NEXT ROOM...** shows for a moment between rooms.
- The bar under the table is **ROOMS** now: room 05 of ~14.
- Your blade says what it **hits up to**. What it has killed is **SLAIN**, at the bottom of the right side.
- What's **LEFT** in the deck is on the right side too. Your HP bar moved down a line.
- The ledger has a **[B]OARD** button to go back to the board.

## v0.8.1 — "Name Tag"
**Wed Oct 14, 2026 · 5:59 AM HST**

- Your name is at the top of every screen (or GUEST).
- **[TAB] BOARD** in the middle of a run. The ledger is inside the board, and ESC takes you back to your run.
- In a run, **[ESC]** takes you to the front page.
- The version in the corner says the right number again.

## v0.8.0 — "Fewer Doors"
**Wed Oct 14, 2026 · 5:55 AM HST**

- The front page is just **[P]LAY**, **[B]OARD**, **[U]SER** and **[?]**. Not logged in, it's **[P]LAY**, **[L]OG IN**, **[B]OARD** and **[?]**.
- **[L]OG IN** opens your passkey right away. No passkey, or cancel it, and you get the save code box.
- No more WHO'S PLAYING? box on the front page.
- **[ESC] TITLE** in the middle of a run takes you back to the front page. Your run waits for you: **[P] CONTINUE**.
- The ledger is inside the board. **[H]ELP** is just **[?]**. **PLAYER** is **USER**.

## v0.7.3 — "Brackets Back"
**Wed Oct 14, 2026 · 5:42 AM HST**

- The front page menu shows [B]OARD, [L]EDGER, [H]ELP and [P]LAYER again.

## v0.7.2 — "Who's Playing?"
**Wed Oct 14, 2026 · 5:38 AM HST**

- The front page asks **WHO'S PLAYING?** with the name box already open. Just type your name and press ENTER to play, or ESC to play as a guest.

## v0.7.1 — "New Address"
**Wed Oct 14, 2026 · 5:27 AM HST**

- **scoundrel.exe has a home: scoundrel.88x31.app!** The old address sends you there.
- **Download your save code** as a .txt file, so it's easy to keep safe.
- Passkeys are **PASS[K]EY** now. If you add one without a save code, the game reminds you to make one too.
- After a run, the menu is just **[S]HARE**, **[B]OARD** and **[ESC] TITLE**. [S]HARE copies your share card.

## v0.7.0 — "Who Goes There?"
**Wed Oct 14, 2026 · 5:10 AM HST**

- **Who's playing?** The first time you press ENTER, the game asks your name right on the title screen. Or press ESC to play as a guest.
- The title says who you're playing as, and ENTER says **PLAY**, **CONTINUE** or **YOUR RUN**.
- **ACCOUNT** is now **PLAYER**, with **[L]OG IN** and **[L]OG OUT**. Log out only works once you have a save code or passkey, so you can always get back in.
- Passkeys are **[K]EY** on the player screen. Deleting a code or passkey is **[D]ELETE**.
- Admin players see **ADMIN · DOESN'T COUNT** at the top of every screen.
- Blades say what they **CAN HIT**: anything, 2 to J, or nothing once they're dull.

## v0.6.1 — "Stay Put"
**Wed Oct 14, 2026 · 4:51 AM HST**

- Cards stay in their spot! When you take a card, the others don't slide over. They keep their place and their number, and new cards fill the empty spots.

## v0.6.0 — "Off the Record"
**Wed Oct 14, 2026 · 4:44 AM HST**

- Admin mode is simpler: admins can restart today's deck any time to try things out, and admin runs don't count. They're never on the Ledger or the leaderboard.
- Tester mode is gone.
- The Ledger was reset, fresh for real players.

## v0.5.0 — "Take It With You"
**Wed Oct 14, 2026 · 4:33 AM HST**

- **Save codes and passkeys!** The new **[A]CCOUNT** screen lets you make a save code or add a passkey. Then you can load your player on another browser or device, with your runs, name and all.
- Your player can be on more than one device at once.
- Lost a device? Forget its code or passkey from the account screen.
- Admins can switch tester mode on and off right in the game. Every switch is written on the Ledger.

## v0.4.0 — "Again!"
**Wed Oct 14, 2026 · 4:25 AM HST**

- **Testers** can restart today's deck as many times as they like (press R twice). Tester runs aren't ranked and stay off the leaderboard.
- Every restart is written on the Ledger, so nothing disappears quietly.

## v0.3.0 — "Paper Trail"
**Wed Oct 14, 2026 · 4:20 AM HST**

- **The real screen is here!** An 80-column text screen in black and white. The only color is the suit in the middle of a card: red hearts, blue diamonds.
- Click a card (a little **v** shows which one) or press 1–4. Under each card you can see what taking it would do.
- **[B]ARE HANDS** lets you fight a demon without dulling your blade.
- Potions are called **HEALTH** now.
- The side panel shows your HP, your blade and its kills, and whether you can still heal or skip this room.
- See how far through the dungeon you are, and what's left in the deck.
- New route marks: ⚔ blade, ‼ bare hands, ↷ skip, ♥ health. No emoji.
- **The Ledger!** Every deal, move and finished run is sealed in one chain that can't be changed. Other players' moves stay hidden until the day is over, then everything shows.
- Leaderboard screen with past days, how to play, and a name box right in the game.

## v0.2.0 — "Same Deal"
**Wed Oct 14, 2026 · 3:46 AM HST**

- **The daily deck is live!** Everyone plays the same deck each day, and a new one deals at midnight UTC.
- **One try a day.** Your ranked run is your run, so make it count.
- **No signup.** Just play. Pick a name if you want to show up on the leaderboard.
- **Leaderboard** for each day, and a **share card** to brag (or cry) with.
- Once a day is over, its deck's seed goes public so anyone can check the scores.
- The page is a plain test screen for now. The real look is coming!

## v0.1.0 — "Shuffle Up"
**Wed Oct 14, 2026 · 3:37 AM HST**

- The rules engine is here! The full 44-card Scoundrel dungeon: rooms of 4, weapons, potions, skipping, scoring.
- Same seed, same deck: the start of one shared deck for everyone each day.
- Play it in a terminal with `node play.mjs` while the real screen is on its way.
