# Security Policy

## Supported Versions

**Imprints** is a static React + Vite + WebGL2 + MapLibre GL frontend deployed on GitHub Pages, paired with an optional self-hosted Node.js private vault server. Security updates are maintained on the `main` branch and automatically released on every push.

| Version / Branch | Supported | Deployment Target |
| ---------------- | --------- | ----------------- |
| `main` (latest release) | Yes | [kaushalboii.github.io/imprints](https://kaushalboii.github.io/imprints/) |
| Historical tags | No | — |

---

## Privacy & Security Architecture

- **Zero Secrets in Public Repository or Bundle**: No vault passwords, master Bearer tokens, API keys, or private photos are ever committed to this repository or bundled into the client build. Production builds disable source maps (`sourcemap: false`) and strip `console` / `debugger` calls.
- **Public Default Sample Mode**: By default on every new browser session, Imprints displays only the 10 built-in canvas-generated sample cards (`sessionStorage` holds active unlock state only until the tab closes or **Lock Vault** is clicked).
- **Scrypt Password Verification & HMAC Session Tokens**:
  - The self-hosted vault server (`server/imprints-vault-server.mjs`) stores passwords as salted `crypto.scryptSync` hashes (`0600` file permissions, timing-safe comparison via `crypto.timingSafeEqual`).
  - `POST /api/unlock` is rate-limited per client IP against brute-force attempts and issues short-lived **HMAC-SHA256 signed session tokens** (6-hour TTL) — never transmitting the master server key to the browser.
  - All `/api/*` and `/api/media/*` endpoints require valid Bearer token verification; unauthenticated `GET /health` returns only `{ ok: true }` with no internal paths or counts.
- **Zero Telemetry or External CDNs**: No analytics trackers or external font/map-tile CDNs are used. Typography (`GeistSans`, `GeistMono` WOFF2) and world landmass GeoJSON (`src/data/worldLand.js`) are self-hosted.
- **Client-Side EXIF Parsing**: JPEG EXIF/GPS metadata extraction runs locally in browser memory (`src/utils/exifParser.js`) prior to upload.
- **Least-Privilege CI/CD**: `.github/workflows/deploy.yml` restricts workflow permissions strictly to `contents: write`, `pages: write`, and `id-token: write`.

---

## Reporting a Vulnerability

If you discover a security vulnerability — such as an authentication bypass, XSS vector, dependency CVE, or workflow misconfiguration — please report it responsibly **before** opening a public issue:

- **Primary Contact**: [kaushalmaranm@gmail.com](mailto:kaushalmaranm@gmail.com)
- **GitHub**: [@kaushalboii](https://github.com/kaushalboii)

### Response Timeline

| Stage | Target SLA |
| ----- | ---------- |
| Initial acknowledgement | Within 48 hours |
| Triage & severity assessment | Within 5 business days |
| Fix, automated release & Pages redeploy | Prioritized upon verification |

---

## Dependency Hygiene

```bash
npm audit
npm run build
```
