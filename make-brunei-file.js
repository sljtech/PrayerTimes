// Makes brunei-YEAR.txt, the yearly file for the prayer clock, from the KHEU
// calendar PDF ("Taqwim"). See AGENTS.md. Nothing is uploaded.
//
// In a browser: open https://www.mora.gov.bn/, press F12, choose Console, paste
//   this whole file, press Enter, then run for example:
//     await makeBruneiFile('/wp-content/uploads/2026/12/Taqwim-2027.pdf', 2027)
//   It downloads brunei-2027.txt and also returns its text.
// With Node 18 or newer, on a PDF you already have:
//     node make-brunei-file.js Taqwim-2027.pdf 2027
//
// It stops with an error instead of guessing when the PDF looks different.

const KHEU_WEEKDAYS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const DAY_MS = 86400000;

function need(ok, message) { if (!ok) throw new Error(message); }

// ---- Reading the PDF ----
function pdfReader(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) {
    text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  }
  const starts = {};   // where each object begins; the last copy is the valid one
  for (const m of text.matchAll(/(?:^|[\r\n])(\d+) 0 obj/g)) starts[m[1]] = m.index + m[0].length;
  const object = n => {
    need(starts[n], 'PDF object ' + n + ' not found (the PDF may use compressed objects)');
    return text.slice(starts[n], text.indexOf('endobj', starts[n]));
  };

  async function content(n) {   // the drawing commands of a page
    const head = object(n).match(/^[^]*?stream\r?\n/)[0];
    const length = head.match(/\/Length (\d+)( 0 R)?/);
    const size = length[2] ? parseInt(object(length[1])) : +length[1];
    const from = starts[n] + head.length;
    const packed = new Blob([bytes.slice(from, from + size)]).stream();
    const plain = packed.pipeThrough(new DecompressionStream('deflate'));
    return new TextDecoder('latin1').decode(await new Response(plain).arrayBuffer());
  }

  const kids = n => {           // page tree, in reading order
    const list = object(n).match(/\/Kids\s*\[([^\]]*)\]/);
    return list ? [...list[1].matchAll(/(\d+) 0 R/g)].flatMap(m => kids(m[1])) : [n];
  };
  const root = Object.keys(starts).find(n => /\/Type\s*\/Catalog/.test(object(n)));
  need(root, 'PDF catalog not found');
  const pages = kids(object(root).match(/\/Pages (\d+)/)[1]);
  return { pages, pageText: async n => {
    const c = object(n).match(/\/Contents\s*(?:\[([^\]]*)\]|(\d+) 0 R)/);
    if (!c) return '';
    const ids = c[2] ? [c[2]] : [...c[1].matchAll(/(\d+) 0 R/g)].map(m => m[1]);
    let all = '';
    for (const id of ids) all += await content(id) + '\n';
    return all;
  } };
}

// The pieces of text in drawing order. Islamic day numbers use a font where
// glyph 0x13 is "0", 0x14 is "1" and so on: these come out as {glyphs}.
function textPieces(commands) {
  const pieces = [];
  for (const m of commands.matchAll(/\[((?:\((?:\\[^]|[^\\)])*\)|<[0-9A-Fa-f]*>|[^\]()<])*)\]\s*TJ|(\((?:\\[^]|[^\\)])*\)|<[0-9A-Fa-f]+>)\s*Tj/g)) {
    let plain = '', glyphs = '';
    for (const s of (m[1] ?? m[2]).matchAll(/\(((?:\\[^]|[^\\)])*)\)|<([0-9A-Fa-f]+)>/g)) {
      if (s[1] !== undefined) plain += s[1];
      else for (const g of s[2].match(/.{4}/g) || []) {
        const digit = parseInt(g, 16) - 0x13;
        if (digit >= 0 && digit <= 9) glyphs += digit;
      }
    }
    if (plain.trim()) pieces.push({ plain: plain.trim() });
    else if (glyphs) pieces.push({ glyphs });
  }
  return pieces;
}

