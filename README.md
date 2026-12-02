# Ohio Soil Mapper

Web app for soil scientists: import a soil report, place test holes, draw soil delineations and dimensions, and export soil map PDFs.

- `public/` — the site (index.html, service worker, icons, pdf.js)
- `wrangler.jsonc` — Cloudflare Workers settings; every push to `main` redeploys the site
