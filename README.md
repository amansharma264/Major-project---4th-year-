# TRIPLE-SHIELD Vault — 3-Layer Password Security System

> **Major Project (4th Year):** AES-256 Cryptography (L1) + LSB Image Steganography (L2) + Ethereum Ledger (L3)

A Next.js security dashboard that encrypts password / secret payloads, hides the ciphertext invisibly inside a PNG carrier image, and anchors the resulting image hash on an Ethereum smart contract for tamper-evident verification.

Built with Next.js 16 (App Router), React 19, Tailwind CSS 4, `crypto-js`, `ethers` v6, and Solidity `^0.8.20`.

---

## Table of Contents

- [How It Works](#how-it-works)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [ESP32 Wi-Fi setup](#esp32-wi-fi-setup)
- [Smart Contract Setup (Layer 3)](#smart-contract-setup-layer-3)
- [Usage Guide](#usage-guide)
- [API Reference](#api-reference)
- [Security Model & Limitations](#security-model--limitations)
- [Roadmap / Known Gaps](#roadmap--known-gaps)
- [Disclaimer](#disclaimer)

---

## How It Works

```text
Password ──▶ [L1 AES-256 encrypt + SHA-256] ──▶ ciphertext
                                                  │
PNG carrier ──▶ [L2 LSB embed ciphertext + ||END||] ──▶ stego-image.png
                                                          │
                                            SHA-256(stego-image) ──▶ [L3 PasswordLedger.sol registerHash]
                                                                             │
Reverse: stego-image ──▶ LSB extract ──▶ ciphertext ──▶ AES decrypt ──▶ password
Audit:   SHA-256 hash ──▶ verifyHash() ──▶ exists / timestamp / owner
```

| Layer | Goal | Implementation |
|-------|------|----------------|
| **L1 Cryptography** | Confidentiality and payload authentication | Web Crypto AES-256-GCM, PBKDF2-SHA256, CryptoJS for legacy reads and SHA-256 |
| **L2 Steganography** | Covertness | Red-channel LSB embed/extract on `<canvas>` in `src/utils/stego.js`, `||END||` delimiter |
| **L3 Web3 Ledger** | Immutability / authenticity | `contracts/PasswordLedger.sol` (`registerHash` / `verifyHash`), `ethers` BrowserProvider + MetaMask in `src/utils/web3.js` |

---

## Features

- **Vault Store (Ingest & Embed)** — password strength meter, random key generator, PNG drag-and-drop carrier with dimension/size/capacity readout, one-click `encrypt → LSB-hide → SHA-256 hash` pipeline, stego-image download.
- **Vault Retrieve (Extract & Decrypt)** — upload stego-PNG, LSB-extract raw ciphertext, AES-decrypt with master key, show/reveal + copy.
- **Blockchain Audit** — paste a SHA-256 digest, check verified/unverified status, owner, timestamp, L1/L2 status cards. Connect MetaMask wallet from header; register hash on-chain and view tx hash.
- **Security Specs tab** — in-app L1/L2/L3 explainer cards.
- **Cyber UI** — dark Tailwind theme, glass cards, glow effects, scanlines, toasts, responsive 4-tab dashboard (`src/app/page.js`, `src/app/globals.css`, `src/app/layout.js`).

---

## Tech Stack

| Area | Details |
|------|---------|
| Framework | Next.js `16.3.0` (App Router), React `19.2.8`, `react-dom` |
| Styling | Tailwind CSS `^4` via `@tailwindcss/postcss`, Geist fonts via `next/font` |
| Crypto | `crypto-js@^4.2.0` (AES, SHA-256) |
| Web3 | `ethers@^6.17.0`, Solidity `^0.8.20`, MetaMask `window.ethereum` |
| Lint / Config | `eslint@^9` + `eslint-config-next`, `jsconfig.json` (`@/*` → `./src/*`), `next.config.mjs`, `postcss.config.mjs` |
| Unused / stub | `mongoose` import in `src/lib/db.js` (no `mongoose` in `package.json`, no `MONGODB_URI` wiring — dead code) |

Scripts (`package.json`):

```bash
npm run dev    # next dev
npm run build  # next build
npm run start  # next start
npm run lint   # eslint
```

---

## Project Structure

```text
.
├── contracts/
│   └── PasswordLedger.sol      # L3: mapping(hash → {imageHash, timestamp, owner}), registerHash, verifyHash, RecordAdded event
├── public/                     # Next.js static assets (file.svg, globe.svg, next.svg, vercel.svg, window.svg)
├── src/
│   ├── app/
│   │   ├── page.js             # 'use client' dashboard: ingest / extract / audit / specs tabs (~52 KB)
│   │   ├── layout.js           # Root layout, Geist fonts, metadata (TRIPLE-SHIELD title/description)
│   │   ├── globals.css         # Tailwind + cyber theme (glow, glass-card, scanlines, scrollbar)
│   │   ├── favicon.ico
│   │   └── api/vault/route.js  # POST {action:'hash', text} → {hash}; all other actions 400
│   ├── lib/
│   │   └── db.js               # STUB: mongoose VaultRecord {userAddress, imageHash, createdAt} — not connected
│   └── utils/
│       ├── crypto.js           # encryptData, decryptData, generateSHA256 (CryptoJS)
│       ├── stego.js            # textToBin/binToText, hideDataInCanvas, extractDataFromCanvas (red-channel LSB)
│       └── web3.js             # Sepolia deployment, registration and verification
├── package.json                # name: secure-password-system
├── next.config.mjs / jsconfig.json / postcss.config.mjs / eslint.config.mjs
└── README.md
```

---

## Vercel hybrid hosting

Local operation still uses localhost, LAN discovery and the paired board. The public production URL uses an independent device transport key, an owner gate, 3-minute pending logins, one-use tickets, one active owner session and shared Upstash Redis state. Only the configured production hostname accepts requests. Preview deployments are not login endpoints.

**Portable login:** Use the cloud password on any computer, then confirm on the paired ESP32. The old Windows clipboard helper is obsolete after password rotation. Browser records still require encrypted export/import when switching computers.

**Managed deployment:** Sign in to the Vercel CLI, keep `.vercel/project.json` and `.vercel/triple-shield.json`, and run `node scripts/deploy-cloud.mjs --managed`. To rotate the password, provide matching `NEW_CLOUD_PASSWORD` and `CONFIRM_CLOUD_PASSWORD` via a private environment (8–256 characters) and add `--change-password`. This publishes the current web files, invalidates sessions and checks the new login. The production integration supplies `KV_REST_API_URL` and `KV_REST_API_TOKEN` or the corresponding Upstash variables. `node scripts/check-hosted.mjs` checks the signed probe without granting a login. The direct token setup below is for a separate new deployment.

1. Keep `.env.local` and `DeviceSecrets.h` private on the provisioning computer. Back up `.tsbackup` records on localhost before switching browser origins.
2. With Node 22.12+ and the checked-in web source, run `node scripts/deploy-cloud.mjs --check`. Provide `VERCEL_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (read/write) and a unique `VAULT_ACCESS_KEY` (20–256 characters) via private environment variables. If necessary supply `VERCEL_TEAM_ID`. Never use the keypad PIN or master password.
3. Run `node scripts/deploy-cloud.mjs`. It creates a Vercel project with production-only settings, a derived transport key and an scrypt owner verifier. Only tracked web files and the required build inputs are submitted. Keep the ignored `.vercel/triple-shield.json` link. Further deployments reuse that project and its existing settings with just `VERCEL_TOKEN`. Check status with `node scripts/deploy-cloud.mjs --status`. Deploying from this script does not connect Git for automatic updates.
4. Install firmware 4 with the existing local device secrets. In Chrome/Edge at the production address open Wi-Fi settings, connect USB, press A, refresh status, select **Use this cloud server**, supply the Wi-Fi credentials, test and save. Alternatively enter only the `project.vercel.app` hostname and port 443 in the hotspot portal. HTTPS requires DNS, NTP and a trusted certificate. Cloud mode never falls back to LAN discovery. To switch back select a LAN IP and port or leave the host blank for local discovery. Saving an SSID replaces that network's previous endpoint.
5. Enter the cloud access key and then confirm with the board's PIN and #, or use USB login. Firmware 4.1 sends signed, timestamped counts (0–4) over HTTPS for masked feedback. Only the pending owner sees the count. Fast presses can combine into one update. Press * to clear. Digits and Wi-Fi names stay on the board. The board normally sends a heartbeat every 30 seconds (up to 50 during entry); the dashboard considers it offline after 75 seconds. Disconnect locking is optional. Production functions and Redis commands are metered; monitor provider quotas. Local and cloud sessions are independent, including emergency locks.

**Optional Supabase:** To replace the cloud access key with an existing Supabase account, set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `VAULT_OWNER_ID` (the single allowed user UUID) in production and redeploy. Create a **private** Storage bucket named `vault-backups`. Restrict select/insert/update on `storage.objects` to authenticated users where `bucket_id = 'vault-backups' and name = (auth.uid()::text || '/credentials.tsbackup')`. Do not use service-role keys. Only password-manager ciphertext goes into storage, on explicit upload. Restore with the original vault password. Sign in again if the Supabase token expires. Without this integration, backups stay manual.

## ESP32 Wi-Fi setup

Use the existing keypad and OLED. **One firmware update is required** before the device understands setup commands. Configuration does not change the vault PIN or the encryption format.

1. For a new installation, supply a four-digit `VAULT_INITIAL_PIN` through a private process environment and run `node scripts/setup-device.mjs` from the project root. This generates `.env.local` and `firmware/ESP32_Vault/DeviceSecrets.h`. Keep both private and backed up together. The setup script does not replace an existing header. Existing v1 Wi-Fi profiles are read automatically. No network is joined until a profile exists.
2. With PlatformIO installed, run `pio run -d firmware` from this project to compile for `esp32dev`. To flash, confirm the board's port, close the serial monitor and run `pio run -d firmware -t upload --upload-port COM3` (replace `COM3` if different). Alternatively open `firmware/ESP32_Vault/ESP32_Vault.ino` in Arduino IDE with the ESP32 core, ArduinoJson 7 and the libraries in `firmware/platformio.ini`.
3. Run `npm run build` then `npm start` and open `http://localhost:3000` on the computer. The ESP32 needs a **LAN-accessible** HTTP server on a trusted network. Allow the port on the private network and avoid guest networks with client isolation. Production announces `_triple-vault._tcp` via mDNS unless `VAULT_DISCOVERY=off`. The ESP32 verifies discovered servers using its pairing key. Enter a private IPv4 address if multicast is blocked.

### Firmware 2.0 and sessions

- Save up to five profiles. Saving an existing SSID replaces it and prioritizes it at boot. If Wi-Fi is unavailable the board cycles through stored profiles. Leave the server IP blank for discovery. If the saved server stops replying the board retries discovery on heartbeats. **Saved networks** lets you forget one profile or reconnect. Network reset clears all profiles but leaves the PIN intact.
- **Wi-Fi settings → USB → Change keypad PIN** requires the current PIN and a different four-digit replacement, entered twice. Press **C** on the device within 15 seconds to confirm or **D** to cancel. PIN verification happens on the board for both online and offline use. The server receives a signed result rather than the PIN. The phone hotspot does not allow PIN changes.
- Only the most recently opened local browser profile waiting for a login can redeem the next ticket. Keep one local dashboard open. Sessions use a single Node process and expire on restart, after 24 hours, or after the selected idle period (default five minutes). The simulator is limited to local development; production requires hardware.
- During a v1 upgrade only, `VAULT_LEGACY_DEVICE=1` with the original `ESP32_DEVICE_TOKEN` and `VAULT_PIN` enables legacy requests. Remove these three settings and restart the server immediately after updating the board. Otherwise old requests remain accepted, even after an on-device PIN change.

### USB (desktop Chrome or Edge)

- Choose **Wi-Fi settings → Connect USB** on the login page or dashboard and select the ESP32 serial port. Opening the port can reboot the board; wait for the PIN screen.
- With no digits entered, press **A on the physical keypad**, then **Refresh status**. The virtual keypad cannot authorize setup.
- Scan or type the 2.4 GHz SSID. Enter the password (8–63 bytes; leave blank only for open networks). Use **Detect IP** on localhost or enter the computer's private IPv4 address and port. Choose the adapter reachable from the ESP32, not a VPN or loopback address.
- **Test connection** checks Wi-Fi and the vault server, then reconnects to the old network. **Save & connect** repeats the checks and stores the profile on the ESP32 only after success. Click **Refresh status** for device IP and RSSI. Press **D** to resume PIN entry, then close the dialog.

### Phone or laptop (no USB)

Press **B** on the empty PIN screen. Join the temporary `Vault-…` hotspot with the random password on the OLED. Stay connected without internet. Open **http://192.168.4.1** and use the same scan, test and save controls. Enter the vault computer's address manually. If the hotspot switches channel when the ESP32 connects, rejoin it and refresh status before retrying. Press **D** to finish.

Both modes pause keypad login and ordinary heartbeats and close after five minutes. **Device controls → Reset network** removes the saved profile and reboots without joining any network. Wi-Fi credentials travel over USB or the password-protected local hotspot, not through the Next.js API. Saved credentials are in device NVS, not encrypted by this sketch. The server probe checks the shared device token; existing LAN traffic still uses HTTP.

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- A modern browser with Canvas support
- PNG carrier images (lossless — required for LSB)
- MetaMask (only for Layer 3 on-chain actions)

### Install & run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run build
npm run start
npm run lint
```

> Provision local settings before starting the server (see ESP32 Wi-Fi setup). Run `node --test tests/vault.test.mjs` with Node 22.12+ for the compatibility and security checks.

---

## Smart Contract Setup (Layer 3)

`contracts/PasswordLedger.sol`:

- `registerHash(string _imageHash)` — reverts if hash already registered; stores `block.timestamp` + `msg.sender`; emits `RecordAdded`.
- `verifyHash(string _imageHash)` — returns `(exists, timestamp, owner)`.

The hosted dashboard uses the shared [PasswordLedger on Ethereum Sepolia](https://sepolia.etherscan.io/address/0x93Fb361f91b9B1E28aF60fd305867F74DbcAC41e) (chain ID `11155111`). To use the same ledger on another deployment, set this public variable before building:

```dotenv
NEXT_PUBLIC_CONTRACT_ADDRESS=0x93Fb361f91b9B1E28aF60fd305867F74DbcAC41e
```

`npm run dev` and `npm run build` compile the checked-in Solidity contract using the pinned compiler. **Connect Wallet** requests Sepolia in MetaMask. The app checks the deployed runtime bytecode before using the ledger. If the variable is unset, **Blockchain audit → Set up ledger** lets you select an existing contract or deploy a new one with Sepolia test ETH. Manual selections and up to 30 transaction references are browser-local.

Registration publishes a digest and wallet address. Read-only verification needs no gas. The local comparison uses the session's latest generated PNG, not the ledger.

---

## Usage Guide

### Firmware 3 and web tools

- **USB login:** Use desktop Chrome/Edge at `http://localhost:3000` with the local server running. Select **Unlock via USB**, connect the serial port, press **A**, select **Continue on keypad**, then enter the PIN on the board and press **#** within 28 seconds. Press **D** to leave setup. The browser relays a signed challenge response; Wi-Fi is optional.
- **Emergency lock:** Hold **D** for 1.2 seconds on the normal PIN screen. Revocation happens when the signed heartbeat reaches the server. Offline requests remain pending in RAM until reconnection or reset. Overview offers an optional heartbeat timeout; leave this off for USB-only operation or extended setup. Refreshes and server restarts end sessions.
- **Board-bound files:** Choose **Require paired board** in Vault store or File security before encryption. Connect USB, press **A**, continue, and press **C** on the keypad to release a file-specific key, or **D** to reject. Exit setup with **D**. Repeat during recovery. Back up the original pairing key securely; the board and server share it. This protects against loss of the PNG alone, not a compromised computer or a previously captured file key. Unbound PNGs remain password-only.
- **File security:** Up to 20 files and 4 MiB total per `.tsvault` archive. Use an opaque PNG for optional embedding. The encoded archive must fit `floor(width × height / 8) − 7` bytes. Recover through **File security**, not text retrieval.
- **Password manager:** Create a separate vault password (minimum 12 characters), save credentials or notes, and export `.tsbackup` before clearing site data. Encrypted data belongs to this browser profile and origin. Restore with the same password. Leaving the page closes the credential vault. Clipboard clearing in Overview requires a focused tab and existing read permission.
- **Steganography lab:** Load same-size original and output PNGs. Compare RGB changes, red-channel bit planes and histograms. The JSON report includes MSE, PSNR, tile-averaged luminance SSIM and timing data. RGB comparison ignores alpha. The latest session timings may come from other images.
- **Security center:** Signal samples and browser actions are session-local. The server keeps up to 100 hardware events in memory. Export JSON before restart. This is an activity log, not a tamper-proof ledger.
- **Tools / Ctrl+K:** Switch pages or themes and open presentation mode. Install from the browser's app menu on localhost or HTTPS. After the first online visit in production, offline navigation offers a password generator and capacity calculator. Authentication and saved vault access still require the local service.
- **Tests:** `node --test tests/*.test.mjs` on Node 22.12+.

### 1. Vault Store (Ingest & Embed)

1. Enter **Secret Password / Data Payload** (strength meter: Weak / Medium / Military-Grade).
2. Enter **AES Master Passphrase** or click **Generate Secure Key** (24-char).
3. Drag-and-drop / browse a **PNG** carrier. Check `Dim`, `Size`, `Cap` (capacity = `floor(width*height/8)` bytes).
4. Click **EXECUTE 3-LAYER SECURITY EMBEDDING**.
5. Outputs: L1 AES ciphertext (+Copy), SHA-256 digest (+Copy), L2 stego-image preview (+Download `stego-vault-image.png`).
6. Optional L3: **Connect Web3 Wallet** → **Register Hash on Smart Contract** → tx hash displayed.

Fails with a toast if any of password/key/image is missing, or if `binaryPayload.length > pixels` (“Image too small”).

### 2. Vault Retrieve (Extract & Decrypt)

1. Upload the stego-PNG → auto LSB-extract shows **Raw LSB Extracted Ciphertext**.
2. Enter the same **AES Master Secret Key**.
3. Click **DECRYPT EXTRACTED PAYLOAD** → recovered secret (Reveal/Hide + Copy) or `Invalid Master Key` error.

### 3. Blockchain Audit

Choose a PNG or paste its SHA-256 digest and select **Verify on Sepolia**. A hit shows the registering address and block timestamp. Absence alone cannot distinguish editing from non-registration.

### 4. Security Specs

Static reference cards for L1 (confidentiality), L2 (stealth), L3 (immutability).

---

## API Reference

### `POST /api/vault/route.js`

| Body | Response |
|------|----------|
| `{ "action": "hash", "text": "<string>" }` | `{ "success": true, "hash": "<sha256-hex>" }` |
| anything else | `{ "success": false, "error": "Invalid Action" }` (400) |

Note: the UI hashes client-side via `generateSHA256()`; this route is currently unused by the frontend.

### `src/utils/crypto.js`

- `await encryptData(secretText, secretKey)` → `TS2:` authenticated ciphertext.
- `decryptData(cipherText, secretKey)` → UTF-8 plaintext or `""`/`null` on wrong key.
- `generateSHA256(data)` → hex digest.

### `src/utils/stego.js`

- `hideDataInCanvas(canvas, secretText)` — appends `||END||`, converts to binary, writes 1 bit per pixel into red-channel LSB (`data[i*4]`); returns `canvas.toDataURL()`. Throws if payload exceeds capacity.
- `extractDataFromCanvas(canvas)` — reads red-channel LSBs, reconstructs bytes, returns text before `||END||` or `""`.

### `src/utils/web3.js`

- `connectWallet()` → `{ provider, signer }` via `ethers.BrowserProvider(window.ethereum)`; throws if MetaMask missing.
- `storeHashOnBlockchain(imageHash)` → sends `registerHash`, awaits confirmation, returns `tx.hash`.

---

## Security Model & Limitations

Be precise about what this demo does **not** provide:

- **File compatibility:** New `TS2:` payloads use AES-256-GCM with a random 12-byte IV and PBKDF2-SHA256 (600,000 iterations, random 16-byte salt). Legacy CryptoJS files remain readable without authentication guarantees. Older dashboards cannot read new files. Keep the master key separately; there is no key recovery.
- **Fragile LSB channel:** only the red channel LSB is used (1 bit/px, ~12.5% byte efficiency). Any PNG recompression, resize, or format conversion (notably JPEG) destroys the payload. `||END||` is a plaintext sentinel, not authenticated framing.
- **Hash target:** `SHA-256(stegoDataUrl)` hashes the base64 data-URL string, not raw pixel bytes — re-exporting the same pixels via a different encoder changes the hash.
- **Ledger scope:** verification is specific to the selected Sepolia deployment. Registration does not prove who authored an image.
- **Storage:** the server does not back up encrypted browser records. Session drafts are cleared when locked.
- **Client-side only:** keys, plaintext, and ciphertext all exist in browser memory/DOM. Do not use for real credentials without adding secure key management, auth, transport security, and a real audit backend.

---

## Roadmap / Known Gaps

- [x] Read `verifyHash()` and support wallet deployment and configuration.
- [ ] Decide on `src/lib/db.js`: either add `mongoose` + `MONGODB_URI` and wire records to an API route, or delete it.
- [ ] Capacity check before encrypt (currently after), JPEG rejection hardening, multi-channel / randomized LSB option.
- [ ] Replace `||END||` with length-prefixed + HMAC-authenticated framing.
- [x] Use PBKDF2 and AES-GCM for new files.
- [x] Keep confirmed transaction links and support Sepolia network checks.
- [ ] Tests (unit for crypto/stego, contract tests) and CI lint/build.

---
