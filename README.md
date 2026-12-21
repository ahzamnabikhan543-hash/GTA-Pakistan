# GTA Pakistan — Block 17, Gulistan-e-Johar

A browser-first, low-poly 3D open-world game prototype. The target playable area is the **entire mapped Block 17**, with the **Naveed Bungalows and Cottages** area treated as the first high-detail district.

## Current milestone: Prototype v0.1

- Babylon.js 3D browser scene with low-power WebGL settings
- Walking, sprinting and jumping
- First-person and third-person camera toggle (`V`)
- Mouse-look with pointer lock
- A greybox street preview that works before map data is imported
- OpenStreetMap import pipeline for the Block 17 neighbourhood boundary, buffered roads, building footprints, building nodes and named map points
- Low-poly rendering intended for laptops around Intel HD Graphics 520 / 8 GB RAM

The motorcycle in the greybox is scenery only. Vehicle driving, multiplayer, bank missions, wanted levels, detailed NPC simulation and character progression are later milestones.

## Open the project in GitHub Codespaces

1. Open this repository on GitHub.
2. Select **Code → Codespaces** and open the existing Codespace.
3. In its terminal, run:

   ```bash
   git pull
   npm run map:import
   ```

4. When the map importer finishes, start or restart the development server:

   ```bash
   npm run dev
   ```

5. Open forwarded port **5173** from the Codespaces **Ports** tab.

If the development server is already running, stop it with `Ctrl+C` before restarting it.

The map importer downloads the Block 17 boundary and map features from OpenStreetMap using public Overpass services. It writes the data to `public/data/block17.geojson`. This is a one-time map-data preparation step; generated GeoJSON is not included in the source repository until committed.

## Save the imported map data to GitHub

After `npm run map:import` completes successfully, save the dataset in the repository so deployment can use it:

```bash
git add public/data/block17.geojson
git commit -m "Add Block 17 OpenStreetMap map data"
git push
```

## Controls

| Input | Action |
|---|---|
| W / A / S / D or arrow keys | Move |
| Shift | Sprint |
| Space | Jump |
| V | Switch first-/third-person camera |
| Mouse | Look around |
| Esc | Release mouse pointer |

## Map source and accuracy notes

The game uses the OpenStreetMap neighbourhood feature **way 393928540** as the current Block 17 boundary reference. The import script reads that boundary, then fetches mapped roads, building ways and named points falling within it.

Public mapping references identify Naveed Bungalows and Cottages in Block 17 and list Naveed Cottages Street / B-69 as a local address reference. The importer tries to use a mapped feature named Naveed as the starting point; otherwise it uses the Naveed plus-code reference if it falls inside the imported boundary, then falls back to the boundary centre.

**The imported map is a geographic base, not a finished photorealistic reconstruction.** OSM building polygons and tagged building points are rendered as simplified low-poly building masses. Where OSM has no footprint, the game generates a capped set of placeholder low-rise houses beside mapped residential/service streets; these are visual infill, not verified building footprints. Heights and road widths may be estimated where tags are absent. Potholes, political banners, individual house façades, shop signs, underpass details and other street-level objects need manual mapping and inspection. No potholes are claimed to be complete at this stage.

Useful map references:
- OpenStreetMap Block 17 neighbourhood: https://www.openstreetmap.org/way/393928540
- Naveed Bungalows and Cottages, Waze location reference: https://www.waze.com/live-map/directions/pk/sindh/karachi/naveed-bungalows-and-cottages
- Block 17 street guide: https://pakistan-streets.openalfa.com/block-17-%3A-gulistan-e-jauhar

## OpenStreetMap attribution and licence

Map data © **OpenStreetMap contributors**, available under the **Open Database Licence (ODbL) 1.0**. The game must visibly attribute OpenStreetMap when the imported data is used. Keep the attribution in the game and preserve the ODbL notice for redistributed derived map data.

## Production build

```bash
npm run build
npm run preview
```

Vite writes the static website to `dist/`. Vercel is configured to publish that output. Multiplayer will require a separately hosted Colyseus server; it is not part of this prototype yet.

## Project principles

1. Entire Block 17 is the world boundary; prioritize Naveed Bungalows and Cottages for the first detailed pass.
2. Stream and simplify the world for low-end laptops.
3. Preserve all mapped streets and add hand-surveyed details rather than inventing geography.
4. Do not claim pothole completeness until a street-by-street survey is complete.
5. Keep single-player and future multiplayer separate from persistent account data.
6. Never put privileged Supabase keys or server secrets in browser code.
