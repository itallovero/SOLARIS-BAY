# SOLARIS BAY — *Sun, Chrome & Syndicate*

> **VERO BATTLE — The Ultimate GTA AI Challenge Entry**  
> An original 3D open-world coastal action sandbox built from scratch for modern web browsers using **TypeScript**, **Three.js**, **Blender 4.0** headless 3D asset automation, **Procedural PBR Textures**, and **Web Audio Synthesis**.

![SOLARIS BAY Title Screen](docs/screenshots/title_screen.png)

---

## Live Gameplay Screenshots

| On-Foot Coastal Exploration | Driving the Vega GT-R Down Solaris Boulevard |
| :---: | :---: |
| ![On-Foot Gameplay](docs/screenshots/gameplay_onfoot.png) | ![Driving Gameplay](docs/screenshots/gameplay_driving.png) |

| Pause Menu, Story Launcher & Live Atmosphere Controls |
| :---: |
| ![Pause Menu](docs/screenshots/pause_menu.png) |

---

## Overview & Original Universe

**SOLARIS BAY** casts you as **Mateo Vega**, a former getaway courier and marine mechanic returning to a sun-drenched Neo-Mediterranean coastal metropolis after the rival **Maré Negra** syndicate seized his sister's garage and rigged the harbor docks.

Explore **6 distinct districts** across a seamless open coastal peninsula surrounded by an animated turquoise shader ocean:
1. **Playa Solaris & Marina Boardwalk** — Golden sand beach, curved palm promenade, beach umbrellas, wooden Marina Pier extending into the bay with bobbing yachts, stunt launch ramp, and striped coastal lighthouse.
2. **Old Quarter / Mid-Town** — Warm terracotta & Art Deco storefronts with striped awnings, glowing neon fascia, **Vega Bay Garage**, **Solaris MedCenter** (hospital), and **SBPD Precinct HQ**.
3. **Downtown Financial Core** — Multi-tiered reflective glass curtain-wall skyscrapers with stepped crowns, spires, aviation beacons, and glowing Solaris Bay billboards.
4. **Palma Central Park** — Lush lawn, stone pedestrian walkways, benches, Mediterranean shade trees, and a monumental tiered marble fountain with live water spray particles.
5. **Port Solaris (Industrial Docks)** — Three towering yellow harbor gantry cranes, colorful stacked shipping containers, corrugated warehouses, stunt ramps, and the syndicate compound.
6. **Vista Heights** — Elevated terraced hillside villas with infinity pools and a scenic overlook terrace housing an exotic **Apex Hyper** supercar.

---

## Core Features & Competitive Differentiators

### 1. Real Blender 4.0 Headless 3D Production Pipeline
All **15 hero 3D `.glb` models** are generated deterministically via our headless Blender 4.0 Python script (`assets-pipeline/generate_models.py`) — zero generic primitive-only boxes or capsules:
- **6 Distinct Vehicle Classes**: *Vega GT-R* (sports fastback), *Solara Cruiser* (grand tourer sedan), *SBPD Interceptor* (police cruiser with push bullbar & animated red/blue lightbar), *Baya Hauler* (pickup truck with rollbar & cargo bed), *Veloce Hatch* (compact hot hatch), and *Apex Hyper* (mid-engine supercar with carbon GT wing). Each includes 4 independent wheel pivots (`Wheel_FL/FR/RL/RR`) for live steering and rolling spin plus dynamic clearcoat paint tinting.
- **Articulated Stylized Humanoid Rig (`character_human.glb`)**: Hierarchical `Hips`, `Torso`, `Head`, `Arm_L/R`, `Leg_L/R` pivots driving smooth procedural walk, sprint, jump, melee, and weapon-aim animations across Mateo Vega, civilians, SBPD officers, and Maré Negra enforcers.
- **Architectural & World Props**: Curved palm trees (`palm_tree.glb`), Mediterranean park trees (`park_tree.glb`), streetlights (`streetlight.glb`), cantilevered 3-lens traffic lights (`traffic_light.glb`), marina motor yachts (`yacht.glb`), industrial gantry cranes (`harbor_crane.glb`), tiered marble fountain (`fountain.glb`), and Golden Solaris Relics (`relic.glb`).

### 2. Procedural PBR Texture Suite
Generated via `assets-pipeline/generate_textures.py` (Python + NumPy + Pillow):
- 23 seamless PBR textures (Albedo, Tangent-Space Normal, Roughness, and Night-Emissive window maps) covering asphalt (with dynamic wet reflections during rain!), travertine sidewalks, wind-rippled beach sand, park grass, 5 architectural facade styles, and 3 original Solaris Bay billboards.

