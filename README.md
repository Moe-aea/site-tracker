# Site Tracker (Stage 1)

Personal site observation, NCR and document tracking on CAD layouts. Single user. All data stays in the browser on the device.

- `dist/index.html` is the whole app in one file. It opens directly in Chrome or Edge on a computer.
- To install it on a phone, all files in `dist/` must be served from an https address. They contain app code and the fictional sample only, no project data.
- Data belongs to the browser and address where it was entered. Use Backup and Restore to move it. Restore replaces, it does not merge.

## Commands
- `npm install`, then `npm run build` and `npm test`
- `node tests/e2e.cjs <output folder>` runs the browser tests (needs Playwright; build first)
- `python3 samples/make_samples.py` recreates the sample drawings (needs ezdxf)

## DXF support
- ASCII DXF, model space. Shown: lines, polylines, arcs, circles, ellipses, splines, solids, points, blocks with attributes, text.
- Hatches are items too (often manholes). Leaders are drawn but not selectable. Multileaders, dimensions and unbound XREFs are not shown and are counted on import.
- A name comes from a block attribute such as NAME, ID, TAG, NO or MH-NO. A separate number label inserted at the same coordinates names the symbol there.
- Texts along a pipe (LINE name, size and material, L= length, trench, force main) are tied to it. A written length equal to the drawn length decides which pipe; anything unclear is left out. Line names are never inferred.
- Pipes without a name are described by the named structures within 1.2 m of their ends.
- Layer meanings are suggested on import and confirmed by the user.
- Item IDs carry over to a revised file by unique name, then by same place and shape, then by same CAD handle nearby. Anything else is reported, never guessed.

## Log import
Excel (.xlsx) or CSV. The user confirms the columns, the meaning of each status and unclear date formats. A row is linked by itself only when its full number is on exactly one item; anything else is offered as a choice. Unused columns are kept with the entry.

## Coordinate systems
QND95 / Qatar National Grid (EPSG:2932), Qatar 1974 / Qatar National Grid (EPSG:28600) and UTM 39N (EPSG:32639), with EPSG-published datum shifts. Must be chosen for each file at import.

## Hosting
GitHub Pages serves the `docs/` folder of `main`. After a change: `npm run build`, copy `dist/` over `docs/`, commit and push. Never commit project drawings, exports or backups: this repository is public.

## Base maps
Satellite pictures come from Esri World Imagery and streets from OpenStreetMap, both without a key. The visible map area is requested from that service; no project data is sent. Google satellite tiles are not used: they need a Google billing account and may not be stored offline.
