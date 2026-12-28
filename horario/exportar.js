// Sacar el horario de la página: enlace para compartir, imagen PNG y archivo de calendario.
const Exportar = (() => {
  const SITIO = 'https://mallasfen.pages.dev/horario/';
  // items: [[código, índice de sección], ...]. El enlace lleva solo ramos y secciones, nada del avance de nadie.
  const codigo = items => items.map(([c, i]) => c + '.' + i).join('_');
  const enlace = items => SITIO + '#h=' + codigo(items);
  function leer(txt) {
    const m = /(?:#h=|^\s*)([A-Z]{3}\d+\.\d+(?:_[A-Z]{3}\d+\.\d+)*)/.exec(txt || ''); if (!m) return null;
    const v = m[1].split('_').map(x => { const [c, i] = x.split('.'); return [c, +i]; }).filter(([c, i]) => RAMOS[c] && RAMOS[c].s[i]);
    return v.length ? v.slice(0, 14) : null;
  }

  // Primer semestre 2027 según el calendario de la U. de Chile. Sin clases: pausa y feriados en día hábil.
  const INICIO = [2027, 2, 8], FIN = '20270716T035959Z';
  const LIBRES = ['20270326', '20270517', '20270518', '20270519', '20270520', '20270521', '20270621', '20270628'];
  const DIA2 = ['MO', 'TU', 'WE', 'TH', 'FR'], p2 = n => String(n).padStart(2, '0');
  function ics(items, nombre) {
    const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mallas FEN//Horario otono 2027//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Horario FEN otoño 2027', 'X-WR-TIMEZONE:America/Santiago'];
    const esc = s => s.replace(/[\\;,]/g, '\\$&'), sello = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    for (const [c, i] of items) {
      const s = RAMOS[c].s[i];
      [[s[2], ''], [s[3], 'Ayudantía: ']].forEach(([hs, pre], tipo) => hs.forEach(h => {
        const d = h / 9 | 0, b = h % 9, f = new Date(Date.UTC(...INICIO) + d * 864e5), ymd = f.getUTCFullYear() + p2(f.getUTCMonth() + 1) + p2(f.getUTCDate());
        const hh = k => BLOQ[b][k].replace(':', '') + '00';
        const ex = LIBRES.filter(x => (new Date(Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6)))).getUTCDay() === d + 1);
        l.push('BEGIN:VEVENT', `UID:${c}-${i}-${h}-${tipo}@mallasfen`, 'DTSTAMP:' + sello, `DTSTART;TZID=America/Santiago:${ymd}T${hh(0)}`, `DTEND;TZID=America/Santiago:${ymd}T${hh(1)}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${DIA2[d]};UNTIL=${FIN}`, ...(ex.length ? ['EXDATE;TZID=America/Santiago:' + ex.map(x => x + 'T' + hh(0)).join(',')] : []),
          'SUMMARY:' + esc(pre + nombre(c)), 'DESCRIPTION:' + esc(`EN${c}${s[0] ? ' sección ' + s[0] : ''}${s[1] ? '. ' + s[1] : ''}`), 'END:VEVENT');
      }));
    }
    return l.concat('END:VCALENDAR', '').join('\r\n');
  }

  const TONO = ['#ffe95c', '#ffb3d1', '#b5f29a', '#ffc58a', '#a9dcff', '#d9c2ff', '#9ff0dc', '#ffa99c', '#dfe08a', '#cdd3e6'];
  // bloques: [{d, b, n, sub, k (color), ayu}], pie: líneas con el detalle de cada ramo
  function png(bloques, lista, titulo, sub) {
    const W = 1200, X0 = 96, CW = (W - X0 - 40) / 5, RH = 104, Y0 = 210, ult = Math.max(7, ...bloques.map(x => x.b)), YF = Y0 + (ult + 1) * RH, H = YF + 60 + Math.ceil(lista.length / 2) * 84 + 60;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const T = (t, x, y, f, c = '#18225c', al = 'left') => { g.font = f; g.fillStyle = c; g.textAlign = al; g.fillText(t, x, y); };
    const F = (p, z, t = 'Figtree') => `${p} ${z}px ${t}, sans-serif`;
    const caja = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const corta = (t, w, n) => { const o = []; let l = ''; for (const p of t.split(' ')) { const q = l ? l + ' ' + p : p; if (g.measureText(q).width > w && l) { o.push(l); l = p; } else l = q; } o.push(l); if (o.length > n) { o.length = n; let u = o[n - 1]; while (g.measureText(u + '…').width > w) u = u.slice(0, -1); o[n - 1] = u + '…'; } return o; };
    g.fillStyle = '#ffe14d'; g.fillRect(0, 0, W, H);
    T(titulo, 40, 82, F(700, 54, 'Gabarito')); T(sub, 40, 124, F(500, 25));
    g.fillStyle = '#fff'; caja(28, 150, W - 56, H - 190, 22); g.fill();
    g.strokeStyle = '#e3ecf9'; g.lineWidth = 1; for (let x = 40; x < W - 36; x += 26) { g.beginPath(); g.moveTo(x, Y0); g.lineTo(x, YF); g.stroke(); } for (let y = Y0; y <= YF; y += 26) { g.beginPath(); g.moveTo(36, y); g.lineTo(W - 36, y); g.stroke(); }
    ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].forEach((d, i) => T(d, X0 + CW * (i + .5), 192, F(700, 26, 'Gabarito'), '#18225c', 'center'));
    for (let b = 0; b <= ult; b++) { T(BLOQ[b][0].replace(/^0/, ''), X0 - 10, Y0 + b * RH + 30, F(600, 20), '#4d5684', 'right'); T(BLOQ[b][1].replace(/^0/, ''), X0 - 10, Y0 + b * RH + 54, F(500, 18), '#4d5684', 'right'); }
    for (const q of bloques) {
      const x = X0 + q.d * CW + 4, y = Y0 + q.b * RH + 4, w = CW - 8, h = RH - 8, n = bloques.filter(z => z.d === q.d && z.b === q.b), k = n.indexOf(q), hh = h / n.length;
      caja(x, y + k * hh, w, hh - (n.length > 1 ? 3 : 0), 11);
      if (q.ayu) { g.fillStyle = '#fff'; g.fill(); g.strokeStyle = TONO[q.k]; g.lineWidth = 4; g.setLineDash([9, 6]); g.stroke(); g.setLineDash([]); } else { g.fillStyle = TONO[q.k]; g.fill(); }
      g.font = F(650, 21); const li = corta(q.n, w - 22, n.length > 1 ? 1 : 2); li.forEach((t, j) => T(t, x + 11, y + k * hh + 27 + j * 24, F(650, 21)));
      if (n.length < 2) T(q.sub, x + 11, y + 27 + li.length * 24, F(500, 18), '#2f3a75');
    }
    lista.forEach((r, i) => { const x = 52 + (i % 2) * (W / 2 - 34), y = YF + 48 + (i / 2 | 0) * 84; g.fillStyle = TONO[r.k]; caja(x, y - 22, 16, 58, 5); g.fill(); g.font = F(650, 23); T(corta(r.n, W / 2 - 110, 1)[0], x + 30, y, F(650, 23)); g.font = F(500, 20); T(corta(r.t, W / 2 - 110, 1)[0], x + 30, y + 29, F(500, 20), '#4d5684'); });
    T('mallasfen.pages.dev, sitio no oficial', W / 2, H - 14, F(600, 19), '#18225c', 'center');
    return cv;
  }
  function bajar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  return { enlace, leer, codigo, ics, png, bajar };
})();