### 3. Vega Bay Garage — Live 3D Customizer & Showroom
Drive any car into the open-bay **Vega Bay Garage** in Old Quarter and press `E` to enter an interactive orbiting 3D showroom:
- **8 Metallic Respray Finishes** (clears active Wanted heat on entry)
- **Full Chassis Repair & Armor Reinforcement**
- **Engine Tune (Lvl 1–3), Sport Handling Tires (Lvl 1–3), Frame Armor (Lvl 1–3), Turbo Nitrous Kit**
- **Fleet Showroom**: Buy, unlock, and equip vehicles directly into the bay.

### 4. Live Procedural 4-Station Car Radio & Synthesized Audio Engine
Built 100% with the Web Audio API (`src/engine/AudioSystem.ts`) — zero external audio file dependencies:
- **4 Original Live Stations (`R` to cycle)**: `SOLARIS FM` (Sunset Synthwave), `COSTA LOUNGE` (Bossa Lo-Fi Rhodes), `TURBO PULSE` (Drift Electro), and `RADIO OFF`.
- **Dynamic SFX**: RPM-pitched dual-oscillator vehicle engine, handbrake tire screech, metallic collision impacts, gunfire, punches, footsteps, car horn, distance-attenuated police sirens, cash chimes, and mission fanfare.

### 5. Complete Open-World Gameplay Loop
- **Arcade-Sim Driving Physics**: Speed-sensitive steering, handbrake drift (`Space`) with tire smoke & lateral slip, Nitrous boost (`Shift`) with exhaust flames & dynamic FOV kick, suspension pitch/roll body lean, elastic collisions, vehicle damage smoke/fire/explosions, and **8 Stunt Jump Ramps** with airtime & distance bonuses.
- **Living Urban Simulation**: Autonomous traffic AI cruising lanes, obeying functional 3-color traffic lights, braking/honking for obstacles, and panicking from gunfire; 32 urban pedestrians walking, idling, and fleeing danger.
- **5-Star SBPD Police System**: Heat escalation for reckless crashes, vehicle theft, gunfire, and assaulting NPCs/police; escalating pursuit interceptors with flashing lightbars, foot officers, Line-of-Sight `EVADING` cooldown, and `BUSTED` / `WASTED` respawn loops at SBPD HQ and Solaris MedCenter.
- **6-Mission Story Campaign + Infinite Side Jobs**: Full narrative progression (*Reclaim the Chrome*, *Boardwalk Blitz* AI street race, *Dockside Intercept* combat firefight, *Hot Wheels Cold Paint* 3★ chase, *Midnight Express* timed courier, *Syndicate Showdown* boss fight) + repeatable Express Courier contracts (`J`) + **10 Hidden Golden Solaris Relics**.
- **Dynamic Atmosphere & Camera Suite**: Real-time 24-hour Day/Night cycle (automatic dusk/night window illumination & streetlights), 3 Weather states (`Clear`, `Golden`, `Tropical Rain` with instanced falling rain & glossy wet asphalt), **4 Camera Views (`C`)** including letterboxed Cinematic Chase Cam, plus **Photo / Freeze-Frame Mode (`O`)**.
- **Persistent Career Save**: Automatic + manual `localStorage` saving (`solaris_bay_save_v1`) surviving page reloads cleanly.

---

## Controls

| Input | On Foot | In Vehicle |
| :--- | :--- | :--- |
| `W A S D` / Arrows | Move (camera-relative) | Accelerate / Brake / Reverse / Steer |
| `Mouse` | Look / Aim | Orbit camera (auto-aligns when driving) |
| `Left Click` | Punch / Fire weapon | — |
| `Right Click` | Over-the-shoulder Aim | Free-look orbit |
| `Shift` | Sprint | Nitrous Boost |
| `Space` | Jump | Handbrake Drift |
| `F` | Enter nearest vehicle | Exit vehicle |
| `E` | Start nearby Mission | Enter Vega Bay Garage / Start Mission |
| `1` / `2` / `3` | Fists / Pulse Pistol / Compact SMG | — |
| `C` | Cycle camera mode | Cycle camera (Chase / Wide / Hood / Cinematic) |
| `R` | — | Cycle Live Car Radio Station |
| `H` | — | Car Horn |
| `J` | Start Express Courier Side Job | Start Express Courier Side Job |
| `O` | Toggle Photo / Freeze-Frame Mode | Toggle Photo / Freeze-Frame Mode |
| `Esc` / `P` | Pause Menu / Mission Launcher / Settings | Pause Menu / Mission Launcher / Settings |

