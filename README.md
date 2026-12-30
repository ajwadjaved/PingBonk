# PingBonk

Table tennis you play with your face. Point your nose at where the ball will land and the paddle gets there. The webcam does the rest, on your own machine.

**[Play it in your browser](https://ajwadjaved.github.io/PingBonk/)**

![A rally against Dot](screenshots/rally.png)

## What's in it

- **Three ways to steer:** head, eyes (nine-dot calibration, about 15 seconds) or mouse
- **Three rivals:** Dot, Boing and The Bonk, first to 7
- **Four levels,** from Beginner (slow ball, bigger paddle, slow motion on a near miss) to Insane
- **Real racket shots:** swing sideways to curve, up for topspin, down for backspin
- **Rival tactics:** one aims away from you, one spins, one learns where you miss
- **Game,** 20 balls to compare head and eyes fairly, and **Marathon,** where the balls keep coming
- **Randomise ???,** a switch for surprises such as a giant racket or a ghost ball
- **Applause** from the crowd after every point
- **Lean in** to smash

![Title screen](screenshots/title.png)

## Run it

You need [Node.js](https://nodejs.org).

```sh
npm install
npm start
```

Allow the camera when asked, or choose **Mouse** to play without one.

## Controls

| Key | |
| --- | --- |
| Tab | switch between head and eyes |
| C | re-centre your head, or teach it your eyes again |
| L | show camera speed and tracking time |
| M / Esc / F11 | sound / pause / full screen |

## How it works

Face tracking is [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker), running in a worker. `steer.js` turns head and eye readings into paddle movement and predicts slightly ahead to hide camera delay. The court is drawn with [three.js](https://threejs.org), the shell is Electron, and the game itself is plain JavaScript with no build step.

| File | |
| --- | --- |
| `app/js/game.js` | rules, ball, rivals, levels |
| `app/js/steer.js` | head and eyes to paddle |
| `app/js/track-worker.js`, `camera.js`, `features.js` | camera and face tracking |
| `app/js/scene.js`, `sound.js`, `main.js` | drawing, sound, screens |

## Privacy

The camera picture never leaves your computer, is never saved, and the game is blocked from going online.

## Credits

Built with AI coding agents. Third-party licences (three.js, MediaPipe, Electron, the Anybody font) are in `licenses/`.
