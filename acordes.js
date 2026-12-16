// Motor de acordes. Las canciones se guardan como se ven en las páginas de cifrados:
// una línea de acordes y, justo debajo, la línea de letra. Aquí se detectan esas líneas,
// se transponen y se muestran/exportan con o sin acordes.

const AM_S = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const AM_B = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const ES_S = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const ES_B = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];
const NOMBRES = { am: [AM_S, AM_B], es: [ES_S, ES_B] };
const BASE_AM = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BASE_ES = { Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };

// Calidad del acorde: m, maj7, sus4, add9, dim, aug, 7, 9, b5, #9, (…)
const Q = "(?:maj|min|dim|aug|sus|add|[mM+°ø()-]|\\d{1,2}|[#b])*";
const RE_AM = new RegExp("^([A-G])([#b]?)(" + Q + ")(?:/([A-G])([#b]?))?$");
const RE_ES = new RegExp("^(Do|Re|Mi|Fa|Sol|La|Si)([#b]?)(" + Q + ")(?:/(Do|Re|Mi|Fa|Sol|La|Si)([#b]?))?$");
const RE_NEUTRO = /^(\|+|\/|-+|\.+|\(?[xX]\d{1,2}\)?|N\.?C\.?|%|\*)$/;
const RE_ETQ = /^\s*(?:intro|interludio|puente|solo|final|coro|estribillo|pre-?coro|estrofa\s*\d*)\s*:\s*/i;

const mod12 = (n) => ((n % 12) + 12) % 12;
const acc = (a) => (a === "#" ? 1 : a === "b" ? -1 : 0);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nom = (n, sis, flat) => NOMBRES[sis][flat ? 1 : 0][mod12(n)];
const esMenor = (q) => /^m(?!aj)/.test(q) || /^min/.test(q);

export function parseAcorde(t) {
  let m = RE_AM.exec(t);
  if (m) return { sis: "am", r: mod12(BASE_AM[m[1]] + acc(m[2])), q: m[3], b: m[4] ? mod12(BASE_AM[m[4]] + acc(m[5])) : null };
  m = RE_ES.exec(t);
  if (m) return { sis: "es", r: mod12(BASE_ES[m[1]] + acc(m[2])), q: m[3], b: m[4] ? mod12(BASE_ES[m[4]] + acc(m[5])) : null };
  return null;
}

// ---- Detectar líneas de acordes ----
function analizarLinea(linea, sig) {
  const l = String(linea).replace(/\t/g, "    ");
  let pref = "";
  const e = RE_ETQ.exec(l);
  if (e) pref = e[0];
  const resto = l.slice(pref.length);
  const toks = [...resto.matchAll(/\S+/g)].map((m) => ({ s: m[0], pos: m.index + pref.length }));
  if (!toks.length) return null;
  let hay = 0, soloEs = true;
  for (const t of toks) {
    const a = parseAcorde(t.s);
    if (a) { hay++; if (a.sis === "am") soloEs = false; }
    else if (!RE_NEUTRO.test(t.s)) return null;
  }
  if (!hay) return null;
  // Do-Re-Mi se confunde con palabras (Mi, La, Sol…): exige letra debajo
  if (soloEs && !pref && !(sig && String(sig).trim())) return null;
  return { pref, toks };
}

export function parseCancion(letra) {
  const L = String(letra ?? "").replace(/\r/g, "").split("\n");
  const out = [];
  for (let i = 0; i < L.length; i++) {
    const a = analizarLinea(L[i], L[i + 1]);
    if (!a) { out.push({ t: "ly", s: L[i].replace(/\t/g, "    ") }); continue; }
    const sig = L[i + 1];
    if (!a.pref && sig !== undefined && sig.trim() && !analizarLinea(sig, "x")) {
      out.push({ t: "par", toks: a.toks, s: sig.replace(/\t/g, "    ") });
      i++;
    } else out.push({ t: "ac", pref: a.pref, toks: a.toks });
  }
  return out;
}
export const tieneAcordes = (letra) => parseCancion(letra).some((it) => it.t !== "ly");

// ---- Tono, transposición y formato ----
const FLAT_MAJ = new Set([5, 10, 3, 8, 1]);
const FLAT_MIN = new Set([2, 7, 0, 5, 10, 3]);

function primerAcorde(letra) {
  for (const it of parseCancion(letra)) {
    if (it.t === "ly") continue;
    for (const t of it.toks) { const a = parseAcorde(t.s); if (a) return { a, s: t.s }; }
  }
  return null;
}
function decidirBemol(tono, k, letra) {
  let a = tono ? parseAcorde(tono) : null;
  if (!a) {
    const p = primerAcorde(letra);
    if (!p) return /\b[A-G]b/.test(String(letra));
    a = p.a;
  }
  const d = mod12(a.r + k);
  return esMenor(a.q) ? FLAT_MIN.has(d) : FLAT_MAJ.has(d);
}
const opcionesDe = (letra, o) => ({ k: o.k || 0, nota: o.nota || "auto", flat: decidirBemol(o.tono, o.k || 0, letra) });

