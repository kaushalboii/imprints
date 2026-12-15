<div align="center">
  <a href="https://kaushalboii.github.io/imprints/">
    <img src="public/favicon.svg" alt="Imprints Favicon" width="84" height="84" />
  </a>

  <h1>Imprints</h1>

  <p>
    <strong>Private Visual Archive &amp; Memories Vault by M Kaushal Maran</strong><br />
    <em>100% local-first photo journal across three interactive spaces: 3D WebGL Flow, Filterable Editorial Grid, and 3D Globe Map.</em>
  </p>

  <p>
    <a href="https://kaushalboii.github.io/imprints/">
      <img src="https://img.shields.io/badge/Live%20Vault-kaushalboii.github.io%2Fimprints-ed8008?style=for-the-badge&logo=githubpages&logoColor=ffffff" alt="Live Site on GitHub Pages" />
    </a>
    <a href="https://github.com/kaushalboii/imprints/releases">
      <img src="https://img.shields.io/badge/Release-v1.0.0-1a1a1b?style=for-the-badge&logo=github" alt="Latest Release v1.0.0" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-00a16c?style=for-the-badge" alt="MIT License" />
    </a>
    <a href="SECURITY.md">
      <img src="https://img.shields.io/badge/Security-Policy-0078c2?style=for-the-badge" alt="Security Policy" />
    </a>
  </p>
</div>

---

## Overview

**Imprints** is a private, local-first photography and memory archive built for personal storytelling without external servers, tracking, or image CDNs. Drop your photos into the vault to automatically extract JPEG EXIF & GPS tags, generate quantized color palettes, attach private notes, and explore your memories across three distinct visual modes.

On first visit, Imprints seeds 10 atmospheric canvas-generated film samples (which can be cleared or restored anytime from the drawer).

---

## Features & Spaces

### 1. Three Interactive Views
- **Flow (`#/`)** — Custom WebGL2 renderer (`src/components/ShotFlow.jsx`) with smooth morphing transitions across four spatial layouts:
  - **Reel**: Curved cylindrical spiral with velocity-reactive edge smear.
  - **Wall**: Infinite drifting 3D parallax field.
  - **Trail**: Lissajous curve flight path (`sampleCurve`) with focal magnification.
  - **Drift**: Depth-sorted floating cloud.
- **Grid (`#/grid`)** — Editorial 4-column responsive gallery (`src/components/ShotGrid.jsx`, `src/components/ShotCard.jsx`) with quantized 5-color pixelated canvas reveal placeholders, live rolling memory count, multi-facet filtering (**Camera**, **Lens**, **Year**, **Place**) with live match counts, disabled zero-match combinations, and a compact accordion filter drawer on mobile (`<= 480px`).
- **Map (`#/map`)** — Offline-capable interactive **MapLibre GL** 3D globe (`src/components/ShotMap.jsx`, `src/components/MapView.jsx`) powered by bundled world landmass GeoJSON (`src/data/worldLand.js`), featuring glowing location pins and hover thumbnail previews.

### 2. Private Vault & Memory Inspector
- **Local-First IndexedDB Storage (`src/services/memoryStore.js`)**: Stores images, thumbnails, palettes, and metadata strictly on-device.
- **Drag-and-Drop Upload + EXIF Extraction (`src/components/UploadModal.jsx`, `src/utils/exifParser.js`, `src/utils/photoTools.js`)**: Zero-dependency binary TIFF/IFD0/ExifIFD/GPSInfo parser extracts capture date, camera, lens, focal length, aperture, shutter speed, ISO, GPS latitude/longitude, and altitude, while compressing WebP/JPEG variants and extracting a 5-color median-cut palette.
- **FLIP Memory Viewer (`src/components/ShotViewer.jsx`)**: Smooth transform transition from Flow/Grid cards into full detail view with Prev/Next navigation, EXIF telemetry rows, circular 3D mini-globe pin, inline metadata & private note editing, and two-step delete confirmation.
- **Backup & Portability**: One-click **Export JSON** and **Import JSON** vault backups inside the top-left **Imprints** drawer.
- **Optional Passcode Lock (`src/components/VaultLockOverlay.jsx`)**: Optional 4+ character passcode using Web Crypto salted SHA-256 to lock the local vault UI on demand.
- **Themes & Shortcuts**: Dark / Light theme switcher (`T`), About & Vault drawer (`I`), Quick Upload (`U`), Viewer navigation (`←` / `→`), and `Esc` to close overlays.

