// Motor de horarios. No toca la página: recibe ramos y preferencias, devuelve los mejores horarios.
// Una semana son 5 máscaras (lunes a viernes) de 9 bits, un bit por bloque.
const Motor = (() => {
  const ini = BLOQ.map(b => +b[0].slice(0, 2) * 60 + +b[0].slice(3));
  const fin = BLOQ.map(b => +b[1].slice(0, 2) * 60 + +b[1].slice(3));
  const ND = 5, NB = 9, FULL = 1 << NB;

  // Tabla por máscara de día: primer y último bloque, ventanas (cantidad, minutos), carga
  const DIA = Array.from({ length: FULL }, (_, m) => {
    if (!m) return { p: -1, u: -1, v: 0, vAlm: 0, min: 0, n: 0, sinAlm: 0 };
    let p = 0; while (!(m >> p & 1)) p++;
    let u = NB - 1; while (!(m >> u & 1)) u--;
    let v = 0, vAlm = 0, min = 0, n = 0, prev = p;
    for (let b = p; b <= u; b++) {
      if (m >> b & 1) { if (b - prev > 1) min += ini[b] - fin[prev]; prev = b; n++; }
      else v++;
    }
    // Con almuerzo libre pedido, un bloque vacío entre 12:00 y 14:35 no cuenta como ventana
    const hueco = [3, 4].filter(b => b > p && b < u && !(m >> b & 1)).length;
    vAlm = v - Math.min(1, hueco);
    return { p, u, v, vAlm, min, n, sinAlm: (m >> 3 & 1) && (m >> 4 & 1) ? 1 : 0 };
  });
  const bits = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const mascara = hs => { const r = [0, 0, 0, 0, 0]; for (const h of hs) r[h / NB | 0] |= 1 << h % NB; return r; };
  const choca = (a, b) => (a[0] & b[0]) || (a[1] & b[1]) || (a[2] & b[2]) || (a[3] & b[3]) || (a[4] & b[4]);

  const VIOLA = 1000, TOPE_AYU = 300, FUERA = 1e6;

  // items: [{key, nombre, grupo, ops:[{code, secs:[indices]}]}]
  function preparar(items, pref) {
    const prohibido = [0, 0, 0, 0, 0];
    for (let d = 0; d < ND; d++) for (let b = 0; b < NB; b++)
      if (!pref.dias[d] || b < pref.desde || b > pref.hasta || pref.bloqueo.includes(d * NB + b)) prohibido[d] |= 1 << b;
    return items.map(it => {
      const m = new Map(); let libres = null;
      for (const op of it.ops) for (const i of op.secs) {
        const s = RAMOS[op.code].s[i], sinHora = !s[2].length && !s[3].length;
        const cat = mascara(s[2]), ayu = pref.ayu === 'no' ? [0, 0, 0, 0, 0] : mascara(s[3]);
        const v = cat.map((x, d) => x | ayu[d]);
        const k = op.code + '|' + cat + '|' + ayu;
        if (!m.has(k)) {
          let est = 0; for (let d = 0; d < ND; d++) est += bits(v[d] & prohibido[d]) * VIOLA;
          // Un tope entre la cátedra y la ayudantía del mismo ramo no debería existir, pero se castiga
          m.set(k, { code: op.code, secs: [], cat, ayu, v, dura: pref.ayu === 'sin' ? v : cat, est, sinHora });
        }
        m.get(k).secs.push(i);
      }
      let c = [...m.values()];
      // Si el ramo deja elegir y hay opciones con horario, las sin horario van al final
      if (c.some(x => !x.sinHora) && c.some(x => x.sinHora)) c.forEach(x => { if (x.sinHora) x.est += 5; });
      c.sort((a, b) => a.est - b.est);
      return { ...it, c };
    });
  }

  function costo(v, w) {
    let t = 0, n2 = 0;
    for (let d = 0; d < ND; d++) {
      const x = DIA[v[d]]; if (!x.n) continue;
      t += w.dias * 16 + w.ventanas * 11 * (w.almuerzo ? x.vAlm : x.v)
        + w.tarde * 5 * Math.max(0, 3 - x.p) + w.temprano * 5 * Math.max(0, x.u - 3) + w.almuerzo * 14 * x.sinAlm;
      n2 += x.n * x.n;
      if (x.n > 4) t += 8 * (x.n - 4);      // más de 4 bloques en un día cansa, aunque no se pida
      t += .8 * x.v;                         // desempate suave
    }
    return t + w.parejo * 2.2 * n2;
  }

  function buscar(items, pref, { max = 12, tiempo = 900, soltar = false } = {}) {
    const t0 = Date.now(), its = preparar(items, pref), w = pref.pesos;
    const fijos = its.filter(i => i.c.length).sort((a, b) => a.c.length - b.c.length);
    // Los cupos del mismo tipo (Libre, Libre) van seguidos para no repetir combinaciones
    fijos.sort((a, b) => (a.grupo ? 1 : 0) - (b.grupo ? 1 : 0) || a.c.length - b.c.length || (a.grupo || '').localeCompare(b.grupo || ''));
    const N = fijos.length, K = 90;
    const minR = new Array(N + 1).fill(0);
    for (let i = N - 1; i >= 0; i--) minR[i] = minR[i + 1] + (soltar ? 0 : fijos[i].c[0].est);
    let mejores = [], corte = Infinity, vistos = 0, completo = true;
    const firmas = new Map();
    const guardar = (sel, v, cost) => {
      const f = sel.map((s, i) => s < 0 ? 'x' : fijos[i].c[s].code + fijos[i].c[s].v).sort().join(';');
      if (firmas.has(f)) return; firmas.set(f, 1);
      mejores.push({ sel: sel.slice(), v: v.slice(), cost });
      if (mejores.length > K * 2) { mejores.sort((a, b) => a.cost - b.cost); mejores.length = K; corte = mejores[K - 1].cost; }
    };
    const orden = (sel, i, k) => { // evita ramo repetido y simetría entre cupos iguales
      const it = fijos[i], code = it.c[k].code;
      for (let j = 0; j < i; j++) if (sel[j] >= 0) {
        const cj = fijos[j].c[sel[j]].code;
        if (cj === code) return false;
        if (it.grupo && fijos[j].grupo === it.grupo && fijos[j].sim === it.sim && cj > code) return false;
      }
      return true;
    };
    const extraAyu = (v, cat, c) => { // topes que involucran ayudantía, cuando se aceptan
      if (pref.ayu !== 'tope') return 0;
      let n = 0; for (let d = 0; d < ND; d++) n += bits(v[d] & c.v[d]); return n * TOPE_AYU;
    };

    // 1) Haz: encuentra rápido buenos horarios completos
    let haz = [{ sel: [], v: [0, 0, 0, 0, 0], d: [0, 0, 0, 0, 0], est: 0, cost: 0 }];
    for (let i = 0; i < N && haz.length; i++) {
      const sig = [];
      for (const h of haz) {
        fijos[i].c.forEach((c, k) => {
          if (choca(h.d, c.dura) || !orden(h.sel, i, k)) return;
          const v = h.v.map((x, d) => x | c.v[d]), est = h.est + c.est + extraAyu(h.v, h.d, c);
          sig.push({ sel: [...h.sel, k], v, d: h.d.map((x, d) => x | c.dura[d]), est, cost: est + costo(v, w) });
        });
        if (soltar) sig.push({ sel: [...h.sel, -1], v: h.v, d: h.d, est: h.est + FUERA, cost: h.cost + FUERA });
      }
      sig.sort((a, b) => a.cost - b.cost); haz = sig.slice(0, 500);
    }
    haz.forEach(h => guardar(h.sel, h.v, h.cost));
    mejores.sort((a, b) => a.cost - b.cost); if (mejores.length >= K) { mejores.length = K; corte = mejores[K - 1].cost; }

    // 2) Búsqueda exhaustiva con poda, hasta agotar combinaciones o el tiempo
    const sel = [];
    const diasMin = v => { let n = 0; for (let d = 0; d < ND; d++) if (v[d]) n++; return n * w.dias * 16; };
    const baja = (i, v, d, est) => {
      if (!completo) return;
      if ((++vistos & 2047) === 0 && Date.now() - t0 > tiempo) { completo = false; return; }
      if (i === N) { const c = est + costo(v, w); if (c < corte) guardar(sel, v, c); return; }
      if (est + minR[i] + diasMin(v) >= corte) return;
      const cs = fijos[i].c;
      for (let k = 0; k < cs.length; k++) {
        const c = cs[k];
        if (est + c.est + minR[i + 1] >= corte) break;
        if (choca(d, c.dura) || !orden(sel, i, k)) continue;
        sel.push(k);
        baja(i + 1, [v[0] | c.v[0], v[1] | c.v[1], v[2] | c.v[2], v[3] | c.v[3], v[4] | c.v[4]],
          [d[0] | c.dura[0], d[1] | c.dura[1], d[2] | c.dura[2], d[3] | c.dura[3], d[4] | c.dura[4]], est + c.est + extraAyu(v, d, c));
        sel.pop();
      }
      if (soltar && est + FUERA < corte) { sel.push(-1); baja(i + 1, v, d, est + FUERA); sel.pop(); }
    };
    if (N) baja(0, [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 0);
    mejores.sort((a, b) => a.cost - b.cost);

    // 3) Variedad: no más de 2 opciones con la misma forma de semana, ni 4 que solo cambien un electivo
    const forma = {}, base = {}, out = [];
    for (const r of mejores) {
      const f = r.v.join(), b = r.sel.map((s, i) => fijos[i].grupo ? '' : s).join();
      if ((forma[f] = (forma[f] || 0) + 1) > 2 || (fijos.some(x => x.grupo) && (base[b] = (base[b] || 0) + 1) > 4)) continue;
      out.push(armar(r, fijos, pref)); if (out.length >= max) break;
    }
    return { ops: out, completo, vistos, sinOpcion: its.filter(i => !i.c.length).map(i => i.nombre) };
  }

  function armar(r, fijos, pref) {
    const ramos = [], fuera = [], claves = [];
    r.sel.forEach((s, i) => {
      const it = fijos[i]; if (s < 0) { fuera.push(it.nombre); claves.push(it.key); return; }
      const c = it.c[s]; ramos.push({ key: it.key, nombre: it.nombre, grupo: it.grupo, code: c.code, secs: c.secs, cat: c.cat, ayu: c.ayu });
    });
    return { ...medir(ramos, pref, fuera, r.cost), claves };
  }

  // Todo lo que se muestra de un horario ya armado. ramos: [{key, nombre, grupo, code, secs, cat, ayu}]
  function medir(ramos, pref, fuera = [], cost = 0) {
    const semana = [0, 1, 2, 3, 4].map(d => ramos.reduce((a, x) => a | x.cat[d] | x.ayu[d], 0));
    const dias = semana.filter(Boolean).length, ds = semana.map(m => DIA[m]);
    const act = ds.filter(x => x.n), rompe = [];
    let malas = 0;
    for (let d = 0; d < ND; d++) for (let b = 0; b < NB; b++) if (semana[d] >> b & 1) {
      if (!pref.dias[d]) rompe.push('d' + d);
      else if (b < pref.desde || b > pref.hasta) rompe.push('h');
      else if (pref.bloqueo.includes(d * NB + b)) rompe.push('b');
      else continue;
      malas++;
    }
    // Bloques con tope y cuántas ayudantías distintas están metidas en alguno
    const topes = [], conTope = new Set();
    if (pref.ayu === 'tope') for (let d = 0; d < ND; d++) for (let b = 0; b < NB; b++) {
      const aca = ramos.filter(x => (x.cat[d] | x.ayu[d]) >> b & 1); if (aca.length < 2) continue;
      topes.push({ d, b, ramos: aca.map(x => [x.key, x.ayu[d] >> b & 1 && !(x.cat[d] >> b & 1) ? 1 : 0]) });
      aca.forEach(x => { if (x.ayu[d] >> b & 1) conTope.add(x.key); });
    }
    return {
      ramos, fuera, v: semana, cost, dias, topes, malas, rompe: [...new Set(rompe)], ayuTope: conTope.size,
      ventanas: ds.reduce((a, x) => a + x.v, 0), minutos: ds.reduce((a, x) => a + x.min, 0),
      entra: act.length ? Math.min(...act.map(x => x.p)) : -1, sale: act.length ? Math.max(...act.map(x => x.u)) : -1
    };
  }

  // Pares de ramos que topan en todas sus combinaciones de secciones
  function pares(items, pref) {
    const its = preparar(items, pref).filter(i => i.c.length), r = [];
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++)
      if (its[i].c.every(a => its[j].c.every(b => a.code === b.code || choca(a.dura, b.dura)))) r.push([its[i].nombre, its[j].nombre]);
    return r;
  }
  // Una sección suelta como máscaras, según cómo se cuenten las ayudantías
  function seccion(code, i, ayu) {
    const s = RAMOS[code].s[i], cat = mascara(s[2]), a = ayu === 'no' ? [0, 0, 0, 0, 0] : mascara(s[3]), v = cat.map((x, d) => x | a[d]);
    return { cat, ayu: a, v, dura: ayu === 'tope' ? cat : v };
  }
  return { buscar, pares, medir, seccion, choca, mascara, DIA };
})();
