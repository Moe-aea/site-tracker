import ExcelJS from 'exceljs/dist/exceljs.min.js';
const day = s => s ? new Date(s + 'T00:00:00Z') : null, local = s => { if (!s) return null; if (s.length === 10) return day(s); const d = new Date(s); return new Date(d - d.getTimezoneOffset() * 60000); };
export async function buildXlsx({ project, crsName, records, documents, items }) {
  const wb = new ExcelJS.Workbook(); wb.created = new Date();
  const sheet = (name, cols, rows) => {
    const s = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0, paperSize: 9 } });
    s.columns = cols.map(([header, key, width, numFmt]) => ({ header, key, width, style: { numFmt: numFmt || 'General', alignment: { vertical: 'top', wrapText: width >= 24 } } }));
    rows.forEach(r => s.addRow(r)); const r = s.getRow(1); r.height = 30;
    r.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B4EA2' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    s.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: cols.length } }; return s;
  };
  const D = 'dd-mmm-yyyy', T = 'dd-mmm-yyyy hh:mm', M = '0.000', G = '0.0000000';
  const rs = sheet('Records', [['No.', 'no', 10], ['Type', 'type', 13], ['Reference no.', 'ref', 18], ['Status', 'st', 10], ['Discipline', 'disc', 18], ['Description', 'desc', 48], ['Responsible party', 'party', 22], ['Due date', 'due', 13, D], ['Created', 'created', 18, T], ['Closed', 'closed', 18, T], ['Closing remarks', 'remarks', 34], ['Item IDs', 'ids', 18], ['Item names', 'names', 26], ['Pin easting', 'e', 14, M], ['Pin northing', 'n', 14, M], ['Pin latitude', 'lat', 13, G], ['Pin longitude', 'lng', 13, G], ['Photos', 'ph', 9]],
    records.map(r => ({ ...r, due: day(r.due), created: local(r.created), closed: local(r.closed) })));
  records.forEach((r, i) => { const c = { Overdue: 'FFF9D2CF', Closed: 'FFD3EBDA', Open: 'FFFCE9BE' }[r.st]; rs.getCell(i + 2, 4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c } }; });
  sheet('Photos', [['Record no.', 'rec', 11], ['Photo', 'name', 28], ['Date and time', 'at', 18, T], ['Time source', 'src', 16], ['Item ID', 'id', 14], ['Item name', 'iname', 20], ['Item easting', 'ie', 14, M], ['Item northing', 'in', 14, M], ['GPS latitude', 'glat', 13, G], ['GPS longitude', 'glng', 13, G], ['GPS accuracy (m)', 'acc', 12], ['GPS note', 'note', 34]], records.flatMap(r => r.photoRows).map(p => ({ ...p, at: local(p.at) })));
  sheet('Documents', [['Type', 'type', 15], ['Reference no.', 'ref', 22], ['Revision', 'rev', 10], ['Title', 'title', 44], ['Status', 'status', 18], ['Date', 'date', 13, D], ['Consultant comments', 'comments', 48], ['Where the file is kept', 'where', 34], ['Item IDs', 'ids', 20], ['Item names', 'names', 28]], documents.map(d => ({ ...d, date: day(d.date) })));
  sheet('Linked items', [['Item ID', 'id', 14], ['Item name', 'name', 22], ['Name source', 'src', 18], ['Discipline', 'disc', 18], ['CAD layer', 'layer', 20], ['Easting', 'e', 14, M], ['Northing', 'n', 14, M], ['Grid', 'grid', 34], ['Linked to', 'kind', 14], ['Number', 'num', 20], ['Status', 'st', 16], ['In current file', 'cur', 26]], items);
  const a = wb.addWorksheet('About'); a.columns = [{ width: 24 }, { width: 80 }];
  a.addRows([['Project', project.name], ['Exported', new Date().toLocaleString('en-GB')], ['Pin grid', crsName || 'Not set (no drawing imported)'], ['Pin latitude/longitude', 'WGS 84'], ['Overdue', 'Not closed, and the due date entered by the user has passed']]);
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
