# Security Policy

## Supported Versions

**Imprints** is a local-first static web application built with React, Vite, WebGL2, and MapLibre GL, and deployed via GitHub Pages. Security fixes and dependency updates are maintained on the `main` branch.

| Version / Branch | Supported | Deployment Target |
| ---------------- | --------- | ----------------- |
| `v1.0.x` / `main` | Yes | [kaushalboii.github.io/imprints](https://kaushalboii.github.io/imprints/) |
| Older pre-release snapshots | No | — |

---

## Privacy & Security Architecture

Imprints is designed as a **100% client-side, local-first private memories vault** with minimal external exposure:

- **On-Device Storage (`IndexedDB` & `localStorage`)**: Uploaded photos, thumbnails, extracted palettes, and memory metadata are stored locally in the browser's IndexedDB (`imprints_private_vault`). Theme preferences and optional lock state remain in `localStorage`. No backend database or remote image hosting is used.
- **Zero Telemetry or External CDNs**: No analytics trackers, third-party ad scripts, or external font/map-tile CDNs are loaded at runtime. Typography (`GeistSans`, `GeistMono` WOFF2) and the world landmass GeoJSON (`src/data/worldLand.js`) are bundled locally.
- **Client-Side EXIF & GPS Parsing**: JPEG metadata (`DateTimeOriginal`, camera make/model, lens, exposure, GPS coordinates, and elevation) is parsed strictly in browser memory via [`src/utils/exifParser.js`](src/utils/exifParser.js) without uploading files to any server.
- **Optional Passcode Lock Scope**: The optional 4+ character passcode lock in [`src/services/memoryStore.js`](src/services/memoryStore.js) uses salted SHA-256 (`crypto.subtle.digest`) to gate UI access on the local browser. It is an application-level privacy lock — it does **not** perform cryptographic encryption-at-rest of IndexedDB records or exported JSON vault backups (`Export JSON`). Treat exported JSON backups and shared browser profiles accordingly.
- **Build & CI Least-Privilege**: The GitHub Pages deployment workflow ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)) restricts `GITHUB_TOKEN` permissions to `contents: read`, `pages: write`, and `id-token: write`.

---

## Reporting a Vulnerability

If you identify a security vulnerability — such as an XSS vector in metadata/EXIF handling, a dependency CVE, or an unsafe workflow permission — please report it responsibly **before** opening a public issue:

- **Primary Contact**: [kaushalmaranm@gmail.com](mailto:kaushalmaranm@gmail.com)
- **GitHub**: [@kaushalboii](https://github.com/kaushalboii)

### What to Include

1. A clear description of the vulnerability and affected files/dependencies.
2. Reproduction steps or a minimal proof of concept.
3. Suggested mitigation or patch details, if available.

### Response Timeline

| Stage | Target SLA |
| ----- | ---------- |
| Initial acknowledgement | Within 48 hours |
| Triage & severity assessment | Within 5 business days |
| Fix, release tag & Pages redeploy | Prioritized upon verification |

---

## Dependency & Build Hygiene

Before cutting a release or merging dependency updates, verify:

```bash
npm audit
npm run build
```

Pull requests that introduce unnecessary runtime dependencies, external telemetry, or elevated GitHub Actions permissions will not be accepted.