---

## Tech Stack

| Layer | Technology |
| ----- | ---------- |
| UI Framework | React 19 (`react`, `react-dom`) |
| Build Tool | Vite 6 (`@vitejs/plugin-react`) |
| 3D Canvas | Custom WebGL2 / GLSL ES 3.00 shaders |
| Globe & Mini-Maps | MapLibre GL 5 (`maplibre-gl`) + local GeoJSON |
| Persistence | Browser IndexedDB + `localStorage` + Web Crypto SHA-256 |
| Typography | Self-hosted `GeistSans` & `GeistMono` (WOFF2) |

---

## Project Structure

```text
imprints/
├── .github/workflows/
│   └── deploy.yml                # GitHub Pages CI/CD build & deploy workflow
├── public/
│   └── favicon.svg               # Imprints SVG icon & Apple touch icon
├── src/
│   ├── assets/fonts/             # GeistSans.woff2 & GeistMono.woff2
│   ├── components/
│   │   ├── ButtonCustom.jsx      # Gooey pill button with rolling label animation
│   │   ├── Cover.jsx             # Initial reveal curtain & rolling percentage counter
│   │   ├── HugeWord.jsx          # Vector wordmark renderer
│   │   ├── MapView.jsx           # MapLibre GL 3D globe & marker preview wrapper
│   │   ├── RollingNumber.jsx     # Rolling numeric counter
│   │   ├── ShotCard.jsx          # Grid card with 5-color pixel dissolve reveal
│   │   ├── ShotChrome.jsx        # Top bar, About/Vault drawer, view & theme switches
│   │   ├── ShotFlow.jsx          # WebGL2 3D space (Reel, Wall, Trail, Drift)
│   │   ├── ShotGrid.jsx          # Filterable gallery & mobile accordion filter menu
│   │   ├── ShotMap.jsx           # Fullscreen globe view for geotagged memories
│   │   ├── ShotViewer.jsx        # Fullscreen memory inspector, editor & mini-globe
│   │   ├── UploadModal.jsx       # Multi-photo dropzone, EXIF preview & presets
│   │   └── VaultLockOverlay.jsx  # Optional passcode lock screen
│   ├── data/
│   │   ├── wordmarks.json        # Vector glyph paths for Imprints wordmark
│   │   └── worldLand.js          # Embedded GeoJSON landmass geometry
│   ├── services/
│   │   └── memoryStore.js        # IndexedDB vault, backup export/import & lock API
│   ├── styles/
│   │   └── nero.css              # Design tokens, dark/light themes & layout styles
│   ├── utils/
│   │   ├── exifParser.js         # Zero-dependency JPEG EXIF/GPS binary parser
│   │   ├── formatters.js         # Date, DMS coordinate & filter helpers
│   │   └── photoTools.js         # Median-cut palette extractor & seed canvas art
│   ├── App.jsx
│   └── main.jsx
├── index.html
├── vite.config.js
├── LICENSE
├── SECURITY.md
└── README.md
```

---

## Local Development

```bash
git clone https://github.com/kaushalboii/imprints.git
cd imprints
npm install
npm run dev
```

Build and preview the production bundle locally:

```bash
npm run build
npm run preview
```

---

## Deployment

Pushing to `main` automatically runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), builds `dist/` with `base: './'`, adds `.nojekyll`, and deploys to **GitHub Pages** at:

**https://kaushalboii.github.io/imprints/**

> **Note**: This repository uses Git's `sha256` object format (`extensions.objectformat = sha256`), so the workflow clones via `git clone --depth=1 --branch main` for full SHA-256 compatibility.

---

## Security, Rights & License

- **Security Policy**: See [`SECURITY.md`](SECURITY.md) for privacy architecture details, passcode threat-model scope, and vulnerability reporting (`kaushalmaranm@gmail.com`).
- **License & Rights**: Copyright © 2026 **M Kaushal Maran (CodeWithKaushal)**. All rights under the software license are governed by the **MIT License** — see [`LICENSE`](LICENSE) for full terms.
