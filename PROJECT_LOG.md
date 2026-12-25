# Project log

## 2026-12-23

Built the first Gagcard Worker, D1 schema, Access-protected admin, recipient flow, and printable QR SVG and OpenSCAD card. Verified the reuse flow in local SQLite with a signed Access fixture, built the Worker with Wrangler's dry run, and exported both card colors using a dummy QR. GitHub publication and the live Cloudflare setup are pending repository access and a production hostname.

## 2026-12-25

Added a Workers Builds deployment path that follows the existing CodeNexus site's Git integration. Build settings generate the Wrangler configuration from dashboard variables. The encryption key stays in the Worker runtime secrets. GitHub publication and live setup are pending.

## 2026-12-25

Verified the CodeNexus Cloudflare zone and provisioned its Gagcard D1 database. Added an HTTPS password option for the admin after the account rejected creation of an Access application. Retained Access support for installations that can provision it.
