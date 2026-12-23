<h1 align="center">Shoot or Die</h1>

<p align="center">Your street is the map. A first-person shooter that runs in a browser tab, on your phone's camera.</p>

<p align="center"><a href="https://play.divyanshupatel.com/shoot-or-die"><b>Play it now</b></a></p>

<p align="center"><img src="docs/play.gif" width="660" alt="One street turning from real to blocks, zombies, ghosts and comic while enemies are shot"></p>

<p align="center"><sub>Recorded on the built-in street photo. On your phone, it is your own street.</sub></p>

No app store, no account. Open the link, allow the camera, shoot.

- **Five worlds**, switched live: Real, Blocks, Zombie, Ghost and Comic
- **Solo:** enemies walk into your real street
- **Street:** real people get a green outline, and turn red when shot. Only play with people who said yes
- **Friends:** 1v1 on the same Wi-Fi (when you run it yourself)
- **A score card that roasts you**, with a "beat my score" link and one daily challenge for everyone
- **Every button moves and resizes.** Ten languages. Works offline after the first visit

![Blocks, Zombie, Ghost and Comic](docs/worlds.jpg)

## Privacy

Everything runs on the phone. Camera pictures are never saved or sent, and never appear on the score card.

## Run it yourself

```bash
git clone https://github.com/divyanshupatel17/shoot-or-die
cd shoot-or-die
npm install
npm start        # then open the "Network" address on your phone
```

Phones only allow the camera on https, so it uses a self-signed certificate: tap Advanced, then Continue. `npm run dev` has live reload, `npm test` runs the tests.

| Where | What |
|---|---|
| `src/engine.ts` | The game: aiming, enemies, scoring |
| `src/vision/` | Finds and follows people, in a worker |
| `src/render/` | Worlds, guns, enemies, effects |
| `src/app.ts`, `src/ui/` | Screens and buttons |
| `src/net.ts`, `server/relay.mjs` | 1v1 on the same Wi-Fi |
| `src/lang/` | Ten languages |

TypeScript, three.js and MediaPipe. `npm run build:web` builds the public site for `/shoot-or-die`; to host it elsewhere, change that path in `vite.config.ts`, `vercel.json` and `index.html`.

## Roadmap

- [x] Five worlds, three guns, scope, reload, healing
- [x] Person finder that runs on the phone
- [x] Score card, roasts, challenge links, daily shot
- [x] 1v1 on the same Wi-Fi
- [x] Movable buttons, full screen, install, offline
- [ ] Friends mode on the public site
- [ ] Save and share a clip of your best kill
- [ ] World leaderboard for the daily shot
- [ ] Boss rounds
- [ ] More guns and worlds
- [ ] 2v2 teams
- [ ] Translations checked by native speakers

## Make it better

Pick something from the roadmap, or tell me what broke and on which phone. [Issues](https://github.com/divyanshupatel17/shoot-or-die/issues) and pull requests are welcome. If you had fun, leave a star.

## Made by

**Divyanshu Patel**, with Claude Opus 5.6.

[X @divyanshu_xoxo](https://x.com/divyanshu_xoxo) · [divyanshupatel.com](https://divyanshupatel.com) · [LinkedIn](https://www.linkedin.com/in/patel-divyanshu) · [Instagram](https://www.instagram.com/patel_divyanshu_) · [More small games](https://play.divyanshupatel.com)

## Licence and credits

Code: [MIT](LICENSE). The files below keep their own licences.

- Announcer: [Kenney Voiceover Pack](https://opengameart.org/content/voiceover-pack-40-lines) (CC0)
- Pain sounds from OpenGameArt: [Man hurt sounds](https://opengameart.org/content/man-hurt-sounds) by Aharabada (CC0), [Grunts of male death and pain](https://opengameart.org/content/grunts-male-death-and-pain) by thebardofblasphemy (CC0), [Male Grunt/Yelling sounds](https://opengameart.org/content/male-gruntyelling-sounds) by HaelDB (CC0 or OGA-BY 3.0)
- Other voice lines: made with Kokoro TTS (Apache 2.0)
- Street photo: [Poly Haven](https://polyhaven.com) (CC0)
- Person finder: EfficientDet-Lite and Selfie Segmenter through [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0)
- 3D: [three.js](https://threejs.org) (MIT). Fonts: Teko and Mukta (OFL)
