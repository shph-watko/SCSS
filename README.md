# SCSS — PNRU Lost & Found

Source repository for the PNRU Lost & Found web application.

## Tech stack
- React 19 + TypeScript + Vite
- Firebase Authentication and Firestore
- Cloudflare Workers deployment

## Configuration
- Configure the Gemini API key as a Cloudflare Worker secret named `GEMINI_API_KEY`.
- Firebase client settings are in `firebase-applet-config.json`; restrict Firebase Auth authorized domains to the intended production domains.

## Local development
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
```

Deployment configuration and the Worker entrypoint are in `wrangler.jsonc` and `worker.ts`.
