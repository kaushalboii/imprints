<div align="center">
  <a href="https://kaushalboii.github.io/imprints/">
    <img src="public/favicon.svg" alt="Imprints Favicon" width="84" height="84" />
  </a>

  <h1>Imprints</h1>

  <p>
    <strong>Private Visual Archive &amp; Memories Vault by M Kaushal Maran</strong><br />
    <em>Server-backed personal photo journal with public sample preview and password-gated private sync across three spatial modes: 3D WebGL Flow, Filterable Editorial Grid, and 3D Globe Map.</em>
  </p>

  <p>
    <a href="https://kaushalboii.github.io/imprints/">
      <img src="https://img.shields.io/badge/Live%20Vault-kaushalboii.github.io%2Fimprints-ed8008?style=for-the-badge&logo=githubpages&logoColor=ffffff" alt="Live Site on GitHub Pages" />
    </a>
    <a href="https://github.com/kaushalboii/imprints/releases/latest">
      <img src="https://img.shields.io/badge/Latest-Release-1a1a1b?style=for-the-badge&logo=github" alt="Latest GitHub Release" />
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

## Preview

<table>
  <tr>
    <td width="50%" align="center">
      <strong>3D WebGL Flow — Reel Mode</strong><br />
      <img src="docs/readme/flow-reel.png" alt="Imprints 3D WebGL Flow Reel Mode" />
    </td>
    <td width="50%" align="center">
      <strong>3D WebGL Flow — Trail Mode</strong><br />
      <img src="docs/readme/flow-trail.png" alt="Imprints 3D WebGL Flow Trail Mode" />
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <strong>Interactive 3D Globe Map</strong><br />
      <img src="docs/readme/map.png" alt="Imprints 3D Vector Globe Map" />
    </td>
    <td width="50%" align="center">
      <strong>Filterable Editorial Grid</strong><br />
      <img src="docs/readme/grid.png" alt="Imprints Editorial Grid and Multi-Facet Filters" />
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <strong>Memory Inspector &amp; Mini-Globe</strong><br />
      <img src="docs/readme/viewer.png" alt="Imprints Memory Inspector with EXIF and Mini-Globe" />
    </td>
    <td width="50%" align="center">
      <strong>Password Unlock &amp; Request Access</strong><br />
      <img src="docs/readme/unlock.png" alt="Imprints Password Unlock and Access Request Modal" />
    </td>
  </tr>
</table>

---

## Features & Spaces

### 1. Three Interactive Spaces
- **Flow (`#/`)** — Custom WebGL2 / GLSL ES 3.00 renderer (`src/components/ShotFlow.jsx`) with smooth morphing transitions across **Reel** (curved spiral with velocity smear), **Wall** (infinite parallax field), **Trail** (Lissajous curve flight path), and **Drift** (depth-sorted cloud) — strictly 1:1 with your uploaded memories (zero duplicate cards).
- **Grid (`#/grid`)** — Editorial 4-column responsive gallery (`src/components/ShotGrid.jsx`, `src/components/ShotCard.jsx`) with quantized 5-color pixelated canvas reveal placeholders, rolling memory counter, multi-facet filters (**Camera**, **Lens**, **Year**, **Place**) with live counts, disabled zero-match combinations, and a compact mobile accordion filter menu.
- **Map (`#/map`)** — Interactive **MapLibre GL** 3D atmospheric globe (`src/components/ShotMap.jsx`, `src/components/MapView.jsx`) with full vector coastlines, country borders, labels, glowing memory pins, hover thumbnail previews, and offline GeoJSON fallback (`src/data/worldLand.js`).

### 2. Password-Gated Private Vault & Public Sample Mode
- **Default Sample Preview**: Opening the site without unlocking displays 10 canvas-rendered sample memories across Flow, Grid, and Map — zero private data is exposed.
- **Password Unlock From Any Device (`L`)**: Entering your vault password (`src/components/ServerConnectOverlay.jsx`) wakes your private backend if paused, verifies via salted `scrypt` + rate-limited `POST /api/unlock`, receives a short-lived **HMAC-SHA256 signed session token** stored in `sessionStorage` (cleared automatically on tab close or **Lock Vault**), and loads your private archive in memory.
- **Request Access & Multi-User Spaces**: Visitors without a GitHub account can click **Request Access** in the Unlock modal or Imprints drawer to email Kaushal directly (via server SMTP/Resend auto-email or 1-click email fallback). Approved users receive their own isolated server storage space (`--add-user`).
- **Auto-Geocoding + EXIF Extraction (`src/components/UploadModal.jsx`, `src/utils/exifParser.js`, `src/utils/geocode.js`, `src/utils/photoTools.js`)**: Zero-dependency binary JPEG EXIF/GPS parser extracts capture date, camera, lens, focal length, aperture, shutter speed, ISO, GPS coordinates, and elevation — and typing any place name (e.g. `Chennai`) automatically resolves latitude, longitude, and country without manual coordinate entry.
- **FLIP Memory Viewer (`src/components/ShotViewer.jsx`)**: Smooth transform transition with `← Prev` / `Next →` navigation, EXIF telemetry rows, circular 3D mini-globe pin, inline editing, and two-step delete confirmation.
- **Themes & Shortcuts**: Dark / Light theme switch (`T`), About & Vault drawer (`I`), Upload / Unlock (`U` / `L`), Viewer navigation (`←` / `→`), and `Esc` to close overlays.

---

## Tech Stack

| Layer | Technology |
| ----- | ---------- |
| UI Framework | React 19 (`react`, `react-dom`) |
| Build Tool | Vite 6 (`@vitejs/plugin-react`, `sourcemap: false`, minified production bundle) |
| 3D Canvas | Custom WebGL2 / GLSL ES 3.00 shaders |
| Globe & Mini-Maps | MapLibre GL 5 (`maplibre-gl`) + embedded GeoJSON |
| Vault Backend | Zero-dependency Node.js server (`server/imprints-vault-server.mjs`), `scrypt` password auth, HMAC session tokens |
| Typography | Self-hosted `GeistSans` & `GeistMono` (WOFF2) |

---

## Local Development

```bash
git clone https://github.com/kaushalboii/imprints.git
cd imprints
npm install
npm run dev
```

Build and preview locally:

```bash
npm run build
npm run preview
```

---

## Automated Deployment & Parallel Releases

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), building the production bundle once and running two jobs **in parallel**:
1. **`deploy`**: Publishes `dist/` to **GitHub Pages** (`https://kaushalboii.github.io/imprints/`).
2. **`release`**: Creates a tagged GitHub Release (`v1.0.<run_number>`) marked as latest with changelog details, SHA-256 checksum, and attached `dist` zip archive.

---

## Design Inspiration & Credits

- **Design Inspiration**: Visual layout grammar, spatial gallery interactions, and editorial typography pacing were inspired by [**Nero**](https://nero.lorenzobocchi.com/) by **Lorenzo Bocchi**.
- **Author & Implementation**: Independently built and extended for private memories vaulting, EXIF/GPS parsing, canvas sample art, password-gated server sync, and WebGL2 state persistence by **M Kaushal Maran (CodeWithKaushal)**.

---

## Security, Rights & License

- **Security Policy**: See [`SECURITY.md`](SECURITY.md) for privacy architecture, `scrypt` + HMAC session token details, and vulnerability reporting (`kaushalmaranm@gmail.com`).
- **License & Rights**: Copyright © 2026 **M Kaushal Maran (CodeWithKaushal)**. Released under the [**MIT License**](LICENSE).