export function fmtAcorde(tok, op) {
  const a = parseAcorde(tok);
  if (!a) return tok;
  const sis = op.nota === "am" || op.nota === "es" ? op.nota : a.sis;
  if (!op.k && sis === a.sis) return tok;
  return nom(a.r + op.k, sis, op.flat) + a.q + (a.b !== null ? "/" + nom(a.b + op.k, sis, op.flat) : "");
}
export function tonoTexto(tono, k = 0, nota = "auto") {
  const a = tono ? parseAcorde(tono) : null;
  if (!a) return tono || "";
  const sis = nota === "am" || nota === "es" ? nota : a.sis;
  if (!k && sis === a.sis) return tono;
  const d = mod12(a.r + k);
  const flat = esMenor(a.q) ? FLAT_MIN.has(d) : FLAT_MAJ.has(d);
  return nom(d, sis, flat) + a.q;
}
export function sugerirTono(letra) {
  const p = primerAcorde(letra);
  if (!p) return "";
  const t = nom(p.a.r, "am", /b/.test(p.s.slice(1, 2))) + (esMenor(p.a.q) ? "m" : "");
  const EQUIV = { "C#": "Db", "D#": "Eb", "G#": "Ab", "A#": "Bb", Gb: "F#", "D#m": "Ebm", "A#m": "Bbm", Gbm: "F#m", Dbm: "C#m", Abm: "G#m" };
  return EQUIV[t] || t;
}
export function listaTonos(nota = "auto") {
  const may = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const men = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
  return [...may, ...men].map((v) => ({ v, t: tonoTexto(v, 0, nota === "es" ? "es" : "am") }));
}
// 1 semitono = medio tono; 2 semitonos = un tono
export function fmtK(k) {
  if (!k) return "";
  const m = Math.abs(k), ent = Math.floor(m / 2), med = m % 2 ? "½" : "";
  return (k < 0 ? "−" : "+") + (ent ? ent : "") + med;
}

// ---- Salidas ----
const seg = (ch, tx) => `<span class="sg"><span class="ch">${ch ? esc(ch) : "&nbsp;"}</span><span class="ly">${esc(tx) || "&nbsp;"}</span></span>`;

export function htmlLetra(letra, o = {}) {
  const op = opcionesDe(letra, o);
  const out = [];
  for (const it of parseCancion(letra)) {
    if (it.t === "ly" || (it.t === "par" && !o.acordes)) { out.push(`<div class="ln">${esc(it.s) || "&nbsp;"}</div>`); continue; }
    if (!o.acordes) continue; // línea solo de acordes: se oculta en modo simple
    if (it.t === "ac") {
      out.push(`<div class="ln acs">${it.pref ? `<span class="pf">${esc(it.pref)}</span>` : ""}${it.toks.map((t) => `<span class="ch solo">${esc(fmtAcorde(t.s, op))}</span>`).join(" ")}</div>`);
    } else {
      const { toks, s } = it;
      let h = toks[0].pos > 0 ? seg("", s.slice(0, toks[0].pos)) : "";
      toks.forEach((t, j) => {
        const fin = j + 1 < toks.length ? toks[j + 1].pos : s.length;
        h += seg(fmtAcorde(t.s, op), t.pos < s.length ? s.slice(t.pos, Math.max(fin, t.pos + 1)) : "");
      });
      out.push(`<div class="ln mus">${h}</div>`);
    }
  }
  return `<div class="letra${o.acordes ? " con" : ""}">${out.join("")}</div>`;
}

function colocar(pref, toks, op) {
  let out = pref, ant = false;
  for (const t of toks) {
    const txt = fmtAcorde(t.s, op);
    const pos = Math.max(t.pos, ant ? out.length + 1 : 0);
    out = out.padEnd(pos) + txt;
    ant = true;
  }
  return out.replace(/\s+$/, "");
}
// Líneas de texto plano (TXT, copiar, PDF, impresión): acordes arriba de la letra, alineados
export function lineasTexto(letra, o = {}) {
  const op = opcionesDe(letra, o);
  const res = [];
  for (const it of parseCancion(letra)) {
    if (it.t === "ly") res.push({ t: "ly", s: it.s });
    else if (it.t === "par") { if (o.acordes) res.push({ t: "ac", s: colocar("", it.toks, op) }); res.push({ t: "ly", s: it.s }); }
    else if (o.acordes) res.push({ t: "ac", s: colocar(it.pref, it.toks, op) });
  }
  return res;
}
export const soloLetra = (texto) => lineasTexto(texto, { acordes: false }).map((l) => l.s).join("\n").trim();