// One month page: [{ day, hijri, times: [Subuh, Syuruk, Zohor, Asar, Maghrib, Isyak] }]
function readMonth(pieces, year, month) {
  const name = year + '-' + String(month).padStart(2, '0');
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();

  // Rows look like: 16, Sabtu, {7}. A page may list its second half first.
  const days = [];
  let open = null;
  pieces.forEach((p, i) => {
    const next = pieces[i + 1];
    if (/^\d{1,2}$/.test(p.plain) && next && KHEU_WEEKDAYS.includes(next.plain)) {
      open = { day: +p.plain, weekday: next.plain, hijri: '' };
      days.push(open);
    } else if (p.glyphs && open && open.hijri.length + p.glyphs.length <= 2) {
      open.hijri += p.glyphs;
    }
  });
  need(days.length === length, `${name}: found ${days.length} day rows, expected ${length}`);
  for (const d of days) {
    const weekday = KHEU_WEEKDAYS[new Date(Date.UTC(year, month - 1, d.day)).getUTCDay()];
    need(d.weekday === weekday, `${name}-${d.day} is ${d.weekday} in the PDF, should be ${weekday}`);
  }

  // Times: 8 a day (Imsak, Suboh, Syuruk, Doha, Zohor, Asar, Maghrib, Isyak).
  // Bold ones in Ramadan are written twice.
  let times = pieces.filter(p => /^\d{1,2}[.:]\d\d$/.test(p.plain)).map(p => p.plain);
  times = times.filter((t, i) => t !== times[i - 1]);
  need(times.length === length * 8, `${name}: found ${times.length} times, expected ${length * 8}`);
  const rows = days.map((_, i) => {
    const t = times.slice(i * 8, i * 8 + 8).map((s, column) => {
      const [h, m] = s.split(/[.:]/).map(Number);
      return (h + (column >= 4 && h < 11 ? 12 : 0)) * 60 + m;
    });
    need(t.every((v, c) => c === 0 || v > t[c - 1]), `${name}, row ${i + 1}: times out of order: ${times.slice(i * 8, i * 8 + 8)}`);
    return [1, 2, 4, 5, 6, 7].map(c => t[c]);
  });

  // The half of the month that is drawn first can differ between the day labels
  // and the times, so take the order in which the times change most smoothly.
  const orders = [0, 13, 14, 15, 16, 17, 18].map(k => {
    const list = [...rows.slice(k), ...rows.slice(0, k)];
    let jumps = 0;
    list.forEach((r, i) => { if (i) r.forEach((t, c) => jumps += Math.max(0, Math.abs(t - list[i - 1][c]) - 1)); });
    return { list, jumps };
  }).sort((a, b) => a.jumps - b.jumps);
  need(orders[1].jumps >= orders[0].jumps + 5, `${name}: the order of the days is not clear (${orders[0].jumps}, ${orders[1].jumps})`);

  days.sort((a, b) => a.day - b.day);
  days.forEach((d, i) => d.times = orders[0].list[i]);
  return days;
}

// ---- Building the file ----
function crc32(text) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i);
    for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return (~crc >>> 0).toString(16).padStart(8, '0');
}

function buildFile(days, year, firstMonth) {
  // Islamic months start where the day number is 1
  const jan1 = Date.UTC(year, 0, 1);
  const starts = [jan1 - (days[0].hijri - 1) * DAY_MS];
  days.forEach((d, i) => {
    if (i === 0) return;
    if (+d.hijri === 1) starts.push(jan1 + i * DAY_MS);
    else need(+d.hijri === +days[i - 1].hijri + 1, `Islamic day ${d.hijri} after ${days[i - 1].hijri} on day ${i + 1} of the year`);
  });
  const key = ms => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
  const lines = ['BRUNEI-TIMES 1', 'YEAR ' + year];
  let [month, hijriYear] = firstMonth;
  starts.forEach((start, i) => {
    // The last month runs into the next calendar, so its length is not known
    // yet. 29 is always safe: the clock works out a 30th day by itself.
    const length = i + 1 < starts.length ? (starts[i + 1] - start) / DAY_MS : 29;
    need(length === 29 || length === 30, `Islamic month from ${key(start)} has ${length} days`);
    lines.push(`M ${key(start)} ${month} ${hijriYear} ${length}`);
    if (++month > 12) { month = 1; hijriYear++; }
  });
  days.forEach((d, i) => {
    const clock = d.times.map(t => String(Math.floor(t / 60) * 100 + t % 60).padStart(4, '0'));
    lines.push('D ' + key(jan1 + i * DAY_MS).slice(4) + ' ' + clock.join(' '));
    if (i > 0) d.times.forEach((t, c) => need(Math.abs(t - days[i - 1].times[c]) <= 3,
      `${key(jan1 + i * DAY_MS)}: column ${c + 1} jumps by ${t - days[i - 1].times[c]} minutes`));
  });
  const body = lines.join('\n') + '\n';
  return body + 'END ' + crc32(body) + '\n';
}

