# Niket (निकेत) — apartment management platform

A web-first platform for self-managed residential associations (RWAs) in India. The first release focuses on resident complaints, maintenance, and a committee dashboard.

## What's in this repo

| Path | What it is |
|---|---|
| `docs/PRD.txt` | Product requirements document, v1.0 (3 Dec 2026) |
| `docs/dashboard-tabs-spec.md` | Spec for the committee dashboard: 9 tabs, what each owns, and the 17 connections between them |
| `design/prototype/` | Clickable design prototype: a landing page plus one page per dashboard tab |

## The prototype

- `Landing.dc.html` — a shelf of nine "vinyl cover" tiles, one per tab. Hovering a cover lifts it; clicking opens that tab.
- `Complaints`, `Maintenance`, `Vendors` (Vendors and staff), `Finance`, `Notices`, `Meetings`, `Documents`, `Residents`, `Settings` — one page per tab, each styled after its cover. Each page has the Niket logo, a link back to the shelf, previous/next track links, and in-content links to the tab that owns each record.
- `canvas.json` — the canvas layout: frame positions, order, and the launch screen.

The `.dc.html` files are Claude Design canvas artboards. They load a `support.js` runtime from the canvas and are not standalone web pages. Live preview: https://claude.ai/artifact/KE6gGwVDMPHLMZBEenVzZA

## Related

- Competitor analysis and feature roadmap (Claude Doc): https://claude.ai/artifact/YFUsv7Wzud1LiraAGqsVVE

## Release plan

- **MVP:** Complaints, Notices, Residents, Settings
- **Release 1.1:** Maintenance, Vendors and staff, Meetings, Documents
- **Release 1.2:** Finance
