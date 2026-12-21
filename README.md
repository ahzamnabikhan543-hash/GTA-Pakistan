# GTA Pakistan — Block 17, Gulistan-e-Johar

A browser-first, low-poly 3D open-world prototype. The first milestone is a lightweight, playable Karachi-inspired street greybox. It is **not yet a geographically verified reconstruction** of Block 17.

## Current milestone: Prototype v0.1

- Babylon.js 3D scene with low-power WebGL settings
- WASD / arrow-key movement, sprinting and jumping
- First-person and third-person camera toggle (`V`)
- Mouse-look with pointer lock
- Sample Pakistani-style shopfronts, chai stall, residents and carrom table
- Sample road-damage / pothole placeholders
- Static CD 70-inspired motorcycle placeholder
- FPS display and low-resolution render scaling

The motorcycle is scenery only in v0.1. Driving, multiplayer, bank missions, wanted levels, the full NPC simulation and character progression are later milestones.

## Run in GitHub Codespaces

1. Open this repository on GitHub.
2. Select **Code → Codespaces → Create codespace on main**.
3. Wait for the browser-based VS Code workspace to finish its first setup.
4. In the terminal, run:

   ```bash
   npm run dev
   ```

5. Open the forwarded **5173** port when Codespaces offers it (or use the **Ports** tab).
6. Click **Enter the neighbourhood**. Click inside the game to capture the mouse.

No local Node.js installation is required when using Codespaces.

## Controls

| Input | Action |
|---|---|
| W / A / S / D or arrow keys | Move |
| Shift | Sprint |
| Space | Jump |
| V | Switch first-/third-person camera |
| Mouse | Look around |
| Esc | Release mouse pointer |

## Local development (optional)

Requires Node.js 22.12 or newer:

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

Vite writes the static website to `dist/`. The Vercel configuration in this repository is set up for that output.

## Architecture direction

- **Client:** Babylon.js + TypeScript + Vite
- **Physics (planned):** Rapier
- **Multiplayer (planned):** Colyseus, running on a separate server
- **Persistence (planned):** Supabase Auth + PostgreSQL
- **Hosting:** Vercel for the static browser client; a separate game-server host for multiplayer

Do not put Supabase service-role keys, server secrets or private credentials in client-side code. Use environment variables and server-side functions for privileged operations.

## Map accuracy and licensing

The current greybox uses hand-placed placeholder roads, buildings and potholes. It is **not** a measured street survey and must not be described as an exact Block 17 map. The real-world mapping milestone must verify the Block 17 boundary, streets, junctions, underpass and landmarks using appropriately licensed sources. Potholes and road damage require a street-level field survey or permitted reference imagery and manual placement.

OpenStreetMap data requires attribution and compliance with its ODbL licence. Do not scrape or redistribute Google Maps tiles or imagery as game assets without permission.

## Project principles

1. Keep the game browser-first and friendly to low-end laptops such as Intel HD Graphics 520 / 8 GB RAM.
2. Prefer small streamed world chunks, low-poly assets, baked lighting and limited active NPC simulation.
3. Build and test one working milestone at a time.
4. Mark placeholders clearly; never claim unverified geographic accuracy or untested functionality.
5. Keep single-player and future multiplayer systems separate from persistent account data.
