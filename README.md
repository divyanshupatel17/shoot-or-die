# Shoot or Die

A first-person shooter that uses the phone's back camera as the map. Everything runs in the browser, on the phone.

```
npm install
npm start        # build, then serve on https://<this computer>:4173
npm run dev      # same, with live reload, on port 5173
npm test
```

Open the "Network" address on a phone on the same Wi-Fi. The certificate is self-signed, so the browser warns once: choose Advanced, then Continue. Phones only allow the camera on https.

## Ways to play

- **Solo**: enemies walk into your real street.
- **Street**: people in view are targets. Green means not shot, red means shot. Only play with people who agreed.
- **Friends**: 1v1 for two phones that opened the same address. Needs this server running.

Five worlds (Real, Ghost, Blocks, Zombie, Comic), three guns, one shared daily challenge.

## Without the browser bars

`src/shell.ts` handles both ways: the full-screen button (Play also goes full screen unless the player turned it off), and Install, which opens the game from its own icon. iPhones only offer the second, so they get the steps instead.

## The public website

Lives at https://play.divyanshupatel.com/shoot-or-die. `npm run build:web` puts it in `site/shoot-or-die/`; Vercel runs that on every push to `main` (see `vercel.json`). The play site is a separate Vercel project that forwards `/shoot-or-die` here.

Friends mode is left out of the public build, because introducing two phones needs `server/relay.mjs` running.

To move the game to another path, change `PUBLIC_PATH` in `vite.config.ts`, the paths in `vercel.json` and the `og:` addresses in `index.html`.

## Where things are

| Path | What it does |
|---|---|
| `src/app.ts` | Screens and the flow between them |
| `src/engine.ts` | The game: aiming, shooting, enemies, scoring |
| `src/vision/` | Finds and follows people, in a worker |
| `src/render/` | Worlds, guns, enemies, effects |
| `src/ui/` | Dashboard, buttons, loading screen |
| `src/card.ts` | Score card and sharing |
| `src/net.ts`, `server/relay.mjs` | Finding phones on the same Wi-Fi, 1v1 |
| `src/lang/` | Ten languages. Only English was written by hand; have a native speaker check the rest |

## Privacy

Camera pictures are never saved or sent. The score card never contains one. Location is off unless switched on in Settings, and then goes only to the friend in the match.

## Credits

- Announcer: Kenney Voiceover Pack (CC0). Pain sounds: OpenGameArt "man hurt sounds", "grunts male death and pain", "male grunt/yelling sounds" (CC0 / OGA-BY 3.0).
- Other lines: made with Kokoro TTS (Apache 2.0).
- Street photo: Poly Haven (CC0).
- Person finder: EfficientDet-Lite and Selfie Segmenter through MediaPipe (Apache 2.0). 3D: three.js (MIT).