// The Islamic month and year on 1 January, from the cover line of the January
// page: "Hari Jumaat, 22 Rejab 1448H bersamaan 1 Januari 2027M"
const MONTH_NAMES = ['muharram', 'safar', 'rabiulawal', 'rabiulakhir', 'jamadilawal', 'jamadilakhir',
  'rejab', 'syaaban', 'ramadan', 'syawal', 'zulkaedah', 'zulhijjah'];
function firstIslamicMonth(pieces) {
  const all = pieces.map(p => p.plain || '').join(' ');
  const m = all.match(/(\d{1,2})\s+([A-Za-z'\\0-9 ]+?)\s+(14\d\d)H\s+bersamaan\s+1\s+Januari/);
  need(m, 'Could not read the Islamic date of 1 January. Pass it as the third value, for example [7, 1448].');
  const month = MONTH_NAMES.indexOf(m[2].toLowerCase().replace(/\\\d{3}/g, '').replace(/[^a-z]/g, '').replace('ramadhan', 'ramadan')) + 1;
  need(month > 0, 'Unknown Islamic month: ' + m[2] + '. Pass it as the third value, for example [7, 1448].');
  return [month, +m[3]];
}

async function bruneiFileFromPdf(bytes, year, firstMonth) {
  const pdf = pdfReader(bytes);
  const months = [];
  for (const page of pdf.pages) {
    const pieces = textPieces(await pdf.pageText(page));
    const times = pieces.filter(p => /^\d{1,2}[.:]\d\d$/.test(p.plain)).length;
    if (times >= 28 * 8) months.push(pieces);   // covers and notes have few
  }
  need(months.length === 12, `Found ${months.length} month pages, expected 12`);
  const days = months.flatMap((pieces, i) => readMonth(pieces, year, i + 1));
  return buildFile(days, year, firstMonth || firstIslamicMonth(months[0]));
}

async function makeBruneiFile(pdfUrl, year, firstMonth) {
  const reply = await fetch(pdfUrl);
  need(reply.ok, 'The PDF could not be downloaded: ' + reply.status);
  const file = await bruneiFileFromPdf(new Uint8Array(await reply.arrayBuffer()), year, firstMonth);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([file], { type: 'text/plain' }));
  link.download = `brunei-${year}.txt`;
  link.click();
  return file;
}

if (typeof window === 'undefined' && typeof process !== 'undefined') {
  const fs = process.getBuiltinModule ? process.getBuiltinModule('fs') : require('fs');
  const [, , pdf, year, month, hijriYear] = process.argv;
  if (!pdf || !year) {
    console.error('Use: node make-brunei-file.js Taqwim-2027.pdf 2027 [Islamic month on 1 January, Islamic year]');
    process.exit(1);
  }
  bruneiFileFromPdf(new Uint8Array(fs.readFileSync(pdf)), +year, month && [+month, +hijriYear]).then(file => {
    fs.writeFileSync(`brunei-${year}.txt`, file);
    console.log(`brunei-${year}.txt written, ${file.trim().split('\n').pop()}`);
  }).catch(error => { console.error('STOPPED: ' + error.message); process.exit(1); });
}
