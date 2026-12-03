# Neon Afterdrive

A browser-based 3D arcade racer with three selectable Tokyo circuits. The supplied Toyota AE86 Trueno OBJ model and its material textures load as the player's car; a procedural car is used while the model loads and as a fallback. Rival drivers adapt their speed to corners, pick alternate racing lines to overtake, draft, use nitro, and occasionally make mistakes.

## Run locally

```sh
npm install
npm run dev
```

Use `npm run build` to type-check and create the production build in `dist/`.

## Controls

- **W / Up arrow:** accelerate
- **S / Down arrow:** brake
- **A / D / Left / Right arrows:** steer
- **Shift:** nitro (while accelerating)
- **Space:** drift
- **C:** cycle chase, hood, and overhead cameras
- **P:** pause or resume

Choose Midnight Circuit, Dockside Sprint, or Dragon's Spine from the start screen. Touch controls and the camera button are available on small screens. Use **Load your car model** on the start screen to replace the AE86 with a `.glb` model. The model is automatically scaled to fit the car.
