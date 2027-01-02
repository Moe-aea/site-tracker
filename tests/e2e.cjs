// Run: npm run build, then node tests/e2e.cjs [output folder]
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp', T = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p === '/') p = '/index.html'; const f = path.join(root, 'dist', p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.setHeader('content-type', T[f.split('.').pop()]); r.end(fs.readFileSync(f)); });
const errs = [], ext = new Set(); let url, b;
const jpg = path.join(root, 'public/icon-512.png'), fresh = `${out}/fresh.png`;
async function flow(name, f) { // each flow has its own browser profile, so flows can run at the same time
  const ctx = await b.newContext({ ...devices['Pixel 7'], permissions: ['geolocation'], geolocation: { latitude: 25.3084, longitude: 51.3667, accuracy: 6 }, acceptDownloads: true }); ctx.setDefaultTimeout(6000);
  await ctx.route(/tile\.openstreetmap|arcgisonline/, r => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|status of 404/.test(m.text())) errs.push(name + ': ' + m.text()); }); p.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) ext.add(new URL(r.url()).host); });
  const btn = (n, exact = true) => p.getByRole('button', { name: n, exact }), shot = n => p.screenshot({ path: `${out}/${n}.png` });
  const find = async q => { await btn('Find item').click(); await p.getByLabel('Search items').fill(q); await p.locator('dialog button.item').first().click(); await p.waitForTimeout(600); };
  const choose = async (loc, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), loc.click()]); await fc.setFiles(file); };
  const step = m => console.log(`ok  [${name}] ${m}`);
  const nameItem = async () => { await find('SW-00003'); await btn('Use this as the name…').click(); await btn('Save').click(); await p.waitForTimeout(200); assert.equal(await p.locator('#sheet h2').innerText(), 'SW-MH-03'); };
  const addPhotoRecord = async () => { await choose(btn('Take photo'), fresh); await p.waitForSelector('text=GPS ± 6 m'); await p.getByLabel('Description').fill('E2E test record'); await p.getByLabel('Due date').fill('2020-01-01'); };
  const saved = async () => { await btn('Save record').click(); await p.waitForSelector('#sheet h2:text("R-0005 Obs")'); };
  try { await p.goto(url); if (name === 'items') await shot('1-welcome'); await btn('Try the sample project').click(); await p.waitForSelector('.pin'); await p.waitForTimeout(700); await f({ p, ctx, btn, shot, find, choose, step, nameItem, addPhotoRecord, saved }); }
  catch (e) { await shot('FAIL-' + name).catch(() => {}); throw new Error(`[${name}] ${e.stack}`); }
}
(async () => {
  fs.copyFileSync(jpg, fresh); await new Promise(k => srv.listen(0, k)); url = `http://localhost:${srv.address().port}/`; b = await chromium.launch();
  const res = await Promise.allSettled([
flow('items', async ({ p, ctx, btn, shot, find, choose, step, nameItem, addPhotoRecord, saved }) => {
  await shot('2-map');
  assert.equal(await p.locator('.pin').count(), 4); assert.equal(await p.locator('.pin.Overdue').count(), 1); step('sample loads; 4 pins, 1 overdue');
  await find('SW-MH-05'); let s = await p.locator('#sheet').innerText(); for (const x of ['SW-00005', 'SAMPLE-MIR-001', 'SAMPLE-SD-010', 'SAMPLE-INR-004', 'R-0002', '215180.000']) assert.ok(s.includes(x), x); await shot('3-item'); step('show related lists records and documents');
  await find('SW-MH-01'); assert.ok((await p.locator('#sheet').innerText()).includes('No records are linked to this item.')); step('states clearly when none are linked');
  await btn('Close').first().click(); await btn('Find item').click(); await p.getByLabel('Only items without a name').check(); await p.getByLabel('Search items').fill('SW_MH'); await p.locator('dialog button.item').first().click(); await p.waitForTimeout(500);
  s = await p.locator('#sheet').innerText(); assert.ok(s.includes('gives no name') && s.includes('“SW-MH-03”')); await shot('4-unnamed'); step('unnamed item flagged; nearby label only suggested');
  await btn('Use this as the name…').click(); await btn('Save').click(); await p.waitForTimeout(200); assert.equal(await p.locator('#sheet h2').innerText(), 'SW-MH-03'); step('name entered by user');
  // photo from selected item
  await addPhotoRecord();
  s = await p.locator('#sheet').innerText(); assert.ok(/SW-MH-03, SW-00003, Storm water, E 215090.000, N 395012.000/.test(s)); step('photo auto-fills item, discipline, coordinates and GPS');
  await btn('Adjust pin on map').click(); await p.waitForTimeout(400); await shot('5-adjust'); const box = await p.locator('#map').boundingBox(); await p.touchscreen.tap(box.x + box.width / 2 + 60, box.y + box.height / 2 - 60); await btn('Use this position').click();
  assert.equal(await p.getByLabel('Description').inputValue(), 'E2E test record'); await p.locator('#sheet').evaluate(e => e.scrollTo(0, 0)); await shot('6-form'); await btn('Save record').click(); await p.waitForSelector('#sheet h2:text("R-0005")'); assert.ok((await p.locator('#sheet').innerText()).includes('Overdue')); step('pin adjusted, record saved, overdue computed');
  await p.locator('#sheet img').click(); s = await p.locator('dialog').innerText(); for (const x of ['device clock', '25.3084000, 51.3667000 ± 6 m', 'GPS to pin', 'E 215090.000']) assert.ok(s.includes(x), x); await btn('Close').last().click();
  // gallery photo must not take current GPS
  await btn('Edit').click(); await choose(btn('Choose existing'), jpg); await p.waitForSelector('text=No GPS'); await btn('Save record').click(); await p.waitForSelector('#sheet h2:text("R-0005 Obs")'); step('existing photo is not given the current GPS');
  await btn('Close').first().click();
  // tap empty map
  await p.evaluate(() => 0); await p.touchscreen.tap(box.x + box.width - 14, box.y + box.height - 90); await p.waitForTimeout(400); step('tap on map gives: ' + await p.locator('#sheet h2').innerText()); await btn('Close').first().click();
}),
flow('layers', async ({ p, ctx, btn, shot, find, choose, step, nameItem, addPhotoRecord, saved }) => {
  // layers
  await btn('Layers').click(); await btn('Only this').nth(1).click(); await p.waitForTimeout(400); assert.equal(await p.locator('.pin').count(), 1); await shot('7-layers'); await btn('Show all').click(); await p.waitForTimeout(400); assert.equal(await p.locator('.pin').count(), 4); await btn('Close').first().click(); step('discipline switches filter layout and pins');
}),
flow('satellite', async ({ p, ctx, btn, shot, find, step }) => {
  const hits = []; await ctx.route(/arcgisonline/, r => { const u = r.request().url(); hits.push(u); if (/\/tile\/(1[89])\//.test(u)) return r.fulfill({ status: 404 }); r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#5b5140"/></svg>' }); });
  assert.equal(await btn('Satellite view').getAttribute('aria-pressed'), 'true'); await btn('Satellite view').click(); assert.equal(await btn('Satellite view').getAttribute('aria-pressed'), 'false'); await p.waitForTimeout(300); await btn('Satellite view').click(); await p.waitForTimeout(500); assert.ok(hits.length && hits.every(u => /\/tile\/\d+\/\d+\/\d+\?blankTile=false$/.test(u))); await find('GV-02'); assert.ok(hits.some(u => /tile\/19\//.test(u)) && hits.some(u => /tile\/17\//.test(u))); assert.ok(await p.locator('.leaflet-tile img').first().evaluate(i => i.naturalWidth > 0)); await shot('13-satellite');
  const href = await p.getByRole('link', { name: 'Open in Google Earth' }).getAttribute('href'); assert.ok(/^https:\/\/earth\.google\.com\/web\/search\/25\.30\d+,51\.36\d+$/.test(href), href);
  await p.reload(); await p.waitForSelector('.pin'); assert.equal(await btn('Satellite view').getAttribute('aria-pressed'), 'true'); step('satellite view draws, is remembered, and items link to Google Earth');
}),
flow('revision', async ({ p, ctx, btn, shot, find, choose, step, nameItem, addPhotoRecord, saved }) => {
  let s; await nameItem(); await addPhotoRecord(); await saved(); await btn('Close').first().click();
  // replace file
  await btn('Project').click(); await choose(btn('Replace file').first(), path.join(root, 'samples/SAMPLE-Storm-Water-RevB.dxf')); await p.waitForSelector('dialog');
  await p.getByLabel('Revision').fill('B'); await btn('Import').click(); await p.waitForSelector('#toast.bad'); step('import refused until coordinate system and units are chosen');
  await p.getByLabel('Coordinate system').selectOption('EPSG:32639'); await p.getByLabel('Drawing units').selectOption('1'); assert.ok((await p.locator('dialog').innerText()).includes('does not fall in Qatar')); await p.getByLabel('Coordinate system').selectOption('EPSG:2932'); await p.waitForTimeout(100); s = await p.locator('dialog').innerText(); assert.ok(s.includes('falls in Qatar')); await p.waitForTimeout(400); await shot('8-replace'); console.log('    ' + s.match(/Compared.*/)[0]);
  await btn('Import').click(); await p.waitForTimeout(700); assert.equal(await p.locator('.pin').count(), 5); await find('SW-MH-05'); s = await p.locator('#sheet').innerText(); assert.ok(s.includes('SW-00005') && s.includes('SAMPLE-MIR-001') && s.includes('215183.000')); await find('SW-MH-03'); assert.ok((await p.locator('#sheet').innerText()).includes('R-0005')); step('revision B keeps IDs, links, records and the user’s name');
}),
flow('data', async ({ p, ctx, btn, shot, find, choose, step, nameItem, addPhotoRecord, saved }) => {
  await nameItem(); await addPhotoRecord(); await saved(); await btn('Close').first().click();
  await btn('Records').click(); await shot('9-records');
  const save = async (b1, n) => { await btn(b1).click(); await p.waitForSelector('dialog:has-text("File ready")', { timeout: 30000 }); const [d] = await Promise.all([p.waitForEvent('download'), btn('Save file').click()]); await d.saveAs(`${out}/${n}`); };
  await save('Export to Excel', 'export.xlsx'); step('Excel exported'); await btn('Project').click(); await save('Back up everything', 'backup.zip'); step('backup made'); await p.waitForTimeout(300); await shot('10-project');
  await btn('Documents').click(); await shot('11-documents'); await btn('Project').click();
  await btn('Delete this project').click(); await btn('Delete project').click(); await p.waitForSelector('text=Try the sample project');
  fs.writeFileSync(`${out}/bad.zip`, 'nonsense'); await choose(btn('Restore a backup'), `${out}/bad.zip`); await p.waitForSelector('text=not a readable backup');
  await choose(btn('Restore a backup'), `${out}/backup.zip`); await btn('Replace and restore').click(); await p.waitForSelector('.pin', { state: 'attached' }); await btn('Map').click(); await p.waitForTimeout(500); assert.equal(await p.locator('.pin').count(), 5); await find('SW-MH-03'); await p.getByText('R-0005').click(); await p.waitForSelector('#sheet img'); assert.ok(await p.locator('#sheet img').first().evaluate(i => i.decode().then(() => i.naturalWidth > 0))); step('restore brings back records, names and photos; bad file rejected');
  // offline reload
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await ctx.setOffline(true); await p.reload(); await p.waitForSelector('.pin'); assert.equal(await p.locator('.pin').count(), 5); step('works offline after reload'); await ctx.setOffline(false);
}),
flow('stale', async ({ p, btn, shot, find, choose, step }) => {
  await p.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('site-tracker'); r.onsuccess = () => { const t = r.result.transaction(['geometry', 'disciplines'], 'readwrite'), g = t.objectStore('geometry'), d = t.objectStore('disciplines'); d.getAll().onsuccess = e => { const x = e.target.result.find(q => q.code === 'SW'); delete x.kinds; d.put(x); g.get(x.id).onsuccess = v => { const y = v.target.result; delete y.notes; delete y.reader; g.put(y); }; }; t.oncomplete = ok; t.onerror = no; }; }));
  await p.reload(); await p.waitForSelector('#tools .stale'); assert.equal(await p.locator('#tools .stale').count(), 1); await shot('15-stale'); await choose(p.locator('#tools').getByRole('button', { name: 'Choose the DXF file' }), path.join(root, 'samples/SAMPLE-Storm-Water-RevA.dxf')); await p.waitForSelector('dialog:has-text("falls in Qatar")'); await btn('Import').click(); await p.waitForSelector('dialog', { state: 'detached' });
  assert.equal(await p.locator('.stale').count(), 0); await find('SW-MH-05'); const s = await p.locator('#sheet').innerText(); assert.ok(s.includes('Manhole') && s.includes('SW-00005') && s.includes('R-0002')); step('a drawing stored by an old version is flagged, and re-reading it keeps IDs and records');
}),
flow('tap', async ({ p, btn, shot, find, step }) => {
  for (const n of ['SW-MH-01', 'SW-MH-06']) for (const out of [0, 1, 2]) {
    await find(n); const pink = p.locator('#map path[stroke="#e0148a"]').first(), size = async () => { const q = await pink.boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2]; };
    for (let i = 0; i < out; i++) { await p.evaluate(() => document.querySelector('.leaflet-control-zoom-out').click()); await p.waitForTimeout(400); } const [x, y] = await size(); await btn('Close').first().click(); await p.touchscreen.tap(x + 5, y + 4); await p.waitForTimeout(500);
    assert.equal(await p.locator('#sheet h2').innerText(), n, `${n} zoomed out ${out}`);
  } step('tapping a manhole where pipes meet opens the manhole');
}),
flow('logs', async ({ p, btn, shot, find, choose, step }) => {
  const X = require('exceljs'), wb = new X.Workbook(), w = wb.addWorksheet('NCR Log'); w.addRow(['SAMPLE NCR LOG']); w.addRow([]); w.addRow(['NCR No.', 'Description', 'Location', 'Date Issued', 'Due Date', 'Status', 'Issued To', 'Root cause']);
  [['T-NCR-1', 'Cover level wrong', 'SW-MH-05', '03/04/2025', '10/04/2025', 'Open', 'Sub A', 'Survey'], ['T-NCR-2', 'Benching cracked', 'MH-06', '04/04/2025', '', 'Closed Out', 'Sub A', ''], ['T-NCR-3', 'No location given', '', 'soon', '', 'Under review', 'Sub B', ''], ['', '', '', '', '', 'Open', '', '']].forEach(r => w.addRow(r)); await wb.xlsx.writeFile(`${out}/ncr.xlsx`);
  await btn('Records').click(); await choose(btn('Import log'), `${out}/ncr.xlsx`); await p.waitForSelector('dialog:has-text("What each status means")'); await shot('13-log-columns'); await btn('Check matches').click(); await p.waitForSelector('#toast.bad:has-text("how dates are written")');
  await p.getByLabel('Dates such as').selectOption('dmy'); await btn('Check matches').click(); await p.waitForSelector('#toast.bad:has-text("Open or Closed")'); await p.getByLabel('Status Under review').selectOption('Open'); step('log import asks for unclear dates and statuses');
  await btn('Check matches').click(); const v = p.locator('dialog.tall'); await v.waitFor(); let s = await v.innerText(); for (const x of ['3 rows will be imported', '1 row will be linked', '1 row left out', '“soon”', 'Need your choice (1)', 'The log says “MH-06”']) assert.ok(s.includes(x), x + '\n' + s); await p.waitForTimeout(3600); await shot('14-log-matches');
  await v.getByLabel('SW-MH-06').check(); assert.ok((await v.innerText()).includes('2 rows will be linked')); await btn('Import').click(); await p.waitForSelector('dialog', { state: 'detached' }); assert.equal(await p.locator('#view button.item').count(), 7); step('log rows imported, full number linked, partial number only after a tick');
  await p.getByText('Cover level wrong').click(); s = await p.locator('#sheet').innerText(); for (const x of ['Overdue', '03 Apr 2025', '10 Apr 2025', 'SW-MH-05', 'ncr.xlsx, row 4', 'Survey']) assert.ok(s.includes(x), x + '\n' + s); await btn('Close').first().click();
  await p.getByText('No location given').click(); assert.ok((await p.locator('#sheet').innerText()).includes('no pin on the map')); await btn('Edit').click(); await btn('Link an item…').click(); await p.getByLabel('Search items').fill('SW-MH-01'); await p.locator('dialog button.item').first().click(); await btn('Adjust pin on map').or(btn('Place pin on map')).waitFor(); await btn('Save record').click(); await p.waitForSelector('#sheet h2:text("R-0007")'); await btn('Close').first().click();
  await btn('Map').click(); await p.waitForTimeout(300); assert.equal(await p.locator('.pin').count(), 7); step('a record without a position gets its pin when an item is linked');
  await btn('Records').click(); await choose(btn('Import log'), `${out}/ncr.xlsx`); await p.getByLabel('Dates such as').selectOption('dmy'); await btn('Check matches').click(); await p.waitForSelector('text=3 rows already in the app'); await btn('Back').click(); await p.getByLabel('Entries already').selectOption('update'); await btn('Check matches').click(); await btn('Import').click(); await p.waitForSelector('dialog', { state: 'detached' }); assert.equal(await p.locator('#view button.item').count(), 7); step('importing the same log again makes no duplicates');
  fs.writeFileSync(`${out}/mir.csv`, 'MIR No,Rev,Material,Location,Date,Status\nT-MIR-1,0,Frames,SW-MH-05,2025-04-20,B\nT-MIR-1,0,Frames,SW-MH-06,2025-04-20,B\n'); await btn('Documents').click(); await choose(btn('Import log'), `${out}/mir.csv`); await btn('Check matches').click(); await p.waitForSelector('text=combined into one entry'); await btn('Import').click(); await p.waitForSelector('dialog', { state: 'detached' }); assert.ok((await p.locator('#view').innerText()).includes('2 linked items')); await p.reload(); await p.waitForSelector('.pin'); await find('SW-MH-05'); s = await p.locator('#sheet').innerText(); assert.ok(s.includes('T-MIR-1') && s.includes('T-NCR-1')); step('MIR log becomes documents linked to items, and is kept');
  await btn('Close').first().click(); await btn('Project').click(); await p.getByRole('listitem').filter({ hasText: 'mir.csv' }).getByRole('button').click(); await btn('Remove').last().click(); await p.waitForSelector('text=Import removed'); await btn('Documents').click(); assert.ok(!(await p.locator('#view').innerText()).includes('T-MIR-1')); step('an import can be removed');
}),
(async () => {
  const c2 = await b.newContext({ viewport: { width: 1280, height: 800 } }); await c2.route(/openstreetmap|arcgisonline/, r => r.abort()); const f = await c2.newPage(); f.on('pageerror', e => errs.push('file: ' + e.message)); c2.setDefaultTimeout(6000); await f.goto('file://' + root + '/dist/index.html'); await f.getByRole('button', { name: 'Try the sample project' }).click(); await f.waitForSelector('.pin'); await f.waitForTimeout(500); await f.locator('.pin.Overdue').click(); await f.waitForTimeout(400); await f.screenshot({ path: `${out}/12-desktop.png` }); await f.reload(); await f.waitForSelector('.pin'); console.log('ok  [disk] opens from disk on a computer and keeps data');
})()]);
  console.log('external hosts contacted:', [...ext]); console.log('page errors:', errs); await b.close(); srv.close();
  const bad = res.filter(r => r.status === 'rejected'); bad.forEach(r => console.error('FAIL', r.reason.message)); if (bad.length || errs.length || [...ext].sort().join() !== 'services.arcgisonline.com,tile.openstreetmap.org') process.exit(1); console.log('ALL FLOWS PASSED');
})();