---

## Installation, Local Run & Production Build

### Prerequisites
- **Node.js** `>= 18` (verified on `v22.23.5`) and **npm**
- *(Optional, only to regenerate assets from scripts)*: **Blender 4.0+** and **Python 3** with `Pillow` and `NumPy`

### Quick Start
```bash
# 1. Install dependencies
npm install

# 2. Start local development server (http://localhost:5173)
npm run dev

# 3. Typecheck and create production build (outputs to dist/)
npm run build

# 4. Preview production build locally (http://localhost:4173)
npm run preview
```

### Regenerating 3D Models & PBR Textures (Optional)
All compiled `.glb` models and `.png` PBR textures are already committed in `public/models/` and `public/textures/`. To regenerate them from scratch:
```bash
/usr/bin/python3 assets-pipeline/generate_textures.py
blender -b -P assets-pipeline/generate_models.py
```

### Publishing to Vercel
The repository includes `vercel.json` pre-configured for zero-config static deployment:
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**: None required.

---

## Architecture

```text
src/
├── main.ts                    # Entry point mounting Game onto #game-canvas & #ui-layer
├── Game.ts                    # Master loop, WebGLRenderer, EffectComposer/Bloom, camera suite, input
├── types.ts                   # Shared interfaces, 6 vehicle physics specs, district & save schemas
├── style.css                  # Full visual design system (Title, HUD, Minimap, Pause, Garage)
├── engine/
│   ├── AssetLoader.ts         # Async GLB + PBR Texture loader & procedural PMREM HDRI sky cubemap
│   ├── AudioSystem.ts         # Procedural Web Audio SFX synthesizer & 4-station live car radio
│   ├── ParticleSystem.ts      # GPU-instanced smoke, nitrous, sparks, explosions, tracers, and rain
│   └── PhysicsWorld.ts        # Spatial-hash AABB collisions, terrain/beach/hill elevation, ramps, raycast
├── world/
│   └── CityBuilder.ts         # 6-district city generator, instanced crosswalks, animated ocean, dynamic sky
├── entities/
│   ├── PlayerController.ts    # Articulated humanoid rig, camera-relative movement, combat, respawn
│   ├── VehicleManager.ts      # Arcade-sim driving/drift physics, damage, stunt detection, traffic & racer AI
│   └── NPCManager.ts          # 32 urban civilians (walk/idle/flee) + hostile police/syndicate combat AI
├── systems/
│   ├── PoliceSystem.ts        # 5-star SBPD pursuit, cruiser/officer spawning, LOS evasion, busted state
│   ├── MissionSystem.ts       # 6 story missions, 3D objective beacons, AI race, boss fight, side jobs
│   ├── GarageSystem.ts        # Live 3D Vega Bay Garage orbit camera, resprays, tuning, fleet showroom
│   └── SaveSystem.ts          # localStorage career & settings persistence
└── ui/
    └── UIManager.ts           # Title screen, loading bar, HUD, rotating Canvas Minimap, Pause & Garage UI
```

---

## Asset & Software Transparency Report

| Category | Tool / Source | Details | License / Cost |
| :--- | :--- | :--- | :--- |
| **3D Engine** | Three.js `^0.172.0` | WebGL2 PBR rendering, shadows, GLTFLoader, UnrealBloomPass | MIT — R\$ 0,00 |
| **Build Tooling** | Vite `^6.0.7`, TypeScript `^5.7.2` | Static bundling & strict type checking | MIT — R\$ 0,00 |
| **3D Models (15 GLBs)** | **Blender 4.0.2** (`assets-pipeline/generate_models.py`) | 100% original procedural `bpy`/`bmesh` models (6 vehicles, articulated humanoid, palm tree, park tree, streetlight, traffic light, yacht, harbor crane, fountain, relic) | Original (MIT) — R\$ 0,00 |
| **PBR Textures (23 PNGs)** | **Python 3 + Pillow + NumPy** (`assets-pipeline/generate_textures.py`) | 100% original procedural Albedo, Normal, Roughness, Emissive & Billboard maps | Original (MIT) — R\$ 0,00 |
| **Title Cover Key Art** | Generated original illustration (`public/images/cover.jpg`) | Bespoke Solaris Bay sunset coastal cover artwork (zero copyrighted IP) | Original — R\$ 0,00 |
| **Audio & Radio** | Web Audio API (`src/engine/AudioSystem.ts`) | 100% procedural real-time synthesis & 3 original radio music sequencers | Original (MIT) — R\$ 0,00 |
| **Third-Party Models/Assets** | None | Zero external/third-party 3D models, textures, or audio files imported | N/A — R\$ 0,00 |

