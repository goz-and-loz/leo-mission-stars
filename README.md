# Leo the Explorer – Mission Stars 🌟

A colourful, playable adventure game for young children (around 7 years old).
Six worlds, six missions, 18 stars. Built with plain HTML, CSS and JavaScript — no
frameworks, no build step, no external assets, no network calls. All the art and
all the sounds are generated in code.

## Play

- **3D version (Arabic, with the name screen):** https://goz-and-loz.github.io/leo-mission-stars/3d/
- **2D version (first release):** https://goz-and-loz.github.io/leo-mission-stars/
- **Android APK (installs on the phone):** https://goz-and-loz.github.io/leo-mission-stars/download/

The 3D version lives in `3d/` and uses Three.js loaded from a CDN, so it needs
an internet connection the first time it opens.

Locally, open `index.html` in any modern browser, or serve the folder:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

On a phone, open the page and choose **Add to Home Screen** to play it fullscreen
like an app. Progress is saved on the device (localStorage), so stars and unlocked
missions stay after closing the browser.

## How to play

| Action | Touch | Keyboard |
| --- | --- | --- |
| Move | on-screen arrow pad | arrow keys / WASD |
| Jump | JUMP button | Space |
| Interact | ACTION button | E or Enter |
| Pause | ⏸️ button | P or Esc |
| Mute | 🔊 button | M |

- Only **Mission 1** is open at the start. Every other mission shows a lock.
- Each mission has 5 steps. A star is earned when a group of steps is finished:
  steps 1–2 → ⭐, steps 3–4 → ⭐⭐, final step → ⭐⭐⭐.
- A mission is complete only with all three stars, and that unlocks the next mission.
- Nothing punishes a mistake: unlimited tries, no timers, no losing.

## The six worlds

1. 🌳 **Green Forest** – The Lost Treasure: bridge, logs, coins, chest.
2. 🏰 **Magical Castle** – The Sleeping Gate: keys, barriers, crystals, gate.
3. 🏴‍☠️ **Pirate Island** – The Buried Treasure: gems, barrels, X mark, dig, chest.
4. 🦕 **Dinosaur Valley** – The Lost Eggs: eggs, rocks, baby dino, nest.
5. 🚀 **Space Adventure** – Rocket Launch: stars, craters, fuel, pad, launch.
6. 🐠 **Underwater Kingdom** – The Pearl Crown: shells, rocks, clams, throne, pearl chest.

## Files

```
3d/             3D version (Three.js): index.html, game3d.js, style.css
download/       Arabic download page + signed APK (WebView wrapper for the 3D game)
index.html      screens, HUD, on-screen controls
style.css       responsive layout for phone, tablet and desktop
game.js         the whole game: engine, missions, art, sound, saving
manifest.json   web app manifest (fullscreen, home-screen icon)
icon-192.png    app icon (home screen)
icon-512.png    app icon (large)
LICENSE         MIT
```

## How it was tested

Before publishing, the game was driven in headless Chrome: movement from the
keyboard, collecting, jumping over obstacles, zone and interaction steps, star
awards, mission locking, progress surviving a page reload, and a full
playthrough of all six missions (18/18 stars, no console errors).

## Notes

- The character is drawn in 2D (canvas) in a cartoon style; there are no 3D
  models or downloaded sprites.
- Sound is synthesised with the Web Audio API and starts after the first tap,
  as mobile browsers require.

## The Android APK

`download/leo-mission-stars.apk` is a 25 KB WebView wrapper (package
`com.gozloz.leomissionstars`, minSdk 21) that opens the 3D game fullscreen. It is
self-signed, so Android shows the usual "install from unknown sources" prompt.
Because it loads the published game, any update to the site reaches the app
without reinstalling it — and the app needs an internet connection to load the
game and its Three.js files.
