# LevelFlight

Arcade jet combat in the browser. Two teams of five fight over a chain of mountain islands, launching from aircraft carriers and air bases, with guns, heat seekers, radar missiles and flares. Bots fill every empty seat.

The **[campaign](#the-campaign)** links them into ten missions with a story. There are also five modes to play on their own, picked in the menu:

- **Dogfight.** Six minutes, first team to 25 kills.
- **Bomber escort.** Blue brings a B-21 to Red's air base while Red hunts it, then the teams swap. A bomber that is shot down scores how far it got, from 0 to 99. One that drops its bombs scores 100 plus the health it has left, in percent. The higher score wins.
- **Carrier battle.** Sink the enemy aircraft carrier before they sink yours. The score is how much of the enemy carrier is gone, in percent, and 100 is sunk. After eight minutes the higher score wins. Target a ship like a jet: anti-ship missiles hurt it most, then guided bombs, then ground-attack missiles. Destroyers guard the carriers and can be sunk too. Two missile sites, Alpha and Bravo, belong to nobody at first: land a helicopter or the V-22 next to the launcher, hold out for twelve seconds, and the site fires a ballistic missile at the enemy carrier every 42 seconds until somebody takes it back. Stay more than 1.2 km from enemy ships unless you attack: their guns reach that far, and destroyers also fire missiles.
- **Submarines.** In a carrier battle each team also has a submarine, hidden under water near the enemy carrier. Every minute or so it comes up, sends two torpedoes at the carrier and dives again. Jets can hit it only while it is up. Under water it takes a helicopter to find it and sink it, see [Helicopters](#helicopters). Another one comes 90 seconds after one is sunk.
- **Ground attack.** Destroy the enemy's three bases while your team guards its own. All the targets of a team are worth 100 points together, and the match ends after eight minutes or when one side has nothing left. Missile launchers and flak guns defend the bases. Take out the radar station first, and the launchers of that team see only about half as far. Bombs work best on the command bunker and the depots, air-to-ground missiles and rockets on launchers, guns and trucks. Fuel tanks and ammunition depots blow up and hurt what stands next to them. Kills give no points.
- **Canyon race.** Ten jets, everyone for themselves, two or three laps low through canyons and over water, without weapons. More under [Racing](#racing).

Each jet carries what you hang on it. **Loadout** in the menu, or in the pause sheet for the next flight, sets the weapon on every station, with four ready-made sets. The choice is kept for each jet and mode. Heavy loads cost climb, speed and turning, and anything hung outside a stealth jet makes it easier to see.

| Weapon | Good for |
| --- | --- |
| Heat seeker | Jets up close |
| Radar missile | Jets far away |
| Anti-ship missile | Ships. It skims the waves from beyond the range of their guns |
| Ground-attack missile | Vehicles, buildings and ships |
| Guided bomb | The biggest blast. A ring on the ground shows where it will land. Fly on until the ring turns yellow over a target, then drop. With a lock it can be dropped earlier and steers itself |
| Rockets | Four at a time, straight ahead, with no lock |
| Torpedo | Two on every helicopter, in carrier battle only. Drop it near a submarine, with or without a lock. It falls on a small parachute and finds its own way under water |

And four maps, which work with every mode but the race:

- **Mountain Isles.** High peaks, a canyon and snow.
- **Limestone Reef.** Rock towers in shallow lagoons, and open sea around the carriers.
- **Harbour City.** Two skylines across a strait, with three bridges to fly under. Towers and bridges stop jets, missiles and radar, so use them as cover. Bots stay above the roofs. At night the windows and streets are lit.
- **Frozen Fjords.** Snowy peaks up to 1,600 m with deep, narrow fjords between them, some of them frozen over. In a storm it snows.

And five skies, which work everywhere:

- **Day**, **Sunset** and **Night.** Scattered clouds at 1 to 2 km. At night the runways and carrier decks are lit.
- **Storm.** Rain, lightning, gusts, rough sea and many low clouds under a closed layer. Climb above 2,600 m and you are in the sun.
- **Changing.** Starts fair. After a minute or so a storm builds, rages for about two minutes and passes, and later another one comes. The game warns you when one is on its way. Everybody in a match gets the same weather at the same time.

In a storm the carriers heave, pitch and roll, and gusts push you about on the way in to land. See [Taking off and landing](#taking-off-and-landing).

Heat seekers cannot see through clouds. Fly into one, or put it between you and the enemy, and they cannot lock you, and one already chasing you loses you after half a second. Radar missiles see through clouds. The rule is the same for players and bots.

### Fuel and the tanker

Jets burn fuel in the two long modes, carrier battle and ground attack. Bots never run dry there. A full tank lasts about nine minutes at the base speed and about two with the afterburner. An empty jet still flies home, but without the afterburner and with little thrust.

In dogfights, bomber escort, short missions and lessons only the afterburner is limited. It burns for 16 seconds and fills up again in 24 seconds without it, for bots too. In a race the afterburner is stronger but burns for 11 seconds only, and flying close to things fills it, see [Racing](#racing). The bar on the right shows the tank or the afterburner, whichever counts. The numbers are in `shared/src/fuel.ts`.

Stop on your carrier or runway to fill up, or meet your team's **tanker**, a KC-46 that flies a long oval over your side of the map, above the clouds in a storm:

- A marker shows the way, and turns yellow when your fuel is low.
- Fly up behind it through the green frames. Close to it your jet matches the tanker's speed by itself.
- Creep closer with small corrections until the ball sits in the green square. W moves up and S drops back. The boom comes to you and fills an empty tank in 14 seconds.
- Stay with it until the tank is full. If you drift out, you keep what you got. Shift breaks off.

The enemy has a tanker too. One that is shot down is replaced after a while.

### The radar plane

In dogfights, carrier battle and ground attack each team has a **radar plane**, an E-3 Sentry with a big turning dome. It flies a long oval high over its own side and shows its whole team every enemy it finds. Enemies you know only from it are drawn hollow, and your missiles still need your own lock.

- It covers most of the map, but it finds a stealth jet only from a few kilometres away. Hills hide you from it too.
- Everybody can see where both radar planes are. It has a few flares and no weapons, so its team has to protect it.
- When yours is hit, the radio calls for help and a yellow arrow points to it. It also warns you of an enemy behind you.
- Shooting one down is worth 2 points in a dogfight and 200 points in the hangar. Its team then has only its own radars for 75 seconds, until a new one comes.

Bots go for the enemy's with one jet and guard their own with another.

### The campaign

**Campaign** in the menu holds ten missions for one player. You fly from the carrier Resolute against the Vanguard and her four aces. Each mission has a briefing, objectives that come one after the other, and people who talk to you on the radio. Their words are also on the screen. The next mission opens once you have finished the one before.

| | Mission | What you do | Ace |
|---|---|---|---|
| 1 | First launch | Take off, fly rings, shoot at practice drones, come home | |
| 2 | Evening patrol | A dogfight at sunset with your wingmen Mako and Juno | |
| 3 | Smoke on the water | Find out who shot down a patrol over the reef | Reaper |
| 4 | Blackout | Switch off the radar behind Harbour City | |
| 5 | Under the radar | Fly through Red Canyon. Show yourself above the rim and launchers fire | Cobra |
| 6 | Shield | Stop three waves before they sink the Resolute | |
| 7 | Dark night | Bring a B-21 to its target | Comet |
| 8 | The long haul | Refuel from the tanker, burn a fuel depot, get home | |
| 9 | Ghost hunt | Find a jet that radar cannot see in the fjords at night | Wraith |
| 10 | The Vanguard | Sink the enemy carrier in a storm | |

You have three jets for a mission, and five on Easy. A lost jet comes back near where it fell, and enemies who are shot down stay down. Finishing earns a star, and two bonus goals are worth one each. Every new star brings 200 points for the hangar, also when you win it on a later flight. Any jet and loadout will do, and the briefing suggests a jet. Hold Tab to see the orders and how your stars stand.

### The ladder

**Ladder** in the menu holds ranked matches against the computer. You start with a rating of 1,000 and climb through seven ranks, from Cadet to Legend. 40 computer pilots stand on the same ladder, with the four aces at the top.

- The ladder picks your next match: a dogfight, bomber escort, carrier battle or ground attack, each once in every four, on any map under any sky. It stays the same until you have flown it.
- Your enemies are the pilots next to you on the ladder, and they are as good as your rating says: like Easy at 800, Normal at 1,100, Hard at 1,500 and Elite from 1,900 on. Your own team always flies at Normal.
- A win raises the rating and a defeat lowers it, by about 16 points, and by more in your first five matches. What you did yourself moves it by up to 8 more, so a defeat after a good fight costs less.
- Once a match has run for 30 seconds, leaving it or closing the game counts as a defeat.
- Reaching a rank for the first time, from Flight lead up, brings 300 to 2,500 points for the hangar.

The rating is kept in your browser. The numbers are in `shared/src/ladder.ts`.

The ladder can also rank real players. That needs a small service, described in [`rankings`](rankings/README.md), and until its address is set in `client/.env` the game does not mention it. Nobody is listed without joining.

### Daily challenges

Three challenges wait every day, one easy, one harder and one hard, for 150, 250 and 400 points. They change at midnight where you are and are the same for everybody on that date. They count in every mode, online and in the campaign, but not in the flying lessons. **Fly** next to a challenge starts a match that suits it, and the pause screen shows how far you are.

Doing all three brings 200 points more, and 100 on top for each day in a row, up to 600. The challenges are in `shared/src/daily.ts`.

### Racing

| Course | Where | Laps |
| --- | --- | --- |
| **Red Canyon** | A desert plateau of its own: low across the sea, then up a deep river canyon and back | 2 of 26 km |
| **The Narrows** | The tight side canyon of the same desert | 3 of 17 km |
| **Island Divide** | Mountain Isles, along the coast and through its canyon | 2 of 21 km |
| **Lagoon Run** | Limestone Reef, between the rock towers | 3 of 14 km |

Follow the arrows on the water. They turn yellow, then red, when you are too fast for the next bend. Fly through the gates in order; the next one is yellow. Everybody starts at once, rolling, as soon as all pilots are ready.

The course has walls and a ceiling. Thin lines mark their edges, and a red grid appears when you come close. Outside it you have two and a half seconds to turn back before **missile batteries** beyond the walls start to shoot, and they go on until you are inside. They are the red squares on the map. You carry four flares, which fool about half of the missiles. Stray much too far, miss a gate or crash, and you start again at the last gate.

Three things win a race:

- **Boost.** The afterburner is stronger than in other modes but lasts 11 seconds. It fills up again when you skim the water or the ground, brush a canyon wall, or pass close to a rival. Without any of that it fills slowly. The bar on the right shows what is left, and above it what is filling it.
- **Slipstream.** Within 300 m behind a rival, in the air they have just flown through, a third of your drag is gone. Get close, swing out and pass.
- **Shortcuts.** Every course has two, marked by a turquoise gate and turquoise lines on the map. They are narrow clefts with tunnels and rock arches, some 200 to 1,100 m shorter than the way around. They count as part of the course, gates that they leave out included, but they have a low ceiling and solid rock all around. Bots take them too, good ones more often.

The difficulty sets how well the bots fly the course, from wide, slow lines on Easy to the limit of the jet on Elite. They get no extra speed or grip: on Island Divide, Elite bots win in about 1:43 with laps of 0:50, Hard ones in 1:47, Normal ones in 1:57 and Easy ones in 2:22.

Once the winner is home, the others have 35 seconds to finish. Your best lap on each course is kept in the browser. Only laps flown inside the limits all the way count.

**Time trial**, under Canyon race in the menu, is the same course without anybody else and without an end. You start with a run-up, and the clock starts at the line. Your best lap comes back as a see-through **ghost** that flies beside you, and the number at the top says how many seconds you are ahead of it (green) or behind it (red). R starts the lap again, Y on a gamepad, and touch has a Restart button. Tab lists your laps. A lap that leaves the limits, or that you crash on, does not count. Clean laps in a race against bots can become your ghost too, but online only the time is kept.

### Jets

| Jet | What it is good at |
| --- | --- |
| F-16 Falcon | Rolls quickest and carries plenty of flares |
| F-15 Eagle | Fastest, carries the most missiles, and its radar finds stealth jets sooner |
| Su-35 Flanker | Points its nose anywhere with its turning nozzles and locks heat seekers far off to the side |
| F-22 Raptor | Hides from radar and swings its nose round with its engines, but takes the least damage |
| Su-57 Felon | Hides from radar, and with its turning nozzles points its nose further off its path than any other jet |
| F-35B Lightning | Hides from radar, hovers and lands vertically |
| AV-8B Harrier | Hovers and lands vertically on four turning nozzles and carries heavy weapons well, but is the slowest jet |
| YF-23 Black Widow | Very hard to find on radar and the quickest of the stealth jets, but its nozzles do not turn |
| F/A-18F Super Hornet | Hangs weapons on more stations than any other jet and keeps its nose up when slow, but is one of the slowest |
| Eurofighter Typhoon | Strongest engines without the afterburner, so it gets lost speed back soonest, but nothing hides it from radar |
| Rafale B | Two seats. Hangs weapons on many stations and hardly feels them, but has small engines and nothing hides it from radar |
| Rafale C | The single-seat Rafale. A little lighter and quicker than the B, but carries fewer flares and takes fewer hits |
| JAS 39E Gripen | Small and light. Carries the most flares and keeps its speed well in a turn, but its single engine is modest and it takes fewer hits than the other Europeans |
| J-50 Shenyang | The only sixth generation jet. Sees every enemy its whole team sees and is the hardest to find on radar, but rolls slowly and takes little damage |

The F-22, Su-35, Su-57 and J-50 have **thrust vectoring**: engine nozzles that turn. Slow down to about the thick mark on the speed bar or below it, then pull hard. The nose swings through 90° in about a second and a half, half the time other jets need, and can stay far off the path. It costs a lot of speed, so do it when it wins the shot. When fast, all four fly like other jets.

Their nozzles differ. The F-22's are flat and only turn up and down, which swings the nose up and down and helps it roll when slow. The Su-57's are round and turn sideways too: hold the rudder at low speed and its nose slides up to 19° left or right of the path, where other jets manage 7°.

A stealth jet that radar cannot find is missing from your map, your markers and your missile locks until it comes close. Firing, lowering the wheels or hanging weapons outside gives it away. Cloud and darkness hide any jet from eyes and heat seekers, but never from radar. Each pilot sees what their own jet finds and what the team's [radar plane](#the-radar-plane) finds. The J-50 sees more: its datalink shows it every enemy that anyone on its team sees. Enemies it knows only from teammates are drawn hollow, and its radar missiles still need its own radar to reach them. A line on the screen says whether enemies see you.

### The B-21

You can fly the B-21 Raider yourself, on either team, in a dogfight, ground attack or a carrier battle. It starts on the runway, since it is too big for the carrier, and lands there too. Hold the weapon button to let its eight guided bombs go one after another. The two halves of its bay can also carry ground-attack, anti-ship or radar missiles.

It is slow, turns wide and has no gun and no afterburner. In return it takes about twice the damage a fighter does and is the hardest aircraft to find on radar, as long as its wheels are up and nothing has just been dropped. The computer never picks it for its own pilots.

### The V-22 Osprey

You can fly the V-22 on either team, in a dogfight, ground attack or a carrier battle. It starts with its rotors up, on its own spot aft on the carrier or on the runway, and rises straight up like a helicopter: hold E with the mouse, W with the keyboard only, RT on a gamepad, or slide up. Raise the wheels with G and press B to tilt the rotors forward. It then flies on its wings at up to 620 km/h, about twice as fast as the helicopters. Press B again to slow down and hover, below 420 km/h, and set it down anywhere you could land an F-35B. It needs no runway, catapult or hook, and has no afterburner.

It is slow and easy to find on radar, but takes nearly twice the damage a fighter does and carries plenty of flares. A gun under its belly turns by itself toward your target, almost all the way round, and you decide when it fires. Missiles and rockets hang beside the body. Bombs, anti-ship missiles or extra flares ride in the cabin, and what is dropped goes out over the ramp at the back. The computer flies one per team in a carrier battle, to bring soldiers to the missile sites.

### Missile sites and soldiers

Both sites of a carrier battle show as A and B at the top of the screen, on the map and in the world. The ring around the letter fills while somebody takes a site, and next to it you see the seconds until its next missile. Only aircraft that land without a runway can take one: helicopters, the V-22 and the jets that hover. Touch down within 75 metres of the launcher. While soldiers or aircraft of both teams are there, nobody gets further.

A captured site is guarded by four soldiers. They shoot at enemies on the ground and at aircraft that come close, so clear them with the gun, rockets or bombs before you land, or bring your own. The V-22 carries eight. They leave over the ramp as soon as you stand still at a site, fight for it, and stay to hold it when you fly on. Land at your base or on your carrier to pick up eight more. Taking a site is worth 150 points, also for the pilot whose soldiers did it, and each enemy soldier 10.

The computer does the same: of its two helicopters in a carrier battle the second takes missile sites before it hunts destroyers, and each team has a V-22 that flies soldiers in.

### Boarding the enemy carrier

Flying alone in a carrier battle, you can take the V-22 to the enemy carrier and fight on its deck on foot. Fly in low: below 70 metres the guns on their ships hardly hit anything. Land on their deck and press F to walk down the ramp with four soldiers. Three targets are marked: the bomb stores behind the tower, the combat computers in the tower, and the fuel pumps farther forward. Hold F at a target to set a charge and get clear within seven seconds. Each one costs the carrier 900 of its 5200 health. Guards defend them, and more come up from below. Walk back to the ramp to fly home, or stay until the last one is gone. If you fall, you start again in a new aircraft. In a storm the deck moves under your feet, with everything on it.

Walk with W, A, S and D, look with the mouse, click to fire, right click to aim, and use Shift to run, C to crouch, Space to jump and R to reload. Gamepads and phones have a layout of their own for it, listed under Controls in the menu. It is not there online yet.

### Helicopters

Attack helicopters fly in three modes beside the jets: the AH-64 Apache for Blue and the Ka-52 Alligator for Red. The computer flies these, and they take nobody's seat. You can also pick either one yourself, or the RAH-66 Comanche, on either team, in a dogfight, ground attack or a carrier battle.

They fly like the attack helicopters in Battlefield 4. W and S add and take away lift, the mouse tilts, and A and D turn. The helicopter stays tilted the way you leave it, so to go forward you gain height, push the nose down and hold W. Left click fires the chosen weapon, F or 1 to 4 change it, X drops flares, C changes the camera and the right mouse button looks around. Space fires the gun, which your gunner keeps on your target. With the keyboard alone or on a touch screen it brakes to a hover when you let go, unless you turn off "Level out when I let go". Land gently at your airfield or on your carrier to repair and rearm quickly.

The Comanche is the stealthy one: radar only finds it up close, until it fires or lowers its wheels. It is a little faster and quicker to turn than the other two, but everything it carries rides in two bays, so it has only four guided missiles for ground targets, two heat seekers and two salvos of rockets. The bay doors swing up when it fires. After four seconds without a target its gun turns round and folds into the fairing behind it, and it swings out again, in about a second, once a target is near or you press fire. Its wheels fold away: lower them with G before you land.

To hunt the enemy's submarine in a carrier battle, hover below 48 m over the sea, slower than 45 km/h. The sonar goes down on its cable by itself and listens every three seconds. Within about 1.3 km it finds the boat, and further out it draws a circle on the map where the boat must be. The circle grows until somebody listens again. Then pick the torpedo and drop it close by. A submarine that hears one coming runs, and can fool it with a decoy, so keep the second one ready.

The computer's helicopters stay low, follow valleys and hide behind hills, rise to look over the top, fire and duck away again. Their gun sits in a turret and aims on its own. In a dogfight each team has one that prowls the middle of the map. In ground attack two per team go for the enemy's bases, starting with whatever shoots at jets. In a carrier battle one guards the carrier, goes after the submarine once it has shown itself, and the other takes missile sites, then hunts destroyers. Shooting one down counts like any kill, and the next one comes after 25 seconds. Watch out below 1.2 km, where their guns reach, and for the two heat seekers each one carries.

### Bots

Pick how good the enemy is in the menu. Bots on your own team always fly at Normal, and online the person who opens the match decides.

- **Easy.** Enemies react slowly, miss often and never gang up on you.
- **Normal.** An even fight, with one ace against you.
- **Hard.** Sharp enemies and two aces.
- **Elite.** Hardly any mistakes and three aces. In carrier battle and ground attack there are two at most.

**Wingmen** fly beside you and go for whoever is after you. You have two in a dogfight, none in a race and one in the other modes, marked with a double arrow. A good [scorestreak](#scorestreaks) brings **CCAs** as well, and all of them take [orders](#orders-and-radio). **Aces** have their own jet and way of fighting: Reaper shoots from far away, Cobra wants a close gunfight, Comet dives from above, and Wraith sneaks up low from behind.

### Scorestreaks

Points you earn in one life bring support. A kill is worth 100, and assists, ships and ground targets count too, for the same points as in the hangar. Crashing or being shot down starts the count over, but support you have not called yet stays yours.

| Points in one life | What you get |
| --- | --- |
| 300 | Two **CCAs**, which come by themselves |
| 500 | Four **kamikaze drones**, when you call them |
| 800 | A **B-21 strike**, when you call it. Not in bomber escort |

After the last one the count starts again. The panel at the bottom left shows the next step and what is ready. Press K, or the Support button on a touch screen, to send it at your target. With no enemy ship, base or jet as your target, it picks one itself. Everyone can earn these, the enemy and bots included. What your support does earns hangar points but does not count for the streak. There are no scorestreaks in a race.

**CCAs** (collaborative combat aircraft) are small jets without a pilot that fly beside you and fight with you. American and European jets bring the YFQ-44A Fury, Russian jets the S-70 Okhotnik. You see what they see, so they can find a stealth jet for you. They stay until they are shot down, even if you are. Reaching 300 points again replaces the ones you lost and repairs the others. Shooting one down earns points in the hangar but does not count for the team.

**Kamikaze drones** fly low around the hills in carrier battle and ground attack and blow up on a ship or a base. In a dogfight and in bomber escort they chase enemy jets for 40 seconds. They are slower than a jet at full speed, so outrun them or shoot them down. Guns are enough.

The **B-21** of a strike is flown by the computer. It comes in high, drops eight heavy bombs on the enemy base or ship you picked, and leaves. In a dogfight it bombs the enemy air base for 3 points. It shows up for everyone, and shooting it down on the way saves the target.

### Orders and radio

Wingmen and CCAs follow the same orders:

- **Cover me.** They stay close and go for whoever is after you. This is how they start.
- **Attack my target.** Tap Z with a target picked, a ship or a building too. They come back when it is gone, or when you tap again.
- **Attack freely.** Hold Z. They look for enemies themselves, ships and ground targets included.
- **Regroup.** Press J. They leave everything, come back beside you and hold their fire, but still dodge. Press J again to have them cover you.

A wingman who is badly hit goes home for repairs first, and says so.

You hear them on the **radio**, and read their words above the weapons. Wingmen answer orders, tell you which side a missile comes from, and report kills and losses. If none is in the air, a CCA does it. The carrier clears you for launch, talks you down when you lower the gear, waves you off when the last stretch looks bad, and warns of drones, aces and attacks on itself. The tower does the same for runways. **Radio voices** in the settings sets how loud they are, and at zero only the words are left.

### Kill cam and replays

When someone shoots you down, the **kill cam** shows it from their side: who fired, the way of the missile, and the hit in slow motion. It may run on for a moment while your next jet waits on deck. Skip it with the missile button, or turn it off in the settings.

**Replays** in the menu and the pause screen show your best moments: kills, sinkings, ground targets, carrier landings and races finished in the first three. Kills in quick succession become one clip. After a match, P opens them too.

- **Follow** goes along with your jet, the target or the missile. Drag to look from any side, and scroll or pinch to zoom.
- **Fly-by** waits beside the flight path.
- **Free** flies anywhere with W, A, S, D, E and Q.

Slow it down to a tenth, or drag the slider to any moment. The red dots mark the hits. A match keeps its eight best moments, and the browser the sixteen best of all matches. They stay on your device. The last time you were shot down can be watched until the match ends.

## Play it

https://thehypaaa.github.io/LevelFlight/ runs straight in the browser, against bots or with friends. It is published from `main` by `.github/workflows/pages.yml`.

## Play with friends

**Play with friends** in the menu starts a match and gives you a link. Whoever opens it lands in your match, on your team or spread over both, and bots fill the empty seats. Friends can join at any time, and a reload leads back into the match. The five-character match code works too.

If someone's connection breaks, a bot flies their jet until they are back, for up to a minute and a half.

There is no match server to rent. The browser of whoever starts the match runs it, and friends connect straight to that device over WebRTC. That has a few consequences:

- The match lasts as long as the host keeps the game open. After a reload the host can open it again under the same link, and friends come back by themselves, but the score starts over.
- On a computer the match keeps running while the host looks at another tab. A phone stops it while another app is in front, and it goes on when the host returns.
- Browsers need an introduction to find each other. The free public [PeerJS server](https://peerjs.com/server/cloud) gives it, without an account. The match itself does not pass through it. To use a PeerJS server of your own, build with `VITE_PEERS=host:port`.
- Some networks, mostly mobile data and company networks, do not allow direct connections, and there is no relay to go around them. Being on Wi-Fi or letting someone else start the match can help.
- Players in a match can see each other's internet address.

With ten players the host sends about 150 to 350 KB a second, depending on how many CCAs and drones are flying.

You can still use a match server instead: run `npm start` on any computer that can be reached from outside, set the repository variable `MATCH_SERVER` to its `wss://` address, and run the **Publish game** workflow. The game and the server must come from the same commit of `shared`. `MAX_MATCHES` limits how many matches run at once (8 unless set).

## Run it yourself

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. **Fly against bots** runs entirely in the browser. **Play with friends** uses the match server that `npm run dev` also starts.

To play with other people, run the built game from one computer or server:

```
npm run build
npm start
```

Everyone opens `http://<that computer's address>:2567`. Open it at that address yourself too, so that your invite links work for others. Set `PORT` to use another port.

`npm test` runs the automatic tests and `npm run typecheck` checks the types.

## Controls

**Learn to fly** in the menu teaches steering, throttle, missiles, the gun, flares, takeoffs and landings, with nobody shooting back.

Pick a control method in the menu or the pause screen. Touch is picked for you on phones and tablets. A gamepad works with any of them as soon as you use it, and moves through the menus too.

| Action | Mouse | Keyboard only | Gamepad | Touch |
|---|---|---|---|---|
| Steer | Mouse, the jet flies toward the circle | Left / Right to bank, Down / Up for the nose | Left stick | Drag on the left half |
| Faster, slower | Hold W / S | Hold W / S | Hold RT / LT | Slider, middle is the base speed |
| Afterburner | Hold Shift | Hold Shift | RT most of the way | Top of the slider |
| Air brake | S | S | LT most of the way | Bottom of the slider |
| Roll, rudder | A / D, Q / E | Arrows, A / D | Left stick, right stick | |
| Gun | Left click | Space | RB | Gun |
| Fire the weapon, once locked (rockets and bombs need no lock) | Space | E or Enter | A | Missile |
| Swap weapon | Wheel, X, 1 to 6 | Q, X, 1 to 6 | X | Swap |
| Flares | F | F | B | Flares |
| Next target | T or R | R or T | Y | Target |
| Landing gear | G | G | D-pad down | Gear |
| Tail hook, for the carrier | H | H | D-pad left | Hook |
| Hover on or off, F-35B, Harrier and V-22 only | B | B | D-pad left | Hover |
| Fire the catapult, or go back to it | L | L | D-pad up | Launch |
| Orders for your wingmen: tap to attack your target or cover you, hold to attack freely | Z | Z | D-pad up, in the air | Wingmen |
| Call your wingmen back, again to have them cover you | J | J | D-pad right | Regroup |
| Call in the drones or the B-21 of your scorestreak | K | K | LB + Y | Support |
| Look around, while held | Right click or Left Alt, and move the mouse | Left Alt and the arrows | Left stick click and right stick | Drag on an empty spot on the right |
| Start the lap again, in a time trial | R | R | Y | Restart |
| Camera, look back | V, C or middle click | V, C | Right stick click, LB | View, Behind |
| Thermal view on or off, in the cockpits with a helmet display. In the B-21: see through the plane, night vision, thermal, off | I | I | LB + right stick click | Thermal, or Visor in the B-21 |
| Scores, pause | Tab, Esc | Tab, Esc | View, Menu | Scores, Pause |
| Replays | P | P | Menu, then Replays | Pause, then Replays |

Every jet has a base speed and returns to it by itself. Hold the faster or slower control to leave it, and let go to come back. With the gear down on the way in, the base speed is the landing speed. On the ground the same controls set the throttle, which stays where you leave it with keys and the slider.

The orange circle is where you steer, and the green one is where the nose and the gun point. Arrows between them show the way while the jet is still turning. The ring around the green circle is how far to the side the chosen missile can lock.

The bar on the left is your speed. The big arrow is the speed now, the small one the base speed, and the thick mark the best turning speed, which rises with height. The arrow turns yellow there. The numbers below are speed, height, how fast the jet is turning and how fast it could turn at this speed. The thin instruments are drawn in `client/src/gauges.ts`. Jets turn about 60% tighter than their wings alone would allow, see `shared/src/agility.ts`. Speeds and the automatic throttle are in `shared/src/pace.ts`.

The camera button goes from behind the jet to the cockpit to the nose. Inside the cockpit the displays work, and your head turns toward where you steer.

The pilots of the F-22, F-35B, Su-57, YF-23, J-50, V-22 and B-21 have no fixed head-up display. Speed, height and heading are on the visor of their helmet and stay in view wherever they look. They can also switch on a thermal view: jets, engines and fires glow through haze and darkness, and you look down through the floor of the cockpit.

The B-21's pilot has the same helmet with three pictures, one press apart. They are thrown as one layer of light over all the pilot sees. The layer is not cut out around the dashboard or the windows, sits a little beside the real view and trails a turning head (`client/src/view/projection.ts`). The first shows the world through the walls, floor and wings in ordinary colours. The second is night vision, which turns what little light there is into a bright green picture and turns itself down by day. The third is the thermal view. Which pictures a helmet has is `sights` in `client/src/view/cockpit.ts`.

Looking around works in every jet and every view. The jet keeps flying where it was going, and the view looks ahead again when you let go.

With **Level out when I let go** on, the keyboard and gamepad bring the jet back to level flight, and the keyboard stops at a steep bank. Turn it off for full rolls.

The game captures the mouse while you fly, and Escape gives it back. If the browser refuses, steering works the same, a click asks again, and pushing the mouse against the edge of the window keeps the jet turning. How a player's jet chases the circle is in `client/src/steer.ts`; bots use `steerToward` in `shared/src/flight.ts`.

On touch, gamepad and keyboard the gun gets some aim help near the target. Turn it off in Settings. The target circle thickens when the nose is on.

**Settings > Graphics** starts on Auto, which picks low, medium or high from what the browser says about the device. Phones and tablets get smaller pictures and fewer trees at every level. If frames still come too slowly, the game lowers its resolution, then the reflections in the sea, then the shadows, and keeps only what helps. A device that needs all of that starts one level lower for the next two weeks.

When a missile chases you, an arrow around the middle of the screen shows where it comes from, as on a map: up is ahead, down is behind. Next to it is the rough distance. One yellow chevron means it is far, two red ones that flares work now, and three that it is less than 800 m away. A missile in view gets a ring instead.

Flares fool most heat seekers and some radar missiles, but only when the missile is within about 2 km. Hills between you and a missile break its lock. Flying low past your own carrier or runway repairs and rearms the jet slowly. Landing there does it in seconds.

### Taking off and landing

The game shows each step as you go. **Settings > Takeoff** can fly the takeoff for you.

- **Carrier takeoff.** You start on the catapult. Hold W for full throttle, press L, then raise the gear with G.
- **Runway takeoff.** Hold W, steer with A and D, raise the nose at about 240 km/h, then raise the gear.
- **Landing.** Lower the gear with G at least a kilometre out, and the hook with H for the carrier. The jet slows to about 270 km/h and holds it while you fly through the green frames. With the gear down, the jet goes where the circle points, and a stick or the arrow keys move that circle. On the runway, hold S to brake. Rolling off onto the grass is fine too, as long as you stop before the sea or a steep hillside. On the carrier, a wire stops you; if you miss them all, go to full throttle and climb.
- **Carrier landing in a storm.** The deck moves up to 3 m up and down where the wires are, a full swing in about ten seconds. The green frames and the landing light stay steady, as on real carriers, and the small diamond moves with the deck. Above the landing light the game shows how far the deck is above or below its usual height. Hold the steady path and answer the gusts early instead of chasing the deck. If it drops away and you miss the wires, climb and try again, land on the runway, or wait until the storm has passed.
- **After a carrier landing.** Press L and the crew moves you back to the catapult.

### Hovering in the F-35B, the Harrier and the V-22

Press B (D-pad left, or the Hover button) at any speed. The jet slows down by itself, opens its lift doors below 590 km/h and swings the nozzle down. The Harrier has no doors: its four nozzles simply turn down. The V-22 tilts its rotors up, below 420 km/h. In a hover it glides to a stop and holds its height when you let go. It reaches about 400 km/h forward, 140 km/h sideways and 125 km/h backward, and the V-22 about 280, 115 and 95.

| In a hover | Mouse | Keyboard only | Gamepad | Touch |
|---|---|---|---|---|
| Up and down | E / Q | W / S | RT / LT | Slider, which springs back |
| Move | W / S forward and back, A / D to slide | Arrows | Left stick | Drag on the left half. A full push sideways also slides |
| Turn | Mouse | A / D | Right stick | Drag on the left half |
| Aim the nose up or down | Mouse | | Right stick | |

- **Vertical takeoff.** On the ground, press B, wait for the doors or nozzles, then hold the up control.
- **Vertical landing.** Stop over the deck or runway with the gear down and hold the down control. The ring shows where you will touch down, and the jet slows its fall near the ground.
- **Flying away.** Press B again. The nozzle swings back and the jet speeds up until the wings carry it.

Both can still use the catapult. They have no tail hook, so they land on the carrier only straight down.

Coming down with the gear up, too fast or tilted wrecks the jet.

## Points and the hangar

Every match earns points: 100 for a kill, 40 for an assist, more for ships, ground targets, bombers, carrier landings, refuelling in the air and wins. A race pays for your place and for laps flown inside the limits, and the campaign for its stars. Spend them in the **Hangar**, from the menu:

- **Paint.** Twelve schemes. Buy one once and use it on every jet. Pick one to see it on the jet before you buy.
- **Weapons.** Unlock rockets, extra flares, bombs, ground-attack and anti-ship missiles for every jet and mode. A mode that needs a weapon lends it for free.
- **Upgrades.** Five small ones for each jet, in three steps.

Every jet is free from the start, and points cannot be bought. They are saved in the browser, so another device or cleared browser data starts from zero.

## How it is put together

| Folder | What it holds |
|---|---|
| `shared` | The rules: flight model, jets, map, weapons, bots, match and network format. No graphics code |
| `server` | An optional match server, built on [Colyseus](https://colyseus.io) |
| `client` | The browser game, drawn with [Babylon.js](https://www.babylonjs.com) |

`Match` in `shared/src/match.ts` runs a match 60 times a second and has the final say, in the host's browser (`client/src/host.worker.ts`) or on a server (`server/src/room.ts`). `client/src/direct.ts` and `client/src/dedicated.ts` are the two ways to reach it.

The browser sends only stick and trigger input. It flies its own jet ahead with the same flight model and corrects itself when the server answers. Other jets are shown a moment in the past so they move smoothly, and the server allows for that delay when it judges gun hits.

- What is chosen for an online match is `MatchSetup` in `shared/src/online.ts`. A new choice goes there, in `SETUP_KEYS` and in `cleanSetup`, and the server then uses it for new matches.
- Add or change a control in `client/src/bindings.ts`. Key hints, the controls list, touch buttons and lessons read from it.
- To give a panel the Liquid Glass look, add the class `glass` to its element. `client/src/view/glass.ts` draws the material as the last step of the 3D picture. Keep panel backgrounds see-through and don't put glass on glass.
- Runways, decks, catapults, wires and glide paths are in `shared/src/deck.ts`. The rolling, launch and arrest physics are in `shared/src/flight.ts`. Hovering is in `shared/src/vtol.ts`, and any jet with `hovers` set can do it.
- Bomber routes, speed, bombs and points are in `shared/src/escort.ts`. The bomber's health and flares are in `shared/src/jets.ts` with the other jets.
- The V-22 is `osprey` in `shared/src/jets.ts`. `tiltrotor` sets how it hovers (`TILT` and `ROTORS` in `shared/src/vtol.ts`), where it starts (`TILT_POINTS` in `shared/src/deck.ts`) and the gun under its belly (`HELI_KIT` in `shared/src/helicopters.ts`). What turns on the model is `TILT_PARTS` in `client/src/view/swivel.ts`.
- Boarding is in `shared/src/boarding.ts` (soldiers, guards, charges and all its numbers in `BOARDING`, `SOLDIER` and `RIFLE`) and `shared/src/deckwalk.ts` (what stands on the deck, the rooms in the tower and finding the way). `client/src/boots.ts` has the controls on foot, `client/src/foothud.ts` the display, `client/src/view/soldiers.ts` the figures and the player's own hands, and `client/src/view/deckfight.ts` the targets and cover. The models come from `assets/models/soldiers/source` and `assets/models/ships/source/build_boarding.py`.
- The B-21 is two entries in `shared/src/jets.ts` that share one model: `raider`, flown by the computer in bomber escort and strikes, and `b21`, the one pilots pick. `heavy` keeps a jet to the runway and to the modes in `canFly`, and out of the bots' choice; `stance` is how it stands on its wheels.
- A helicopter with a pilot flies by `shared/src/rotorcraft.ts`: lift, drag, landing and, in `HANDLING`, what differs from one helicopter to the next. A new one needs a row there, one in `HELI_KIT` and one in `JETS`; `retracts` gives it wheels that fold and must be down to land. Its keys are the `ROTOR` table in `client/src/bindings.ts`.
- The computer's helicopters are in `shared/src/helicopters.ts`: how they lean and climb, how the turret aims, how many each mode has and what their crews do. Health, weapon counts and the wait for the next one are in `jets.ts`. `client/src/view/rotors.ts` turns the rotors and the gun. Set `noHelicopters` in the match rules, or pass `--no-helicopters` to `npm run balance`, to leave them out. Their models and how to rebuild them are in `assets/models/helicopters`.
- Maps are in `shared/src/terrain.ts` (land and air bases; Harbour City in `city.ts` and Frozen Fjords in `fjords.ts`) and `shared/src/map.ts` (names and carriers), with bomber routes in `escort.ts`. `useMap` picks the one that lists such as `CARRIERS` and `STRUCTURES` describe, so read those when you need them and don't keep a copy.
- What is built on Harbour City follows from its land and the street grid, in `buildCity` in `shared/src/city.ts`. `Terrain.skyline` holds the boxes that jets hit. `terrain.height` is the ground alone, `surface` includes roofs, and `cover` is the height that bots stay above. `client/src/view/city.ts` draws the towers and bridges with a shader and no pictures, and adds houses for show, as many as `houses` in `QUALITY`.
- The land of both newer maps is computed for one team and turned half a circle for the other, so neither has the better hills. A new map can do the same with `FAR_SIDE` in `terrain.ts`, if the line between the halves lies in water.
- Skies and clouds are in `shared/src/weather.ts`: how many clouds, how high, and what they hide. The browser draws exactly those clouds. `FRONT` says how storms come and go under the changing sky: when follows from a number that the match sends to everyone (`front` in `Welcome`) and its clock, so nothing else about the weather goes over the network. How each sky looks is `LOOKS` in `client/src/view/palette.ts`, and every shader reads the light from there.
- The moving ships and the gusts are in `shared/src/sea.ts`. Like the map, `SEA` is one global: whoever steps or draws a match calls `weather.set` or `stir` for that moment first. `footing` and `deckHeight` in `deck.ts` then give the deck as it is, while `APPROACHES`, `LAUNCH_POINTS` and the glide path stay where a calm deck has them.
- The campaign's missions are in `shared/src/campaign.ts`: map, briefing, objectives, bonus goals and who turns up when. `shared/src/mission.ts` runs them inside a normal match, through the match rule `mission`. It treats everybody in the match as one crew, so several people could fly a mission together, but `protocol.ts` does not send a mission over the network yet. `client/src/campaign.ts` has the screens and `client/src/missionhud.ts` the readouts.
- What people say in the campaign is in `shared/src/story.ts`. After changing a line, run `assets/radio/campaign.py`, or it is only written on the screen. The tests in `shared/test/missions-*.test.ts` fly every mission with a simulated pilot, `shared/test/help/copilot.ts`.
- Ship health, hit boxes and the length of a carrier battle are in `shared/src/ships.ts`. What a weapon does to a ship is `shipDamage` in `shared/src/combat.ts`.
- What radar and eyes can find is in `shared/src/sensing.ts`, and how each jet flies is in `shared/src/jets.ts`. After changing jets, weapons or loadouts, run `npm run balance`: bots play a few hundred matches on all processor cores and it prints how each jet did. `npm run balance -- --compare loadouts --mode ground` compares the ready-made loadouts. `--compare jets` gives a whole team the same jet, which shows differences that mixed teams hide, and `--skill 0.9` makes the bots pull harder, which matters for thrust vectoring. All options are at the top of `shared/tools/balance.ts`.
- Difficulty, aces and wingmen are in `shared/src/pilots.ts`, how bots fight is in `shared/src/tactics.ts`, and how they fly is in `shared/src/bots.ts`. `new World(..., { difficulty, aces, skill })` sets them for a match.
- What scorestreaks bring, and for how many points, is `LADDER` in `shared/src/streak.ts`. CCAs, their orders and kamikaze drones are in `shared/src/drones.ts`, the B-21 strike in `shared/src/strike.ts`. The match rule `streaks` switches them all off for tests. The models are built by the scripts in `assets/models/drones`.
- How long fuel lasts is `FUEL` in `shared/src/fuel.ts`. The tanker, its track and the box behind it are in `shared/src/tanker.ts`, and `client/src/refuel.ts` has the help for flying behind it. The match rules `fuel` and `tankers` switch both on or off in any mode, and `addTanker(world, team, track, metres)` puts a tanker on a track of your own. The model is built by the script in `assets/models/tanker`.
- The radar plane's track, height, replacement time and how bots treat it are in `shared/src/radarplane.ts`. Its health, flares and radar are in `jets.ts`. The match rule `radarPlanes` switches it on or off in any mode, and `--no-radar-planes` leaves it out of `npm run balance`. The model is in `assets/models/radarplane`, its voice in `assets/radio/radarplane.json`.
- Tune a jet in `shared/src/jets.ts` and weapons in `shared/src/combat.ts`. What fits on each station, the ready-made sets and the cost of weight are in `shared/src/loadouts.ts`, and where each weapon hangs on a model is `POINTS` in `client/src/view/stores.ts`.
- Submarines, sonar and how torpedoes run are in `shared/src/submarines.ts`. `client/src/view/subs.ts` draws the boats and the sonar. Set `subs` in the match rules to have them or leave them out; without it they sail in teams of three or more.
- How ships defend themselves is `SHIP_DEFENCE` in `shared/src/warships.ts`. Their models and how to rebuild them are in `assets/models/ships`.
- What earns points and what things cost is in `shared/src/progress.ts`. What upgrades do is `UPGRADES` in `shared/src/upgrades.ts`.
- Paint schemes are in `client/src/view/paint.ts`. The pattern is computed in the shader, so a scheme works on every jet. `*_wear.webp` holds a jet's panel lines and dirt; make it again with `paint.py <jet> wear` when the jet's texture layout changes.
- Missile sites, their soldiers and the ballistic missile are in `shared/src/sites.ts`: how long a capture takes, how often a site fires, how soldiers aim. Where the sites stand is `MISSILE_GROUNDS` in `shared/src/terrain.ts`. `client/src/view/missileSites.ts` draws them and `client/src/view/soldiers.ts` the soldiers, from a model built by `assets/models/soldiers/source`. Set `noSites` in the match rules, or pass `--no-sites` to `npm run balance`, to leave them out.
- Ground attack is tuned in `GROUND_ATTACK` in `shared/src/groundwar.ts`: points, health, armour, flak and launchers. How bots fly it is in `shared/src/groundbots.ts`. The bases stand on `CLEARINGS` in `shared/src/terrain.ts`, and `client/src/view/bases.ts` draws them, from parts made in `basekit.ts`.
- Courses are lists of bends in `shared/src/courses.ts`, and the rules of a race are the numbers in `RACE` in `shared/src/race.ts`. Red Canyon's land is in `shared/src/canyon.ts`. `client/src/view/course.ts` draws gates, arrows and walls, and `client/src/racehud.ts` the display. Shortcuts are lists of bends too, in `shared/src/shortcuts.ts`: they are cut into the heights of the map in every mode, and the rock over them is a shape of its own, drawn by `client/src/view/rocks.ts`. Whatever can hit the ground should ask `terrain.inRock` as well. After changing a course or a jet, run `npm run laps`: bots race on every course, and it compares the jets' times. `TRIM` in `race.ts` evens them out.
- A time trial is a race with the match rule `trial`. `shared/src/track.ts` records the path of one aircraft and plays it back, `shared/src/ghost.ts` turns a lap into a ghost and compares it with the pilot, `client/src/records.ts` stores it, and `client/src/view/phantom.ts` draws it. A saved ghost is dropped when the length of its course changes.
- `npm run build` packs all models and textures with `client/pack.ts`, at full size and with smaller pictures under `lite/` for phones and low graphics. The files in `client/public` stay as they are, and `npm run dev` uses those. Load them through `asset()` in `client/src/view/assets.ts`, which picks the right version. Parts named in `STILL` are joined to the hull, so a part that should move must not be in that list.
- The menu waits only for the chosen jet, the ships and the smallest version of everything that flies. `Stage.loadRest` brings in the rest, and `placeJet` swaps in better models as they arrive.
- Graphics levels are `QUALITY` in `client/src/view/stage.ts`, with `pictureFor` for phones. `client/src/device.ts` guesses the level and `client/src/view/adapt.ts` reacts to slow frames. Add `?quality=low`, `medium` or `high` to the address to force one.
- To change a jet's model, put a GLB in `client/public/models` and list it in `MODEL_FILES` in `client/src/view/jets.ts`. A jet without a file uses a simple shape made in code.

## Credits

The F-15, F-16, F/A-18F, Eurofighter, Rafale, Gripen, Su-35, Su-57, F-22, F-35B, AV-8B, YF-23, J-50, B-21, KC-46, E-3, YFQ-44A, S-70, kamikaze drone, AH-64, Ka-52, RAH-66, V-22, aircraft carrier, destroyer and submarine models are original work made for this project. The AV-8B's shape was measured from ["AV-8B Harrier II"](https://sketchfab.com/3d-models/av-8b-harrier-ii-8482e199f18b44f3bede5a5806aa1cb1) by 42manako, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Ground, rock, runway and building textures are photo scans from [Poly Haven](https://polyhaven.com), CC0. The voices on the radio are computer speech made for this game with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache License 2.0), see `assets/radio`. Other sounds, the shape of the land, trees, sky and water are generated in code. Fonts: Inter, B612 Mono and Big Shoulders Stencil, all under the SIL Open Font License.
