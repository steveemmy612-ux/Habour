# HarbourStone — Netlify Deployment Guide

## 1. Prerequisites
- Node.js 20+ installed locally (or Netlify's default Node build image)
- A Netlify account (https://app.netlify.com)
- Your Firebase project (`firebase-applet-config.json` is already included with the client web config)

## 2. Quick Deploy to Netlify (Drag & Drop or Git)

### Option A — Deploy via Git (Recommended)
1. Unzip the downloaded `harbourstone-source.zip` archive.
2. Push the files to a GitHub / GitLab / Bitbucket repository.
3. In Netlify, click **Add new site → Import an existing project**.
4. Select your repository. Netlify will automatically read `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
5. Click **Deploy site**.

### Option B — Build Locally & Drag-and-Drop
1. Unzip `harbourstone-source.zip`.
2. Run:
   ```bash
   npm install
   npm run build
   ```
3. Drag the generated `dist/` folder onto https://app.netlify.com/drop.

## 3. Enable Google Sign-In on Your Netlify Domain (Required)
After Netlify gives you your live URL (for example `https://your-site-name.netlify.app`):
1. Open the [Firebase Console](https://console.firebase.google.com).
2. Select your project and go to **Authentication → Settings → Authorized domains**.
3. Click **Add domain** and add `your-site-name.netlify.app` (without `https://`).
4. Ensure your `firestore.rules` file is deployed to your Firebase project (`firebase deploy --only firestore:rules`).

## 4. Note About Server-Side AI & Spreadsheet Endpoints
HarbourStone's frontend, Firebase Auth, Firestore persistence, deterministic 13-rule Cost Verification Engine, Decimal.js Financial Calculation Engine, Discrepancy Investigation, Evidence Lineage, Dispute Workflow, Analytics, and Counterparty modules all run directly in the browser on Netlify.

The optional AI extraction, AI verification briefing, AI dispute drafting, and server-side Excel parsing routes live in `server.ts`:
- `POST /api/documents/parse-spreadsheet`
- `POST /api/ai/extract-document`
- `POST /api/ai/explain-verification`
- `POST /api/ai/dispute-draft`

Netlify static hosting does not run a persistent Express server (`server.ts`). To use those server-side Gemini routes in production, either:
- Host `server.ts` on a Node.js host (Cloud Run, Render, Railway, Fly.io) with `GEMINI_API_KEY` set in its environment variables, **or**
- Convert those four Express handlers in `server.ts` into Netlify Functions (`netlify/functions/*`) and configure `GEMINI_API_KEY` in Netlify Site Settings → Environment variables.

Never put `GEMINI_API_KEY` in `VITE_*` frontend variables.
