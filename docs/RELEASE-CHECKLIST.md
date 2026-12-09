# GhostCue release and selling checklist

Status key: DONE = in the code now. YOU = needs your account, money or a decision. LATER = worth doing after the first release.

## Product and code
- DONE Rename to GhostCue, credits and NOTICE (Apache 2.0 attribution to the original author)
- DONE Content-Security-Policy on every window, npm audit fixes, working code highlighting
- DONE System scan, hardware-based model recommendation, guided setup and API key help
- DONE Question-only voice answers with a configurable pause
- DONE Automatic updates from GitHub releases (installed builds only). Now from the private repo GhostCue-releases with a baked-in read-only token (npm run feed:build / feed:publish)
- DONE Unit tests (`npm test`)
- DONE Visual C++ runtime prompt in the Windows installer
- LATER Encrypt the saved API key with the OS keychain (Electron safeStorage)
- LATER Opt-in crash reporting
- LATER More tests: end-to-end audio test, installer test on a clean Windows VM

## Before you take money
- YOU Decide the model: paid license for the app with the user's own key, or a hosted plan where you run the AI key and bill a subscription (needs a backend, accounts, usage limits)
- YOU Pick the final name, check trademarks and a domain for GhostCue
- YOU Get a Windows code-signing certificate (removes the SmartScreen "unknown publisher" warning), then add it to the release workflow
- YOU Payment provider with tax handling (Lemon Squeezy or Paddle are the simplest)
- YOU Have a lawyer review docs/PRIVACY.md and docs/TERMS.md, and the "interview" positioning (cheating rules, payment processor and store policies)
- YOU Support email, a short FAQ, a refund policy
- LATER License keys and a trial period (after the model is chosen)

## Launch
- DONE Landing page draft in `webapp/` (real screenshots, no invented numbers or reviews)
- YOU Landing page: add the price once you decide it, a demo video, a custom domain, and host it (GitHub Pages, Vercel or Netlify)
- YOU Test the installer on clean machines: no Python, 8 GB RAM, AMD or Intel graphics only, offline
- YOU Create the read-only update token and put it in .feed.env (see AGENTS.md, Releasing)
- DONE Delivery is private: no public release, the site sends buyers to WhatsApp (+91 98521 04967) and the installer is sent by hand
