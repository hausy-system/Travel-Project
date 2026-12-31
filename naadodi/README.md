# Naadodi

Private Kerala travel journal prototype. Use Node 24 and run `npm ci`, then `npm run dev`. Run `npm test` to check the catalogue and images. Run `npm run build` and `npm start` to serve the static export locally.

The app uses Next.js App Router, TypeScript, Tailwind CSS and GSAP ScrollTrigger. Original illustrated landscapes represent categories. The 16 starter entries are examples for design review. Verify destination information and access before a public launch.

## Try it

Scroll through Vintage Kerala, choose companions and a mood, then pick a district on the map, filter the field guide, save a place, and open its visitor notes. Submit a discovery and use the demo review queue in the footer to approve it. Check the leaderboard, then reload in the same browser. The browser stores all changes under journal1. Review controls are intentionally available to anyone in this local demo.

## Production work remaining

Move mutations into authenticated Next.js server handlers and remove static export for server deployment. Connect Supabase Postgres and Auth with row-level permissions for contributors, public readers and moderators. Use private R2 uploads and publish only moderated images. Replace the demo queue with role-checked actions and add guest review abuse protection. Choose a code license and content contribution terms before releasing publicly. No keys or external databases are required for the preview.
Kerala outline extracted from @svg-maps/india 2.0.0 based on [MapSVG](https://mapsvg.com/maps/india), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Labels and markers are illustrative.
