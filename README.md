# Living Scene · Rig Studio

Animate a picture (2D mesh warp) or a GLB model (3D bones) right on your phone. Inspired by MotionLeap.

**Open it:** https://capflyingfun.github.io/Living-Scene/
On iPhone: Share → **Add to Home Screen** → it opens full screen and works with no signal.

## What's inside
- **2D:** points with motions, ⚓ anchors, drawn areas (circle / oval / custom), stackable range channels, recorded paths, 📐 on-stage range handles, pinch-zoom, undo/redo
- **3D:** load `.glb` / `.gltf` (self-contained), pick bones, pose with a gizmo, bone motions, range channels with Min/Max, multi-select + stagger, poses, built-in clips, export/import JSON keyed by bone name
- **Shared:** whole-figure Actions, Moves Library, scenes/atmosphere, full-screen viewer
- **📤 Export:** GIF, MP4 video, sprite sheet (PNG + JSON), PNG frames (ZIP), PNG snapshot — transparent backgrounds, loop helper, fps/size/area, all offline
- **🪨 Textures** (v2.9, Local Texture Lab v0.4 built in): create seamless materials (10 presets, 8 patterns, seeds, layers) or convert photos (batch up to 10, seamless offset/mirror). PBR maps (Base, Height, Normal OpenGL/DirectX, Roughness, AO), 64 → 8192 px + custom, game LOD tiers, batch ZIP, Texture Library, Lab-compatible project files. Heavy math runs in a background worker. **Send to Animate** (optional, pick each time): 2D image, tiled 2D background, 3D floor, whole 3D model, or one tapped part

## Project layout (plain JS, no build step)
| Path | What it is |
|---|---|
| `index.html` | Page markup + the ordered list of scripts |
| `css/app.css` | All styles |
| `js/core.js` … `js/app.js` | 2D app + shared UI. Plain scripts sharing one global scope; **order in `index.html` matters** |
| `js/stage3d.js` | 3D stage (ES module, Three.js) |
| `js/pwa.js`, `sw.js`, `manifest.webmanifest`, `icons/` | Offline + install as an app |
| `js/export.js` | 📤 Export (frame-stepped rendering, compositing, GIF/MP4/sheet/ZIP) |
| `js/texture/` | 🪨 Textures: `tex-engine.js` (math, pixel-identical to the Lab), `tex-worker.js`, `tex-core.js`, `tex-store.js` (IndexedDB), `tex-ui.js`, `tex-export.js`, `tex-send.js` |
| `vendor/three/` | Three.js r164 (MIT) so 3D works offline |
| `vendor/gifenc/`, `vendor/mp4-muxer/` | GIF encoder and MP4 muxer (MIT) for offline exports |

## Releasing a new version
1. Bump the version in **`sw.js`** (`VERSION`) and **`js/core.js`** (`APP_VERSION`). The label in the app reads from `APP_VERSION`.
2. If you add a file, add it to `FILES` in `sw.js`.
3. Push to `main` (GitHub Pages: Deploy from branch → `main` / root). Open apps update themselves on next launch.
