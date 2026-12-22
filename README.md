# LevelFlight

Arcade jet combat in the browser. Two teams of five fight over a chain of mountain islands, launching from aircraft carriers and air bases, with guns, heat seekers, radar missiles and flares. Bots fill every empty seat.

## Play it

https://thehypaaa.github.io/LevelFlight/ plays against bots, straight in the browser. It is published from `main` by `.github/workflows/pages.yml`.

GitHub Pages cannot run the match server. To add online matches there, host the server elsewhere and set the repository variable `MATCH_SERVER` to its `wss://` address.

## Run it yourself

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. **Fly against bots** runs entirely in the browser. **Join online match** uses the match server that `npm run dev` also starts.

To play with other people, run the built game from one computer or server:

```
npm run build
npm start
```

Everyone opens `http://<that computer's address>:2567`. The match code, shown when you press Esc, brings friends into the same match. Set `PORT` to use another port.

`npm test` runs the automatic tests and `npm run typecheck` checks the types.

## Controls

| Input | Action |
|---|---|
| Mouse | Aim. The jet flies toward the circle |
| W / S | Throttle. Hold W at full for afterburner, S at zero to brake |
| Shift | Afterburner |
| Left click | Gun. Put the nose on the yellow circle |
| Right click or Space | Fire a missile once the target is locked |
| 1 / 2 or wheel | Heat seeker or radar missile |
| F | Flares |
| T | Next target |
| A / D, Q / E | Roll, rudder |
| Arrow keys | Fly by stick instead of mouse |
| G | Landing gear up or down |
| H | Tail hook, for landing on the carrier |
| L | Fire the catapult. After stopping on deck, go back to it |
| V, C | Nose camera, look back |
| Tab, Esc | Scores, pause |

Gamepads work too: left stick flies, triggers are throttle and brake, A fires a missile, B drops flares, RB is the gun, X swaps weapon and Y changes target. On the d-pad, down is the gear, left is the hook and up fires the catapult.

Flares fool most heat seekers and some radar missiles, but only when the missile is within about 2 km. Hills between you and a missile break its lock. Flying low past your own carrier or runway repairs and rearms the jet slowly. Landing there does it in seconds.

### Taking off and landing

The game shows each step as you go. **Settings > Takeoff** can fly the takeoff for you.

- **Carrier takeoff.** You start on the catapult. Hold W for full throttle, press L, then raise the gear with G.
- **Runway takeoff.** Hold W, steer with A and D, raise the nose at about 240 km/h, then raise the gear.
- **Landing.** Lower the gear with G at least a kilometre out, and the hook with H for the carrier. Hold about 270 km/h and fly through the green frames. With the gear down, the jet goes where the circle points. On the runway, hold S to brake. On the carrier, a wire stops you; if you miss them all, go to full throttle and climb.
- **After a carrier landing.** Press L and the crew moves you back to the catapult.

Coming down with the gear up, too fast or tilted wrecks the jet.

## How it is put together

| Folder | What it holds |
|---|---|
| `shared` | The rules: flight model, jets, map, weapons, bots, match and network format. No graphics code |
| `server` | A [Colyseus](https://colyseus.io) room that runs the match 60 times a second and has the final say |
| `client` | The browser game, drawn with [Babylon.js](https://www.babylonjs.com) |

The browser sends only stick and trigger input. It flies its own jet ahead with the same flight model and corrects itself when the server answers. Other jets are shown a moment in the past so they move smoothly, and the server allows for that delay when it judges gun hits.

- Runways, decks, catapults, wires and glide paths are in `shared/src/deck.ts`. The rolling, launch and arrest physics are in `shared/src/flight.ts`.
- Tune a jet in `shared/src/jets.ts` and weapons in `shared/src/combat.ts`.
- To change a jet's model, put a GLB in `client/public/models` and list it in `MODEL_FILES` in `client/src/view/jets.ts`. A jet without a file uses a simple shape made in code.

## Credits

The F-22 model is original work made for this project. The F-15 is by [MNDV.ecb on OpenGameArt](https://opengameart.org/content/f-15), used under [OGA-BY 3.0](https://static.opengameart.org/OGA-BY-3.0.txt), recoloured and converted to GLB. Ground, rock, runway and building textures are photo scans from [Poly Haven](https://polyhaven.com), CC0. Sounds, the shape of the land, trees, sky and water are generated in code. Fonts: B612 and Big Shoulders Stencil, both under the SIL Open Font License.
