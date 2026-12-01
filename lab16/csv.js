function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    return (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
}

function parseCsv(text) {
    text = String(text).replace(/^﻿/, '');          
    const delimiter = detectDelimiter(text);
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
            else if (ch === '"') inQuotes = false;
            else cell += ch;
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            row.push(cell); cell = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            rows.push(row); row = [];
        } else {
            cell += ch;
        }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => !(r.length === 1 && r[0].trim() === ''));   
}

const escapeCell = v => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function toCsv(columns, items) {
    const lines = [columns.join(',')];
    for (const item of items) lines.push(columns.map(c => escapeCell(item[c])).join(','));
    return '﻿' + lines.join('\r\n') + '\r\n';       // BOM, чтобы Excel правильно показал кириллицу
}

module.exports = { parseCsv, toCsv };