---

## Mandatory QA Test Report

All tests below were executed directly against the running Vite app (`http://localhost:5173`) in Chromium plus production builds (`npm run build`):

| Test Area | Result | Verified Evidence |
| :--- | :---: | :--- |
| **TypeScript & Production Build** | **PASS** | `tsc --noEmit && vite build` succeeded cleanly in `3.24s` (0 errors, 0 warnings). |
| **Initialization & Asset Loading** | **PASS** | All 15 `.glb` models, 23 PBR `.png` textures, cover art, and PMREM HDRI loaded with HTTP `200 OK` and `0` console/network errors. |
| **Title Screen & UI** | **PASS** | Verified rendered `title_screen.png` with key art, `SOLARIS BAY` display logo, CTA buttons, and Controls Quick Guide. |
| **On-Foot Movement & Horizon Camera** | **PASS** | Verified `gameplay_onfoot.png` (`45 FPS` software WebGL): Mateo Vega, Vega GT-R, palm promenade, marina pier, lighthouse, yachts, ocean, and sunset sky properly framed. |
| **Vehicle Entry, Driving, Nitrous & Radio** | **PASS** | Verified `KeyF` enters/exits `Vega GT-R`; `W` + `Shift` accelerated cleanly through Gear 1 -> Gear 2 (`28–50 KM/H`) with nitrous drain & exhaust particles (`gameplay_driving.png`); `KeyR` cycled `SOLARIS FM` -> `COSTA LOUNGE`. |
| **Camera Modes & Photo Mode** | **PASS** | `KeyC` cycled `THIRD PERSON` -> `WIDE` -> `HOOD` -> `CINEMATIC`; `KeyO` toggled clean Freeze-Frame Photo Mode. |
| **Combat, Relics & Wanted System** | **PASS** | `Digit1/2/3` switched weapons; firing decremented ammo (`120 -> 119`) and triggered SBPD wanted/evading state; relic pickup updated `RELICS 1/10`, `REP`, and `Cash`; busted flow respawned player at SBPD HQ with fine deducted. |
| **Missions, Side Jobs & Pause Menu** | **PASS** | `KeyP` opened `SOLARIS BAY • PAUSE` (`pause_menu.png`); tested `Rain`/`Golden` weather transitions, launched `01 • RECLAIM THE CHROME` updating HUD objective & Sofia Vega dialogue, and tested `KeyJ` Express Courier timer. |
| **Persistence After Page Reload** | **PASS** | Manual `Save Progress` + full reload of `http://localhost:5173` presented `Continue Career →` and restored exact saved Cash, REP, and Relics (`1/10`) with `0` console errors. |
| **Performance Optimization** | **PASS** | Instanced crosswalks, cached PBR facade materials, software-GPU auto-tuning, and menu render-pausing raised software WebGL frame rate from `~20 FPS` to `37–45 FPS` (60 FPS capable on hardware GPUs). |

---

## Known Limitations

1. **Software WebGL / Headless Environments**: In CPU-only software WebGL (e.g., SwiftShader without a hardware GPU), frame rate runs around `35–45 FPS` (with automatic medium quality & bloom off), whereas hardware-accelerated modern browsers run with full `High`/`Ultra` shadows and `UnrealBloomPass`.
2. **Audio Autoplay Policy**: Modern browsers require a user click/keypress (handled automatically when clicking `Enter Solaris Bay` or the canvas) to unlock Web Audio playback.
3. **Simplified Collision Primitives**: Static world collisions use a fast spatial-hash AABB + sloped ramp elevation system tuned for smooth 60 FPS arcade responsiveness rather than rigid-body mesh-vs-mesh deformation.
4. **No Interactive Interior Buildings Beyond Vega Bay Garage**: Vega Bay Garage features an open drive-in workshop bay; other buildings have detailed exteriors/facades without walkable indoor floorplans.

---

## Human Intervention & Cost Log

- **Additional Financial Cost**: **R\$ 0,00** (100% free open-source toolchain and original assets).
- **Human Intervention Time**: **0 minutes** during the entire autonomous design, asset pipeline creation, development, QA testing, optimization, and delivery process.
