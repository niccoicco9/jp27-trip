(() => {
  "use strict";

  // ——— storage (protetto: in privato o con dati bloccati può fallire) ———
  let dataVer = 0;   // cresce a ogni modifica salvata: le pagine tenute in memoria più vecchie si ricostruiscono
  const UI_KEYS = new Set(["selDay", "selDayOn", "lview", "mapMode", "notifyQ", "skipCode", "lastPage", "lastBackup", "preRestore", "outbox", "syncBase", "joinBase", "preJoin", "docUp", "fogliPos"]);   // solo preferenze di navigazione: non cambiano le pagine
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("jp27:" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    // quiet: dati uguali per le pagine (solo versioni del server): niente ricostruzione
    set(k, v, quiet) { if (!quiet && !UI_KEYS.has(k)) dataVer++; try { localStorage.setItem("jp27:" + k, JSON.stringify(v)); } catch {} },
  };
  // elenco di testi salvato sul telefono (spunte, prenotati…): un valore rovinato (numero, oggetto, testo) non deve
  // fermare l'app all'avvio (prima new Set(5) → pagina bianca)
  const lsList = k => { const v = LS.get(k, []); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; };

  // cambio: quanti ¥ fa 1 €. Si tiene solo un numero sensato: una risposta strana del servizio
  // (vuota, 0, testo, negativa) o un dato rovinato non deve dare spese da NaN o da 0 €
  const okRate = v => typeof v === "number" && v >= 50 && v <= 500 ? v : 0;
  const rate = () => okRate(LS.get("rate", null)?.r) || 170;
  // aggiornato da internet al massimo ogni 12 ore (dall'ultima volta che si è chiesto, non dalla data del cambio,
  // che nel fine settimana resta quella di venerdì); se non risponde o risponde male resta quello di prima
  function refreshRate(done) {
    const st = LS.get("rate", null);
    if (okRate(st?.r) && Date.now() - (+st.at || 0) < 12 * 3600e3) return;
    fetch("https://api.frankfurter.dev/v1/latest?base=EUR&symbols=JPY").then(r => r.json()).then(j => {
      const r = okRate(j?.rates?.JPY); if (!r) return;
      const d = /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : null;
      LS.set("rate", { r, d, at: Date.now() }); done?.(r, d);
    }).catch(() => {});
  }

  const APP_VERSION = 234;   // aggiornare insieme a VERSION in sw.js
  const T = window.TRIP;
  const FOTO = window.FOTO || {};
  const isPhotoUrl = u => typeof u === "string" && /^https:\/\/(lh3\.googleusercontent\.com|(thumb|upload)\.wikimedia\.org)\/[^"'()\s\\]+$/.test(u);
  const customFoto = new Set();   // luoghi vostri con una foto scelta all'aggiunta
  const byId = Object.fromEntries(LUOGHI.map(p => [p.id, p]));
  const zona = Object.fromEntries(ZONE.map(z => [z.id, z]));
  const zoneOrder = Object.fromEntries(ZONE.map((z, i) => [z.id, i]));
  const clone = o => JSON.parse(JSON.stringify(o));

  // dati letti dal telefono o arrivati dagli altri: si ripuliscono sempre, così una voce incompleta
  // (versione vecchia dell'app, salvataggio interrotto) non può bloccare una pagina
  const str = v => typeof v === "string" ? v : v == null ? "" : String(v);
  const oneEmo = v => (window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(str(v).trim())].map(x => x.segment) : [...str(v).trim()])[0] || "🏷️";   // la prima emoji intera (🇯🇵, 👍🏽)
  const okTime = v => { const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(typeof v === "string" ? v.trim() : ""); return m && +m[1] < 24 && +(m[2] || 0) < 60 ? m[1].padStart(2, "0") + ":" + (m[2] || "00") : ""; };
  const isoDay = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + "T00:00:00Z").getUTCDate() === +d.slice(8);   // anche niente 2027-02-31
  // Sul server le tappe di un giorno sono due campi: "i" dice quali ci sono (si aggiungono e tolgono una per una, così
  // le modifiche di due telefoni si sommano) e "o" l'ultimo ordine scelto (riscritto intero quando qualcuno riordina).
  // Se "i" si riscrivesse intera per riordinare, chi arriva per ultimo rimetterebbe le tappe tolte intanto da un altro e
  // cancellerebbe quelle aggiunte. Qui si uniscono: le tappe nell'ordine di "o", quelle che "o" non ha (aggiunte dopo
  // l'ultimo riordino) prima della tappa che le segue in "i", se no in fondo; quelle di "o" non più in "i" non ci sono
  function inOrder(ids, o) {
    if (!Array.isArray(o)) return ids;
    const out = [...new Set(o)].filter(x => ids.includes(x));
    ids.forEach((x, k) => {
      if (out.includes(x)) return;
      const next = ids.slice(k + 1).find(y => out.includes(y));
      out.splice(next ? out.indexOf(next) : out.length, 0, x);
    });
    return out;
  }
  function cleanPlan(p) {
    const out = {};
    for (const [d, v] of Object.entries(p && typeof p === "object" ? p : {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const o = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      // testi: un numero diventa testo, un oggetto niente (niente "[object Object]"); tappe: una volta sola, anche se arrivano come testo
      const txt = x => typeof x === "string" ? x : typeof x === "number" && Number.isFinite(x) ? String(x) : "";
      const ids = inOrder([...new Set((Array.isArray(o.i) ? o.i : typeof o.i === "string" ? [o.i] : []).filter(x => typeof x === "string" && x))], o.o);
      out[d] = { ...o, l: txt(o.l), n: txt(o.n), i: ids };
      delete out[d].o;
      if (o.f !== undefined) out[d].f = [...new Set(Array.isArray(o.f) ? o.f.filter(x => typeof x === "string" && x) : [])];   // tappe fatte
      delete out[d].t;
      if (o.t && typeof o.t === "object") {   // orari: solo delle tappe del giorno, scritti come "09:30" ("9.30" e "9" si capiscono, "25:00" no)
        const t = {}; for (const [k, x] of Object.entries(o.t)) { const h = okTime(x); if (h && ids.includes(k)) t[k] = h; }
        if (Object.keys(t).length) out[d].t = t;
      }
    }
    return out;
  }
  function cleanList(name, items) {
    const rate0 = rate();
    return (Array.isArray(items) ? items : []).filter(x => x && typeof x === "object" && x.id).map(x => {
      if (name === "spese") {
        const importo = +x.importo, valuta = x.valuta === "EUR" ? "EUR" : "JPY";
        if (!(importo > 0 && importo < 1e9)) return null;   // anche niente Infinity da un telefono con una versione vecchia
        const eur = +x.eur > 0 && Number.isFinite(+x.eur) ? +x.eur : valuta === "EUR" ? importo : Math.round(importo / rate0 * 100) / 100;
        const per = T.viaggiatori.filter(n => Array.isArray(x.perChi) && x.perChi.includes(n));   // una volta sola a testa, nell'ordine del viaggio
        const out = { ...x, importo, valuta, eur, perChi: per.length ? per : [...T.viaggiatori], pagatoDa: T.viaggiatori.includes(x.pagatoDa) ? x.pagatoDa : T.viaggiatori[0], desc: str(x.desc), cat: str(x.cat) || "altro",
          data: isoDay(x.data) ? x.data : "", ts: +x.ts || 0 };   // giorno scritto male (numero, "ieri") → Senza data: prima la pagina Spese restava bianca
        // cestino (del) e storia delle modifiche: niente campi undefined, Firestore li rifiuta
        if (x.del && typeof x.del === "object") out.del = { ...x.del, by: str(x.del.by) || "?", t: +x.del.t || 0 }; else delete out.del;
        if (Array.isArray(x.storia)) out.storia = x.storia.filter(o => o && typeof o === "object").map(o => ({ ...o, a: str(o.a), by: str(o.by) || "?", t: +o.t || 0, c: (Array.isArray(o.c) ? o.c : []).filter(c => c && typeof c === "object").map(c => ({ k: str(c.k), da: str(c.da), a: str(c.a) })) }));
        else delete out.storia;
        return out;
      }
      if (name === "allegati") { const n = Math.round(+x.pagine); if (!(str(x.pren) && n >= 1 && n <= 30)) return null;
        // fogli (I miei fogli): link al file Excel solo https, giorni solo date vere
        const out = { ...x, pagine: n, nome: str(x.nome).slice(0, 60) || "Documento", t: +x.t || 0 };
        if (!/^https:\/\/\S+$/.test(str(x.link))) delete out.link;
        for (const k of ["dal", "al"]) if (!isoDay(x[k])) delete out[k];
        // file Excel: nomi dei fogli, giorni scritti dentro e colori (per la miniatura)
        if (x.xlsx) {
          out.xlsx = 1;
          out.fogli = (Array.isArray(x.fogli) ? x.fogli : []).filter(f => f && typeof f === "object").slice(0, 20).map(f => ({
            n: str(f.n).slice(0, 40) || "Foglio", d: (Array.isArray(f.d) ? f.d : []).filter(d => isoDay(d)).slice(0, 40),
            c: (Array.isArray(f.c) ? f.c : []).filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3) }));
        } else { delete out.xlsx; delete out.fogli; }
        return out;
      }
      if (name === "categorie") return str(x.n) ? { ...x, n: str(x.n).slice(0, 24), e: oneEmo(x.e), col: /^#[0-9a-f]{6}$/i.test(x.col) ? x.col : "#8a6d4b" } : null;
      // frasi vostre: senza italiano o giapponese non c'è niente da mostrare; una categoria che non c'è vale "Le nostre"
      if (name === "frasi") { const txt = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "", it = txt(x.it, 120), jp = txt(x.jp, 120);
        return it && jp ? { ...x, it, jp, ro: txt(x.ro, 160), cat: txt(x.cat, 40), ts: +x.ts || 0 } : null; }
      if (name === "prenotazioni") {
        // testi: un numero o un oggetto arrivato da una versione vecchia diventa testo (o niente), così ordinare per ora non si rompe
        const txt = v => typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "";
        const tipo = ["hotel", "volo", "treno", "biglietto", "altro"].includes(x.tipo) ? x.tipo : "altro", dal = isoDay(x.dal) ? x.dal : "";
        let al = isoDay(x.al) ? x.al : "";
        if (tipo === "volo" && !(al > dal)) al = "";   // arrivo prima della partenza (o senza partenza): ignorato, come nella scheda
        const out = { ...x, tipo, dal, al, lat: isFinite(x.lat) && x.lat !== null ? +x.lat : null, lng: isFinite(x.lng) && x.lng !== null ? +x.lng : null };
        for (const k of ["titolo", "ora", "oraA", "codice", "link", "note", "indirizzo", "jp", "da", "a", "luogo", "pagam"]) if (k in x || k === "titolo") out[k] = txt(x[k]);
        if ("pagam" in x && !["saldato", "acconto", "loco"].includes(out.pagam)) delete out.pagam;
        return out;
      }
      return x;
    }).filter(Boolean);
  }
  let plan = cleanPlan(LS.get("plan", null) || clone(window.BOZZA || {}));   // { "2027-02-20": { l, n, i: [...] } }
  let booked = new Set(lsList("booked"));
  let checks = new Set(lsList("checks"));
  // voci spuntate che ci sono ancora nella checklist: una voce cambiata in una versione nuova resta salvata ma non conta
  // (prima il conto poteva arrivare a "27/26" e la barra uscire)
  const checksDone = () => CHECKLIST.reduce((s, [, it]) => s + it.filter(t => checks.has(t)).length, 0);
  let me = LS.get("me", "");
  if (!T.viaggiatori.includes(me)) me = "";   // nome rovinato o non più nel viaggio ("Niccolo", 123): si richiede
  let lastEdit = LS.get("lastEdit", null);   // { by, at }
  let sync = null, syncStatus = "off", pendingRemote = false, syncErr = "", serverAt = 0, onlineSince = 0;
  let reordering = null;   // una tappa si sta spostando col dito (vedi startReorder): la pagina non si ridisegna sotto
  // app in secondo piano, telefonata, notifica a metà spostamento: la tappa si lascia dov'è, non resta "appesa"
  document.addEventListener("visibilitychange", () => { if (document.hidden) reordering?.end(); });

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const view = $("#view"), SC = $("#scroller");   // SC: il contenitore che scorre (non la finestra)

  // ——— icone (Lucide, generate come stringhe SVG) ———
  const TORII = [["path", { d: "M2 5.5c4 1.3 16 1.3 20 0" }], ["path", { d: "M4 9.5h16" }], ["path", { d: "M6.5 6.6V21" }], ["path", { d: "M17.5 6.6V21" }], ["path", { d: "M12 6.9v2.6" }]];
  const iconNodes = n => n === "Torii" ? TORII : (window.lucide?.icons?.[n]?.[2] || []);
  const nodesSvg = nodes => nodes.map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  const icon = (n, extra = "") => `<svg class="i" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${nodesSvg(iconNodes(n))}</svg>`;

  const CAT = {
    tempio: ["Landmark", "#b4572e", "Tempio"], santuario: ["Torii", "#d4442f", "Santuario"], parco: ["Trees", "#4f8a3c", "Parco"],
    museo: ["Palette", "#7b4fa0", "Museo"], quartiere: ["Lamp", "#c8902a", "Quartiere"], shopping: ["ShoppingBag", "#a64d8f", "Shopping"],
    divertimento: ["FerrisWheel", "#e0607e", "Divertimento"], natura: ["Mountain", "#1f9488", "Natura"], vista: ["Binoculars", "#2b4c7e", "Panorama"],
    cibo: ["Utensils", "#d9822b", "Cibo"], castello: ["Castle", "#6b5a45", "Castello"], onsen: ["Bath", "#3a8fb7", "Onsen"], esperienza: ["Sparkles", "#b8860b", "Esperienza"],
  };
  const cat = p => CAT[p.c] || ["MapPin", "#888", ""];

  // ——— foto (Wikimedia) ———
  // foto: Wikimedia (larghezza nel nome del file, "960px-") o Google (larghezza in fondo, "-w960")
  const photoUrl = (id, w = 330) => { const u = FOTO[id]?.u; return u && (u.includes("googleusercontent") ? u.replace(/-w\d+$/, `-w${w}`) : u.replace(/\/\d+px-/, `/${w}px-`)); };
  const credit = id => { const f = FOTO[id]; return !f ? "" : f.g ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(f.g)}`
    : f.h === "commons" ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(f.f)}` : `https://${f.h}.wikipedia.org/wiki/File:${encodeURIComponent(f.f)}`; };
  const creditLabel = id => FOTO[id]?.g ? `Foto: Google${FOTO[id].a ? " · " + FOTO[id].a : ""}` : "Foto: Wikimedia Commons";
  function photo(id, w, cls = "") {
    const u = photoUrl(id, w), p = byId[id];
    if (u) return `<div class="ph ${cls}" data-bg="${u}" data-pid="${id}"></div>`;
    const [ic, col] = cat(p);
    return `<div class="ph none ${cls}" style="background:linear-gradient(135deg, ${zona[p.z].colore}, ${col})">${icon(ic)}</div>`;
  }
  // foto che non arriva (offline, link rotto): al posto del riquadro vuoto, i colori e l'icona del luogo
  function noPhoto(el) {
    // copertina in cima (Oggi, Giorni): l'illustrazione (Fuji e torii) al posto della foto, senza la scritta "Foto: …"
    if (el.matches(".hero > .ph, .daycover .ph")) { el.parentElement.querySelector(":scope > .credit")?.remove(); el.outerHTML = art(); return; }
    const p =byId[el.dataset.pid || el.closest("[data-place]")?.dataset.place]; if (!p || el.closest(".hero")) return;
    const [ic, col] = cat(p);
    el.classList.add("none"); el.style.background = `linear-gradient(135deg, ${zona[p.z].colore}, ${col})`; el.insertAdjacentHTML("beforeend", icon(ic));
    el.parentElement.querySelector(":scope > .cat-ic")?.remove();   // l'icona piccola sulla foto ora sarebbe doppia
  }

  // caricamento pigro delle foto: si scaricano solo quando stanno per comparire (risparmio dati)
  const seenPh = new Set();
  function showPhoto(el) {
    const u = el.dataset.bg; el.removeAttribute("data-bg"); el.classList.add("wait");
    const put = () => {
      // foto grandi in cima alla pagina: decodificate subito; nelle liste e gallerie in sottofondo, per non frenare lo scorrimento
      const img = document.createElement("img"); img.className = "phi"; img.alt = ""; img.decoding = el.closest(".hero, .daycover") ? "sync" : "async"; img.draggable = false; img.src = u;
      el.prepend(img); el.classList.add("in");
      getComputedStyle(img).opacity;   // fissa il punto di partenza (trasparente), altrimenti la dissolvenza non parte
      // compare con una dissolvenza solo quando è davvero pronta da disegnare (niente comparse a scatti)
      const show = () => requestAnimationFrame(() => { img.classList.add("ok"); setTimeout(() => el.classList.remove("wait"), 500); });
      img.decode ? img.decode().then(show, show) : (img.onload = show);
    };
    if (seenPh.has(u)) { el.classList.add("now"); return put(); }   // già vista: dissolvenza breve
    const pre = new Image(); pre.src = u;
    (pre.decode ? pre.decode() : Promise.resolve()).then(() => { seenPh.add(u); put(); }, () => { el.classList.add("in"); el.classList.remove("wait"); noPhoto(el); });
  }
  const lazyIO = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    lazyIO.unobserve(e.target); showPhoto(e.target);
  }), { rootMargin: "300px" }) : null;
  function lazyScan() {
    $$("[data-bg]").forEach(el => { if (el.dataset.lz) return; el.dataset.lz = 1; if (seenPh.has(el.dataset.bg) || !lazyIO || el.matches(".hero > .ph, .daycover .ph")) showPhoto(el); else lazyIO.observe(el); });   // la foto in cima parte subito
  }
  let lazyRaf = 0;
  new MutationObserver(() => { cancelAnimationFrame(lazyRaf); lazyRaf = requestAnimationFrame(lazyScan); }).observe(document.body, { childList: true, subtree: true });

  // ——— illustrazione (Fuji + torii), cambia di giorno/notte con il tema ———
  let artN = 0;
  function art() {
    const k = ++artN, dark = isDark();
    const sky = dark ? ["#141a35", "#2c2f5c", "#5a4a73"] : ["#f39a78", "#f6c49c", "#fbe5c8"];
    const sun = dark ? `<circle cx="300" cy="58" r="22" fill="#f4e9cf"/><circle cx="292" cy="53" r="26" fill="${sky[0]}" opacity=".35"/>${[[40, 40], [90, 70], [150, 30], [210, 60], [360, 40], [250, 22], [120, 110]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#fff" opacity=".8"/>`).join("")}`
      : `<circle cx="292" cy="62" r="30" fill="#e2553c"/>`;
    const mt = dark ? ["#3b4470", "#262d52", "#191e3b"] : ["#6b7fa8", "#46557e", "#2e3a5e"];
    return `<svg class="art" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="sk${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset=".65" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[2]}"/></linearGradient>
      <pattern id="sg${k}" width="24" height="12" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1"><path d="M0 12a12 12 0 0 1 24 0M4 12a8 8 0 0 1 16 0M8 12a4 4 0 0 1 8 0"/><path d="M-12 6a12 12 0 0 1 24 0M12 6a12 12 0 0 1 24 0"/></g></pattern></defs>
      <rect width="400" height="260" fill="url(#sk${k})"/>${sun}
      <path d="M40 210 L168 88 Q182 76 196 88 L330 210Z" fill="${mt[0]}"/>
      <path d="M146 109 L168 88 Q182 76 196 88 L218 109 L206 103 L196 114 L185 101 L174 113 L163 102Z" fill="#fff" opacity=".95"/>
      <path d="M0 214 Q70 176 150 204 T300 196 T400 204 V260 H0Z" fill="${mt[1]}"/>
      <path d="M0 236 Q110 206 210 232 T400 226 V260 H0Z" fill="${mt[2]}"/>
      <rect width="400" height="260" fill="url(#sg${k})"/>
      <g fill="#c8402f" transform="translate(262 -12)"><path d="M18 150 Q70 158 122 150 L120 158 Q70 165 20 158Z"/><rect x="28" y="166" width="86" height="5"/><rect x="38" y="155" width="7" height="85"/><rect x="95" y="155" width="7" height="85"/><rect x="67" y="160" width="6" height="8"/></g>
    </svg>`;
  }

  // ——— tema ———
  const mq = matchMedia("(prefers-color-scheme: dark)");
  let theme = ["light", "dark"].includes(LS.get("theme", "")) ? LS.get("theme", "") : "";   // valore rovinato: Auto
  const isDark = () => theme === "dark" || (theme !== "light" && mq.matches);
  function applyTheme() {
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    // barra di stato dello stesso colore del fondo dell'app (la testata non ha più una tinta sua)
    $$('meta[name="theme-color"]').forEach(m => m.setAttribute("content", isDark() ? "#0e0d0c" : "#f5f1ea"));
    for (const e of Object.values(engines)) e.theme();
  }
  function setTheme(t) { theme = t; LS.set("theme", theme); applyTheme(); rerender(); }
  mq.addEventListener?.("change", () => { if (!theme) { applyTheme(); rerender(); } });

  // ——— date ———
  const DAYS = [];
  for (let d = new Date(T.inizio + "T00:00:00Z"); d <= new Date(T.fine + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) DAYS.push(d.toISOString().slice(0, 10));
  const fmtDay = (iso, opts = { weekday: "long", day: "numeric", month: "long" }) => new Date(iso + "T00:00:00Z").toLocaleDateString("it-IT", { timeZone: "UTC", ...opts });
  // orario: su iPhone un campo vuoto sembra rotto, quindi mostra "--:--" finché non si sceglie
  const timeIn = attrs => `<span class="tin"><input type="time" required ${attrs}><i aria-hidden="true">--:--</i></span>`;
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);   // "lunedì 22 febbraio" → "Lunedì 22 febbraio"
  const fakeToday = isoDay(new URLSearchParams(location.search).get("oggi")) ? new URLSearchParams(location.search).get("oggi") : null;   // "?oggi=" scritto male: si ignora
  const todayJP = () => fakeToday || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
  const nowJP = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const kmBetween = (a, b) => { const r = x => x * Math.PI / 180; return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2)); };
  // importi scritti all'italiana: "1.500" = millecinquecento, "1.500,50" e "12,5" con la virgola decimale
  // yen: niente decimali, quindi "1,200" (come sugli scontrini giapponesi) è milleduecento
  // anche cifre e ￥ giapponesi a larghezza piena, e "円"
  const numTxt = t => String(t || "").normalize("NFKC").replace(/[\s¥€'’円]/g, "");
  function numRaw(t, yen) {
    t = numTxt(t);
    // solo forme sensate: 1200 · 12,5 · 1.200,50 · 1,200.50 (niente "1e400", "1/2", "-5", "12,5,3", "1.2.3")
    if (!/\d/.test(t) || !(/^\d*([.,]\d*)?$/.test(t) || /^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(t) || /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t))) return NaN;
    const v = parseRaw(t, yen);
    return Number.isFinite(v) && v < 1e9 ? v : NaN;
  }
  // importo: gli yen sono interi, gli euro hanno al massimo 2 decimali (se no è quasi sempre un errore di valuta o di battitura)
  // ("1,000" in euro: mille o uno? meglio chiederlo che sbagliare). Col simbolo dell'altra valuta: si chiede
  const wrongCur = (t, yen) => yen ? /€/.test(t) : /[¥￥円]/.test(t);
  function parseNum(t, yen) {
    const v = numRaw(t, yen); if (wrongCur(t, yen)) return NaN;
    if (yen) return Number.isInteger(v) ? v : NaN;
    const x = numTxt(t); return /[.,]\d{3,}$/.test(x) && !/^[1-9]\d{0,2}(\.\d{3})+$/.test(x) ? NaN : v;
  }
  // cosa dire quando l'importo non va
  function numHint(t, yen) {
    const v = numRaw(t, yen);
    return !String(t || "").trim() || v === 0 ? "Scrivi l'importo" : !(v > 0) ? "Importo non valido: solo cifre, es. 12.000 o 85,50"
      : wrongCur(t, yen) ? (yen ? "È in euro? Tocca €" : "È in yen? Tocca ¥") : yen ? "Gli yen non hanno decimali: se l'importo è in euro, tocca €" : "Al massimo 2 decimali (mille si scrive 1.000)";
  }
  function parseRaw(t, yen) {
    if (yen && /^[1-9]\d{0,2}((\.\d{3})+|(,\d{3})+)$/.test(t)) return +t.replace(/[.,]/g, "");
    if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
    else if (t.includes(",")) t = t.replace(",", ".");
    else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    return parseFloat(t);
  }
  // il luogo è chiuso quel giorno? ("lun", "mar e mer"…)
  // vale anche il nome intero o accorciato ("lunedì", "Lun.", "merc"), con o senza accento; "mar" è martedì, "marzo" no
  // in più (data.js): chiusoFino = chiuso fino a quel giorno compreso, chiusoIl / apertoIl = giorni che fanno eccezione (feste)
  const closedOn = (p, d) => {
    if (!p?.chiuso || typeof p.chiuso !== "string" || !isoDay(d)) return false;
    if (p.apertoIl?.includes(d)) return false;
    if (p.chiusoIl?.includes(d) || p.chiusoFino && d <= p.chiusoFino) return true;
    const plain = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), wd = plain(fmtDay(d, { weekday: "long" }));
    return (plain(p.chiuso).match(/[a-z]+/g) || []).some(w => w.length >= 3 && wd.startsWith(w));
  };
  // "di mar e mer", "fino al 19 marzo", "il 24 feb"
  const closedTxt = (p, d) => p.chiusoFino ? p.chiuso : p.chiusoIl?.includes(d) ? `il ${fmtDay(d, { day: "numeric", month: "short" })}` : `di ${p.chiuso}`;
  const closedPill = (p, d) => `<span class="pill warn">${icon("Clock")} chiuso ${esc(closedTxt(p, d))}!</span>`;
  // numeri interi sempre con il punto delle migliaia (1.500 ¥ come 12.000 ¥)
  const fmtInt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  // euro sempre col punto delle migliaia, come gli yen ("it-IT" da solo scrive 7654,32 ma 12.345,67)
  const fmtEur = v => { const [i, d] = Math.abs(v).toFixed(2).split("."); return (v < 0 && +(i + d) ? "-" : "") + fmtInt(+i) + "," + d; };
  const fmtKm = km => km < .05 ? "qui" : km < .995 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(km < 9.95 ? 1 : 0).replace(".", ",")} km`;   // .995: niente "1000 m"
  const dayIndex = iso => DAYS.indexOf(iso);
  const getDay = iso => (plan[iso] ||= { l: "", n: "", i: [] });
  const dayOf = id => DAYS.filter(d => plan[d]?.i?.includes(id));
  const short = d => fmtDay(d, { day: "numeric", month: "short" });
  // titolo di un giorno senza nome: le zone delle tappe ("Tokyo", "Kyoto e Nara"); "Giorno libero" solo se è vuoto
  function dayTitle(d) {
    const day = plan[d]; if (day?.l) return day.l;
    const ids = (day?.i || []).filter(id => byId[id]); if (!ids.length) return "Giorno libero";   // un luogo che non c'è più non conta
    const zs = [...new Set(ids.map(id => byId[id]?.z).filter(z => z && z !== "altre"))].map(z => zona[z].nome);
    return zs.length ? zs.slice(0, 2).join(" e ") + (zs.length > 2 ? " e dintorni" : "") : `${ids.length} ${ids.length === 1 ? "tappa" : "tappe"}`;
  }
  function dayZone(d) {
    const c = {}; for (const id of plan[d]?.i || []) { const z = byId[id]?.z; if (z) c[z] = (c[z] || 0) + 1; }
    return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }

  // ——— salvataggio + sync ———
  // Spese e prenotazioni: una voce per documento, in cache locale per l'avvio offline.
  const lists = { spese: cleanList("spese", LS.get("spese", [])), prenotazioni: cleanList("prenotazioni", LS.get("prenotazioni", [])), luoghi: cleanList("luoghi", LS.get("luoghi", [])), categorie: cleanList("categorie", LS.get("categorie", [])), allegati: cleanList("allegati", LS.get("allegati", [])), frasi: cleanList("frasi", LS.get("frasi", [])) };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // questo telefono (resta anche cambiando nome o codice): due telefoni con lo stesso nome (iPhone e iPad di Niccolò)
  // non devono credere "proprio" quello che sta facendo l'altro. Le voci vecchie senza "dev" valgono per nome
  const DEV = LS.get("dev", "") || (() => { const d = uid(); LS.set("dev", d, true); return d; })();
  const mineDoc = a => a.dev ? a.dev === DEV : a.by === (me || "?");
  // codice incollato da WhatsApp/Note: via i caratteri invisibili (spazio a larghezza zero, BOM, segni di direzione del testo…), spazi strani → normali.
  // Maiuscole e simboli restano: il codice li distingue
  const cleanCode = c => typeof c === "string" ? c.normalize("NFC").replace(/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, "").replace(/\s/g, " ").trim() : "";
  // nomi che Firestore non accetta per un documento: con questi la sincronizzazione resterebbe in errore per sempre
  const validCode = c => !!c && !c.includes("/") && c !== "." && c !== ".." && !/^__.*__$/.test(c) && new TextEncoder().encode(c).length <= 1500;
  let code = cleanCode(LS.get("code", ""));
  if (!validCode(code)) code = "";
  let pushT;

  // luoghi aggiunti da voi (condivisi): si uniscono a quelli di Wanderlog
  const BASE_N = LUOGHI.length;
  const BASE_OUT = new Set(LUOGHI.filter(p => p.out).map(p => p.id));   // scartati già in Wanderlog
  // luoghi di Wanderlog modificati da voi: si salvano solo le differenze, l'originale resta per poterlo ripristinare
  const EDIT_F = ["n", "jp", "d", "dur", "eur", "pren"];
  const BASE_ORIG = new Map(LUOGHI.slice(0, BASE_N).map(p => [p.id, Object.fromEntries(EDIT_F.map(f => [f, p[f]]))]));
  function mergeCustom() {
    for (const k of customFoto) delete FOTO[k]; customFoto.clear();
    LUOGHI.length = BASE_N;
    for (const k of Object.keys(byId)) if (byId[k].mine) delete byId[k];
    for (let i = 0; i < BASE_N; i++) { const b = LUOGHI[i]; b.out = BASE_OUT.has(b.id); delete b.gone; delete b.edBy; delete b.eurEd; Object.assign(b, BASE_ORIG.get(b.id)); }
    for (const x of lists.luoghi) {
      if (x.edit) {   // testi cambiati da voi su un luogo di Wanderlog
        const b = byId[x.edit]; if (!b || b.mine) continue;
        if (str(x.n).trim()) b.n = str(x.n).trim().slice(0, 80);
        for (const f of ["jp", "d", "dur"]) if (typeof x[f] === "string") b[f] = x[f].slice(0, f === "d" ? 1000 : 80);
        if ("eur" in x) { b.eur = +x.eur > 0 ? +x.eur : undefined; b.eurEd = true; }
        if (typeof x.pren === "boolean") b.pren = x.pren;
        b.edBy = str(x.by) || "voi";
        continue;
      }
      // luogo di Wanderlog eliminato da voi: resta solo tra gli scartati (si può ripristinare), per tutti e quattro
      if (x.hide) { const b = byId[x.hide]; if (b && !b.mine) { b.out = true; b.gone = true; } continue; }
      // luogo vostro: valori sistemati anche se arrivano rovinati o da una versione vecchia (posizione come testo, zona o
      // categoria che non esistono, costo "abc"…); senza nome o senza una posizione vera (niente puntina a 0,0) si scarta
      const num = v => typeof v === "number" ? v : typeof v === "string" && v.trim() ? +v.trim().replace(",", ".") : NaN;
      const n = str(x.n).trim(), lat = num(x.lat), lng = num(x.lng);
      if (!n || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (!lat && !lng) || byId[x.id]) continue;   // byId: mai sopra un luogo di Wanderlog
      const p = { ...x, n: n.slice(0, 80), jp: str(x.jp), d: str(x.d), dur: str(x.dur), addr: str(x.addr), chi: str(x.chi), lat, lng,
        c: Object.hasOwn(CAT, x.c) ? x.c : "esperienza", z: Object.hasOwn(zona, x.z) ? x.z : guessZone(lat, lng), pren: x.pren === true, eur: +x.eur > 0 ? +x.eur : null, ts: +x.ts || 0, mine: true };
      delete p.out; delete p.gone; delete p.edBy;
      LUOGHI.push(p); byId[p.id] = p;
      if (isPhotoUrl(x.img?.u)) { FOTO[p.id] = { u: x.img.u, f: str(x.img.f), h: /^(it|en|ja|commons)$/.test(x.img.h) ? x.img.h : "commons", g: str(x.img.g), a: str(x.img.a).slice(0, 60) }; customFoto.add(p.id); }
    }
  }
  mergeCustom();
  // ultimo stato inviato al server: si inviano solo le differenze rispetto a questo
  // confirmed: ultimo stato che il server ha davvero confermato, salvato sul telefono. Alla partenza della
  // sincronizzazione si riparte da lì: le modifiche al programma che non sono arrivate (database locale rotto,
  // ripartenza "solo in memoria", "Riscarica i dati") risultano ancora da inviare e si rimandano.
  // joinBase: primo codice inserito qui, dati condivisi non ancora letti (vedi joinLocal); join = unire quello fatto senza codice
  let confirmed = LS.get("syncBase", null) || LS.get("joinBase", null);
  if (!confirmed?.plan || typeof confirmed.plan !== "object" || !Array.isArray(confirmed.booked)) confirmed = { plan: clone(plan), booked: [...booked] };
  let synced = { plan: clone(confirmed.plan), booked: [...confirmed.booked] };
  let remoteSeq = 0;   // cresce a ogni stato letto dal server: una conferma arrivata dopo non lo sostituisce con uno più vecchio
  // s non va più modificato (synced e confirmed si sostituiscono, non si cambiano): si salva solo se è diverso
  let confirmedJ = "";
  const markConfirmed = (s, seq) => {
    if (seq !== remoteSeq) return;
    confirmed = s; const j = JSON.stringify(s);
    if (j !== confirmedJ) { confirmedJ = j; try { localStorage.setItem("jp27:syncBase", j); localStorage.setItem("jp27:dataCode", JSON.stringify(code)); localStorage.removeItem("jp27:joinBase"); } catch {} }
  };
  // dati condivisi salvati qui (programma, liste, coda di riserva...): appartengono al viaggio di dataCode. Entrando con un
  // codice diverso si tolgono, così non si vedono (né si rimandano) come se fossero del viaggio nuovo finché non arriva il suo
  const TRIP_KEYS = ["plan", "booked", "lastEdit", "spese", "prenotazioni", "luoghi", "categorie", "allegati", "frasi", "syncBase", "joinBase", "outbox", "docUp", "docOrphan", "docGone", "notifyQ", "dataCode"];
  const forgetTrip = () => { for (const k of TRIP_KEYS) try { localStorage.removeItem("jp27:" + k); } catch {} };
  // telefono con il codice che non ha mai letto i dati dal server, aperto offline: programma e prenotazioni vuoti
  // non vuol dire che non ci siano (non ancora arrivati)
  const notArrived = () => !!code && !navigator.onLine && !localStorage.getItem("jp27:syncBase");
  // impronta dei dati indipendente dall'ordine delle chiavi e dalla versione del server ("at" e "w"):
  // serve a riconoscere gli aggiornamenti di Firestore che non cambiano niente (conferme delle proprie modifiche, passaggio online)
  const sig = v => JSON.stringify(v ?? null, (k, x) => k === "at" || k === "w" ? undefined
    : x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(j => [j, x[j]])) : x);
  // confronto indipendente dall'ordine dei campi: Firestore non lo conserva, e un giorno "uguale ma in
  // ordine diverso" sembrava modificato qui e veniva rimandato, coprendo le modifiche degli altri
  const same = (a, b) => sig(a || null) === sig(b || null);
  const listSig = items => sig([...items].sort((a, b) => String(a.id).localeCompare(String(b.id))));
  function localChanges() {
    const days = {};
    const blank = v => !v || (!v.l && !v.n && !v.i?.length && !v.f?.length && !Object.keys(v.t || {}).length);   // giorno vuoto = come se non ci fosse
    for (const d of new Set([...Object.keys(plan), ...Object.keys(synced.plan)])) if (!same(plan[d], synced.plan[d]) && !(blank(plan[d]) && blank(synced.plan[d]))) days[d] = plan[d] || { l: "", n: "", i: [] };
    return { days, add: [...booked].filter(x => !synced.booked.includes(x)), rem: synced.booked.filter(x => !booked.has(x)) };
  }
  // Un giorno cambiato non si invia intero (chi arriva per ultimo cancellerebbe le tappe aggiunte intanto dagli
  // altri, anche da offline): si inviano le singole operazioni, che Firestore applica sopra le modifiche degli altri.
  // i: tappe aggiunte/tolte una per una · o: l'ordine intero, solo se cambia (vedi inOrder) · f: spunte · t: orari per tappa
  function dayOps(a = {}, b = {}) {
    const op = { set: {}, add: {}, rem: {}, t: {} }, ai = a.i || [], bi = b.i || [];
    const kept = bi.filter(x => ai.includes(x)), added = bi.filter(x => !ai.includes(x)), gone = ai.filter(x => !bi.includes(x));
    if (added.length) op.add.i = added; if (gone.length) op.rem.i = op.rem.o = gone;   // tolta anche dall'ordine: se torna, va dove la si rimette
    if (sig(kept) !== sig(ai.filter(x => bi.includes(x))) || sig(bi) !== sig([...kept, ...added])) op.set.o = bi;
    const af = a.f || [], bf = b.f || [];
    if (bf.some(x => !af.includes(x))) op.add.f = bf.filter(x => !af.includes(x));
    if (af.some(x => !bf.includes(x))) op.rem.f = af.filter(x => !bf.includes(x));
    for (const k of new Set([...Object.keys(a.t || {}), ...Object.keys(b.t || {})])) if (a.t?.[k] !== b.t?.[k]) op.t[k] = b.t?.[k] ?? null;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!["i", "f", "t", "o"].includes(k) && !same(a[k], b[k])) op.set[k] = b[k] ?? "";
    return op;
  }
  // unisce un giorno cambiato qui (mine) e dagli altri (theirs) partendo dall'ultima versione comune (base):
  // restano le tappe aggiunte da entrambi, spariscono quelle tolte da almeno uno
  // join: tappe fatte qui prima del codice che si aggiungono al programma condiviso: titolo e note degli altri restano
  function mergeDay(base = {}, mine = {}, theirs = {}, join = false) {
    const out = { l: "", n: "", ...theirs };
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) if (!["i", "f", "t"].includes(k) && !same(base[k], mine[k]) && !(join && theirs[k])) out[k] = mine[k] ?? "";
    const pick = (b, m, t) => x => (m.includes(x) || t.includes(x)) && !(b.includes(x) && (!m.includes(x) || !t.includes(x)));
    const b = base.i || [], m = mine.i || [], t = theirs.i || [], keep = pick(b, m, t);
    const reordered = sig(m.filter(x => b.includes(x))) !== sig(b.filter(x => m.includes(x)));
    const [first, second] = reordered ? [m, t] : [t, m], i = first.filter(keep);
    second.forEach((x, k) => {
      if (!keep(x) || i.includes(x)) return;
      const next = second.slice(k + 1).find(y => i.includes(y));   // prima della tappa che la segue dall'altra parte, se no in fondo
      i.splice(next ? i.indexOf(next) : i.length, 0, x);
    });
    out.i = i;
    const bf = base.f || [], mf = mine.f || [], tf = theirs.f || [];
    if (mine.f || theirs.f) out.f = [...new Set([...tf, ...mf])].filter(pick(bf, mf, tf));
    const tt = { ...theirs.t };
    for (const k of new Set([...Object.keys(base.t || {}), ...Object.keys(mine.t || {})])) if (base.t?.[k] !== mine.t?.[k]) { if (mine.t?.[k]) tt[k] = mine.t[k]; else delete tt[k]; }
    if (Object.keys(tt).length || theirs.t) out.t = tt;
    return out;
  }
  function pushChanges() {
    const ch = localChanges();
    if (!Object.keys(ch.days).length && !ch.add.length && !ch.rem.length) return;
    const days = Object.fromEntries(Object.keys(ch.days).map(d => [d, dayOps(synced.plan[d], plan[d])]));
    const sent = { plan: clone(plan), booked: [...booked] }, seq = remoteSeq;
    sync.patch({ ...ch, days, by: me || "?" }).then(ok => { if (ok) markConfirmed(sent, seq); });
    synced = sent;
  }
  function savePlan() {
    LS.set("plan", plan); LS.set("booked", [...booked]);
    lastEdit = { by: me || "?", at: Date.now() }; LS.set("lastEdit", lastEdit);
    if (sync) { clearTimeout(pushT); pushT = setTimeout(pushChanges, 400); }
  }
  // Coda di riserva: ogni voce scritta resta annotata qui finché il server non la conferma. La coda di Firestore
  // da sola non basta: si perde se l'IndexedDB di Safari si rompe (modalità "solo in memoria") e l'app viene chiusa,
  // o se si salva prima che la sincronizzazione parta.
  // Le voci rimaste da prima (app chiusa prima della conferma) non si rimandano alla cieca: si aspetta la prima
  // lettura dal server (onServer) e si rimandano solo se lì la voce è ancora quella su cui si era fatta la modifica.
  // Così una conferma persa non sovrascrive le modifiche fatte nel frattempo dagli altri.
  // Ogni scrittura porta un codice casuale "w", salvato nella voce: il server dice così con certezza quale
  // scrittura ha per ultima. Nella coda: w = codice di questa scrittura, bw = codice della voce su cui si è fatta
  // la modifica ("" = voce nuova, null = senza codice: vale ba, il suo "at"), own = codici delle nostre scritture
  // precedenti non confermate, od = prima c'era una nostra eliminazione non confermata.
  // (Con l'"at" del server la base salvata sul telefono poteva essere vecchia e la modifica veniva scartata.)
  // Ogni voce ricorda il codice del viaggio: con un codice diverso non si manda. Senza codice non si annota niente.
  const outbox = LS.get("outbox", {});
  let outboxSaving = false, toCheck = new Set();
  // un solo salvataggio per giro: ripristinare un backup accoda centinaia di voci di fila
  const saveOutbox = () => { if (outboxSaving) return; outboxSaving = true; queueMicrotask(() => { outboxSaving = false; LS.set("outbox", outbox); }); };
  function sendQueued(key) {
    const o = outbox[key];
    if (!o || !sync || !code) return;   // senza codice (rifiutato, in attesa di quello giusto) la voce resta
    if ((o.c ?? code) !== code) { delete outbox[key]; saveOutbox(); return; }   // di un altro viaggio
    const s = sync;
    (o.op === "put" ? s.put(o.name, o.item, o.rm) : s.del(o.name, o.id)).then(ok => {
      if ((ok === true || ok === "drop") && outbox[key] === o) { delete outbox[key]; saveOutbox(); }   // se nel frattempo è cambiata, resta l'ultima
    });
  }
  // "at" di Firestore (Timestamp, o la sua copia salvata sul telefono) → millisecondi; 0 = assente (solo voci vecchie)
  const atMs = x => x && x.seconds != null ? x.seconds * 1000 + Math.floor((x.nanoseconds || 0) / 1e6) : 0;
  // liste già lette dal server in questa sessione: solo da lì l'"at" delle voci è quello attuale
  const fromSrv = new Set();
  // codice della voce su cui si fa la modifica: "" = non c'è ancora, null = c'è ma senza codice (scritta da una versione vecchia)
  const baseW = x => x ? (typeof x.w === "string" ? x.w : null) : "";
  // per le voci senza codice: il loro "at" (0 = non noto, la copia sul telefono può essere vecchia)
  const baseAt = (name, x) => x && typeof x.w !== "string" && fromSrv.has(name) ? atMs(x.at) : 0;
  // base: la voce com'era prima della modifica (undefined = non c'era)
  function queue(o, base) {
    if (!code) return;
    const key = o.name + "/" + (o.id || o.item.id), prev = outbox[key];
    toCheck.delete(key);
    // una modifica precedente non ancora confermata: la base resta quella, e se la precedente arriva al server
    // (il suo codice è in own) questa va rimandata, non considerata fatta
    let bw = baseW(base), ba = baseAt(o.name, base);
    if (prev) {
      if ("bw" in prev) { bw = prev.bw; ba = prev.ba || 0; }
      else if ("b" in prev) { bw = prev.b > 0 ? null : ""; ba = prev.b; }   // annotata dalla versione 126
      else { bw = null; ba = 0; }   // dalla 125 o prima: base non nota
    }
    const own = prev ? [...(prev.own || []), prev.item?.w].filter(Boolean).slice(-200) : [];
    // od: una nostra eliminazione non confermata, la voce che manca sul server può averla tolta lei
    const od = !!prev && (prev.op === "del" || !!prev.od);
    outbox[key] = { ...o, c: code, t: Date.now(), bw, ba, own, ...(od && { od }) }; saveOutbox(); sendQueued(key);
  }
  // la voce si scrive campo per campo (non sostituita intera): i campi che qui non si conoscono restano come sul server.
  // Es. una spesa eliminata da un altro mentre qui la si modificava offline resta nel cestino, con la modifica.
  // rm = campi da togliere: c'erano nella voce su cui si è fatta la modifica (o in una precedente non confermata) e ora no
  const queuePut = (name, item, base) => {
    const { at, ...rest } = item, prev = outbox[name + "/" + item.id];
    const rm = [...new Set([...Object.keys(base || {}), ...(prev?.op === "put" && prev.rm || [])])].filter(k => k !== "at" && k !== "id" && !(k in rest));
    queue({ op: "put", name, item: rest, ...(rm.length && { rm }) }, base);
  };
  const queueDel = (name, id, base) => queue({ op: "del", name, id }, base);
  // all'avvio della sincronizzazione: le voci rimaste aspettano la prima lettura dal server
  const checkOutbox = () => { toCheck = new Set(Object.keys(outbox)); };
  // srv: id → { w, at } della voce sul server (null = ancora in coda in Firestore); voce assente = non c'è sul server
  function onServer(name, srv) {
    fromSrv.add(name);
    for (const key of toCheck) {
      const o = outbox[key];
      if (o && o.name !== name) continue;
      toCheck.delete(key);
      if (!o) continue;
      const id = o.id || o.item.id, there = srv.has(id), raw = srv.get(id);
      let done;
      // ancora nella coda di Firestore (database locale): non ci si fida, si rimanda (la stessa scrittura, rifarla non cambia niente)
      if (there && raw === null) done = false;
      else if ("bw" in o) {
        if (o.op === "put" && there && raw.w === o.item.w) done = true;   // arrivata
        // del: già tolta · put: tolta da altri dopo che c'era (se non l'abbiamo tolta noi, es. eliminata e poi "Annulla")
        else if (!there) done = o.op === "del" || !o.od && (typeof o.bw === "string" ? o.bw !== "" : o.ba > 0);
        else if (o.own?.includes(raw.w)) done = false;   // c'è una nostra scrittura precedente: si rimanda
        // voce senza codice: cambiata da altri se l'"at" non è più quello della base (base non nota: si rimanda)
        else if (o.bw === null) done = o.ba > 0 && atMs(raw.at) !== o.ba;
        else done = raw.w !== o.bw;   // c'è ancora la base: si rimanda · altrimenti cambiata da altri: vale la loro
      }
      else if (!("b" in o)) {   // voce annotata dalla versione 125 o prima: confronto con l'ora, come allora
        const t = there ? atMs(raw.at) : undefined;
        done = o.op === "put" ? t !== undefined && t >= o.t : t === undefined || t >= o.t;
      }
      else done = !there ? o.op === "del" || o.b > 0 : atMs(raw.at) !== o.b;   // versione 126: confronto con l'"at" di allora
      if (done) { delete outbox[key]; saveOutbox(); } else sendQueued(key);
    }
  }
  const ADD_WAIT = 2e4, addGone = new Map();   // avvisi delle spese nuove (vedi notifyOthers)
  // keepBy: "Annulla" rimette la voce com'era, con il suo autore (non chi tocca Annulla)
  function putItem(name, item, keepBy) {
    item = { ...item, id: item.id || uid(), by: (keepBy && item.by) || me || "?", w: uid() };
    const arr = lists[name], k = arr.findIndex(x => x.id === item.id), base = arr[k];
    if (k < 0) markFresh(item.id);
    k >= 0 ? (arr[k] = item) : arr.push(item);
    LS.set(name, arr); queuePut(name, item, base);
    if (name === "luoghi") mergeCustom();
    if (name === "spese") addNotifyFollows(item);
    return item;
  }
  function delItem(name, id) {
    const base = lists[name].find(x => x.id === id);
    lists[name] = lists[name].filter(x => x.id !== id); LS.set(name, lists[name]); queueDel(name, id, base);
    if (name === "luoghi") mergeCustom();
  }
  // si sta scrivendo in un campo della pagina: l'aggiornamento aspetta, per non perdere il testo
  const typingNow = () => { const a = document.activeElement; return !!a && a.isConnected && (a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a.tagName === "INPUT" && !/checkbox|radio|button|submit|range|switch/.test(a.type))); };
  function remoteChanged() {
    const a = document.activeElement;
    if (!typingNow() && !sheetOpen() && !reordering) rerender(); else pendingRemote = true;
  }
  function onRemote(data, first) {
    if (!data) {
      if (first) { const sent = { plan: clone(plan), booked: [...booked] }, seq = remoteSeq; sync.pushMain({ ...sent, by: me || "?" }).then(ok => { if (ok) markConfirmed(sent, seq); }); synced = sent; }
      return;
    }
    // tiene le modifiche locali non ancora inviate, prende tutto il resto dal server: un giorno cambiato da
    // entrambe le parti si unisce tappa per tappa, così non si perde né la modifica di qui né quella degli altri
    const mine = localChanges(), base = synced.plan, join = !!confirmed.join;
    const remote = cleanPlan(data.plan);
    synced = { plan: clone(remote), booked: [...(Array.isArray(data.booked) ? data.booked : [])] };
    remoteSeq++; markConfirmed(synced, remoteSeq);   // senza scritture in sospeso: è lo stato del server
    const nextPlan = { ...remote };
    for (const d of Object.keys(mine.days)) nextPlan[d] = mergeDay(base[d], plan[d] || { l: "", n: "", i: [] }, remote[d], join);
    const nextBooked = new Set([...(Array.isArray(data.booked) ? data.booked : []).filter(x => !mine.rem.includes(x)), ...mine.add]);
    if (Object.keys(mine.days).length || mine.add.length || mine.rem.length) { clearTimeout(pushT); pushT = setTimeout(pushChanges, 400); }
    // niente di nuovo (es. conferma della propria modifica): la pagina resta com'è, senza ricostruirla
    if (sig(nextPlan) === sig(plan) && sig([...nextBooked].sort()) === sig([...booked].sort())) return;
    plan = nextPlan; booked = nextBooked;
    lastEdit = { by: data.by, at: data.at?.toMillis?.() || Date.now() };
    LS.set("plan", plan); LS.set("booked", [...booked]); LS.set("lastEdit", lastEdit);
    remoteChanged();
  }
  function onList(name, items) {
    items = cleanList(name, items);
    // documento allegato da qui ed eliminato da un altro mentre le pagine erano ancora in viaggio (rete lenta, PDF grande):
    // la sua cancellazione può arrivare al server prima delle pagine, che resterebbero lì per sempre. Le ritoglie chi le ha
    // mandate: le scritture di un telefono arrivano in ordine, quindi dopo le sue pagine. Solo voci già viste sul server
    // ("at"): una appena allegata qui e non ancora arrivata non è stata eliminata
    if (name === "allegati") {
      const ids = new Set(items.map(a => a.id));
      for (const a of lists.allegati) if (!ids.has(a.id) && a.at != null && (mineDoc(a) || a.id in docUp)) {
        if (a.id in docUp) { delete docUp[a.id]; LS.set("docUp", docUp); }
        for (let k = 0; k < a.pagine; k++) sync?.delPage(a.id, k);
      }
    }
    if (name === "allegati") setTimeout(prefetchDocs, 1500);   // anche all'avvio: scarica quelli che mancano su questo telefono
    if (name === "allegati" || name === "prenotazioni") setTimeout(sweepDocs, 2000);
    // stessi dati: nessuna ricostruzione, ma si salva lo stesso (cambiano "at" e "w", che servono alla coda di riserva)
    if (listSig(items) === listSig(lists[name])) { lists[name] = items; LS.set(name, items, true); return; }
    lists[name] = items; LS.set(name, items);
    if (name === "luoghi") mergeCustom();
    if (name === "spese" && T.notifyUrl && code) addNotifyRemote(items);
    remoteChanged();
  }
  // codice appena rifiutato: torna nel campo (si corregge solo l'errore) finché l'app resta aperta, anche dopo il ricaricamento
  let badCode = "", oldCode = false; try { badCode = sessionStorage.getItem("jp27:badCode") || ""; } catch {}
  function setSync(s, err) {
    if (s === "online" && syncStatus !== "online") { onlineSince = Date.now(); setTimeout(sweepDocs, 11e3); }
    syncStatus = s;
    if (s === "online") serverAt = Date.now();
    if (err) { console.warn("Sincronizzazione:", err.code || "", err.message || err); syncErr = `${err.code || ""} ${err.message || err}`.trim().slice(0, 160); }
    // errore del database locale (non di permessi): si riparte subito senza la copia su disco
    if (err && !["permission-denied", "invalid-argument"].includes(err.code) && sync && !syncMemory) {
      syncMemory = true; const old = sync; sync = null; syncStarting = false;
      old.stop?.().finally(() => startSync());
      return;
    }
    const ds = $("#dsync"); if (ds) ds.textContent = s === "online" ? "Sincronizzato" : "In attesa di rete";   // Giorni aperto: lo stato cambia senza ridisegnare
    const el = $("#syncdot");
    el.hidden = false; el.className = "sync-dot" + (s === "online" ? " on" : s === "offline" ? "" : " err");
    el.title = s === "online" ? "Dati condivisi: sincronizzati" : s === "offline" ? "Offline: le modifiche partiranno appena torna la rete" : "Errore di sincronizzazione: le modifiche restano su questo telefono. Chiudi e riapri l'app per riprovare";
    el.setAttribute("aria-label", el.title);
  }
  // Lettura rifiutata dal server. Codice sbagliato, ma anche solo una raccolta che le regole non permettono, regole
  // in aggiornamento… Prima il codice si toglieva a ogni rifiuto, anche durante il viaggio. Ora si chiede al server il
  // documento principale: se lo dà il codice va bene (si riparte dopo un po'); se lo nega è il codice, ma uno che qui
  // ha già funzionato si toglie solo se lo nega ancora dopo un minuto e mezzo (rifiuto passeggero)
  let denying = null, deniedN = 0, syncDead = false;
  function onDenied(err) {
    setSync("error", err);
    if (denying || !sync || !code) return;
    const s = sync, c = code, known = LS.get("dataCode", "") === c;
    denying = (async () => {
      for (const wait of known ? [0, 20e3, 70e3] : [0]) {
        await new Promise(r => setTimeout(r, wait));
        let r = await s.check();
        while (r === "net" && s === sync) { await new Promise(ok => addEventListener("online", ok, { once: true })); r = await s.check(); }   // si riprova con la rete
        if (s !== sync || c !== code) return;
        if (r === "ok") {   // non è il codice: le letture rifiutate sono ferme, si riparte (sempre più di rado se si ripete)
          const d = Math.min(3e5, 15e3 * 2 ** deniedN++);
          setTimeout(() => { if (s === sync) { sync = null; syncStarting = false; s.stop().finally(() => startSync()); } }, d);
          return;
        }
      }
      rejectCode();
    })().finally(() => { denying = null; });
  }
  // codice rifiutato davvero: si ferma la sincronizzazione (niente più tentativi con quel codice) e si chiede di nuovo.
  // Coda delle modifiche e allegati da caricare restano sul telefono: ripartono quando si rimette il codice
  function rejectCode() {
    toast("Codice del viaggio non valido");
    badCode = code; try { sessionStorage.setItem("jp27:badCode", code); } catch {}
    code = ""; LS.set("code", ""); setTimeout(() => askWho(true), 400);
    const old = sync; sync = null; syncStarting = false; syncDead = !!old; old?.stop();
    // dati condivisi mai visti: con il codice giusto si richiede se aggiungere quello fatto qui
    if (!localStorage.getItem("jp27:syncBase")) { try { localStorage.removeItem("jp27:joinBase"); } catch {} confirmed = { plan: clone(plan), booked: [...booked] }; }
    render();
  }
  $("#syncdot").onclick = e => toast(e.currentTarget.title);   // sul telefono il "title" non si vede: lo dice un tocco
  let syncStarting = false, syncMemory = false;
  // codici del viaggio non più validi (solo l'impronta SHA-256, non il codice): chi li ha ancora vedrebbe una copia
  // vecchia e separata dei dati, quindi l'app chiede quello nuovo
  const OLD_CODES = ["ae6340d0ffd1d8264fbf407d23b3194108226a8a5fe2c6b56d4035f9c14828f3"];
  async function isOldCode(c) {
    try { const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c))); return OLD_CODES.includes([...h].map(b => b.toString(16).padStart(2, "0")).join("")); }
    catch { return false; }
  }
  // Primo codice su questo telefono (dati condivisi mai arrivati): quello fatto qui senza codice (tappe, spunte, luoghi,
  // fogli) non si unisce e non si perde in silenzio, si chiede. Prima si univa solo quello fatto dall'ultima apertura
  // dell'app (col titolo del giorno sopra quello degli altri) e il resto spariva. false = intanto il codice è cambiato
  async function joinLocal() {
    if (localStorage.getItem("jp27:syncBase") || localStorage.getItem("jp27:joinBase")) return true;
    const c = code, days = Object.values(plan).filter(d => d.i?.length || d.l || d.n);
    const tappe = days.reduce((a, d) => a + (d.i?.length || 0), 0);
    const own = Object.fromEntries(["luoghi", "allegati", "categorie", "frasi"].map(n => [n, lists[n].filter(x => x.at == null)]));   // "at": dal server
    const parts = [tappe ? `${nOf(tappe, "tappa", "tappe")} in ${nOf(days.length, "giorno", "giorni")}` : days.length ? nOf(days.length, "giorno con titolo o note", "giorni con titolo o note") : "",
      booked.size ? nOf(booked.size, "spunta «prenotato»", "spunte «prenotato»") : "", own.luoghi.length ? nOf(own.luoghi.length, "luogo", "luoghi") : "",
      own.allegati.length ? nOf(own.allegati.length, "foglio", "fogli") : "", own.categorie.length ? nOf(own.categorie.length, "categoria", "categorie") : "", own.frasi.length ? nOf(own.frasi.length, "frase", "frasi") : ""].filter(Boolean);
    let yes = false;
    if (parts.length) {
      yes = await ask({ title: "Aggiungo quello che hai fatto qui?", text: `Prima del codice, su questo telefono hai aggiunto ${parts.join(", ")}. Si aggiunge al viaggio condiviso, senza cancellare niente degli altri. Se no, resta solo quello condiviso.`, ok: "Aggiungi", no: "No" });
      if (code !== c) return false;
      LS.set("preJoin", { plan: clone(plan), booked: [...booked], lists: own, t: Date.now() });   // copia di riserva, in ogni caso
    }
    // sì: si parte da un programma vuoto, così tutto quello di qui risulta da inviare · no: vale quello condiviso
    confirmed = yes ? { plan: {}, booked: [], join: 1 } : { plan: clone(plan), booked: [...booked] };
    LS.set("joinBase", confirmed);
    for (const [n, xs] of Object.entries(own)) for (const x of xs) {
      if (yes) queuePut(n, x);
      else if (n === "allegati") delete docUp[x.id];   // file di un foglio che non si aggiunge: non si carica
    }
    if (!yes) LS.set("docUp", docUp);
    return true;
  }
  async function startSync() {
    if (!window.FIREBASE || !code || sync || syncStarting) return;
    syncStarting = true;
    if (await isOldCode(code)) {
      syncStarting = false; code = ""; oldCode = true; LS.set("code", ""); LS.set("skipCode", false);
      toast("Il codice del viaggio è cambiato: inserisci quello nuovo");
      setTimeout(() => askWho(true), 600); render();
      return;
    }
    if (!(await joinLocal())) { syncStarting = false; return; }
    // si riparte dall'ultimo stato confermato: quello che era stato inviato senza conferma si rimanda
    synced ={ plan: clone(confirmed.plan), booked: [...confirmed.booked] };
    import("./sync.js").then(m => { sync = m.start(window.FIREBASE, code, { main: onRemote, list: onList, server: onServer, status: setSync, denied: onDenied, recreate: () => sync.pushMain({ plan, booked: [...booked], by: me || "?" }) }, { memory: syncMemory }); checkOutbox(); uploadDocs(); dataVer++; if (location.hash.startsWith("#giorni") && !sheetOpen() && !reordering) keepScroll(render); }).catch(err => { syncStarting = false; setSync("error", err); });
  }

  // ricerca tollerante: ignora accenti (ō → o), trattini, apostrofi e maiuscole; ogni parola deve comparire
  const fold = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-'’·.]/g, "");
  const matches = (text, q) => { const h = fold(text).replace(/\s+/g, ""); return fold(q).split(/\s+/).filter(Boolean).every(w => h.includes(w)); };

  // posizione negata (permesso tolto): dire dove riattivarla, se no il pulsante sembra rotto
  const geoFail = err => toast(err?.code === 1 ? "Posizione non permessa: attivala in Impostazioni › Privacy e sicurezza › Localizzazione › Siti web di Safari, poi chiudi e riapri l'app" : err?.code === 3 ? "La posizione non arriva: riprova all'aperto" : "Non riesco a leggere la posizione");

  // ——— link Google Maps ———
  // la parte tra parentesi resta (es. 「ハリー・ポッター カフェ（赤坂）」: senza il quartiere Google può scegliere un altro posto);
  // nome giapponese tolto a mano: le coordinate, non il nome italiano che Google spesso non trova
  const q = p => p.mine ? `${p.lat},${p.lng}` : String(p.jp || "").replace(/[（）()]/g, " ").replace(/\s+/g, " ").trim() || (Number.isFinite(+p.lat) && Number.isFinite(+p.lng) ? `${p.lat},${p.lng}` : p.n);
  const gmSearch = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q(p))}`;
  const gmDir = p => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q(p))}&travelmode=transit`;
  // Google Maps prende al massimo 11 punti (partenza, 9 intermedi, arrivo): oltre, il percorso si ferma all'11ª tappa
  // invece di saltarne alcune in mezzo (vedi routeStops)
  const ROUTE_MAX = 11;
  const gmRoute = ids => {
    ids = ids.filter(id => byId[id]).slice(0, ROUTE_MAX); const ps = ids.map(id => q(byId[id]));
    if (ps.length < 2) return ps.length ? gmSearch(byId[ids[0]]) : null;
    const wp = ps.slice(1, -1).join("|");
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(ps[0])}&destination=${encodeURIComponent(ps.at(-1))}${wp ? "&waypoints=" + encodeURIComponent(wp) : ""}&travelmode=walking`;
  };
  function hop(a, b) {
    const R = 6371, r = x => x * Math.PI / 180;
    const km = 2 * R * Math.asin(Math.sqrt(Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2));
    if (km < 1.4) return `${icon("Footprints")} ~${Math.max(2, Math.round(km * 1.3 / 4.5 * 60))} min a piedi`;
    if (km < 60) return `${icon("TrainFront")} ~${km.toFixed(km < 10 ? 1 : 0).replace(".", ",")} km · metro / treno`;
    return `${icon("TrainFront")} trasferimento · ~${Math.round(km)} km`;
  }

  // ——— animazioni ———
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let freshId = null, freshT;
  function markFresh(id) { freshId = id; clearTimeout(freshT); freshT = setTimeout(() => (freshId = null), 1200); }
  // richiude lo spazio di un elemento prima di toglierlo
  function collapse(el) {
    if (!el || reduceMotion()) return Promise.resolve();
    const h = el.getBoundingClientRect().height;
    el.style.height = h + "px"; el.style.overflow = "hidden"; void el.offsetHeight;
    el.style.transition = "height .22s cubic-bezier(.32, .72, 0, 1), opacity .18s"; el.style.height = "0px"; el.style.opacity = "0";
    return new Promise(r => setTimeout(r, 220));
  }
  // numeri che salgono fino al valore e barre che si riempiono (solo quando si entra in una pagina)
  function playIntro(root = view) {
    if (reduceMotion()) return;
    $$("[data-count]", root).forEach(el => {
      const to = +el.dataset.count, fmt = el.dataset.fmt, t0 = performance.now(), dur = 750;
      const show = v => el.textContent = fmt === "eur" ? eurF(v) : fmt === "eur±" ? eurPM(v) : fmtInt(v);
      if (!to) return;
      let done = false;
      const step = () => { if (done) return; const k = Math.min(1, Math.max(0, (performance.now() - t0) / dur)), e = 1 - Math.pow(1 - k, 3); show(to * e); if (k < 1) requestAnimationFrame(step); else done = true; };
      show(0); requestAnimationFrame(step);
      setTimeout(() => { done = true; show(to); }, dur + 60);   // valore giusto garantito anche se i fotogrammi si fermano
    });
    if (root.animate) $$(".progress i", root).forEach((el, i) => el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: 700, delay: 60 + i * 40, easing: "cubic-bezier(.32, .72, 0, 1)", fill: "backwards" }));
  }

  // ——— ui helpers ———
  let toastT;
  // avviso in basso: scheda scura con icona, testo su una o due righe e, se si può, "Annulla" con il tempo che scorre
  function toast(msg, undo) {
    const t = $("#toast"), ok = /✓\s*$/.test(msg), text = String(msg).replace(/\s*✓\s*$/, "");
    const kind = undo ? "del" : ok ? "ok" : /offline|rete|connession/i.test(text) ? "net" : "info";
    const ic = { del: "Trash2", ok: "Check", net: "CloudOff", info: "Sparkles" }[kind], ms = undo ? 5000 : Math.min(6000, 1800 + text.length * 35);   // i messaggi lunghi (es. come riattivare la posizione) restano di più
    t.className = "toast " + kind + (undo ? " act" : "");
    t.innerHTML = `<span class="tic">${icon(ic)}</span><span class="tmsg">${esc(text)}</span>${undo ? `<button class="undo">Annulla</button><i class="tbar" style="animation-duration:${ms}ms"></i>` : ""}`;
    t.hidden = false;
    if (undo || ok) buzz();
    const hide = () => { if (t.hidden) return; t.classList.add("out"); toastT = setTimeout(() => { t.hidden = true; t.classList.remove("out"); }, reduceMotion() ? 0 : 220); };
    if (undo) t.querySelector(".undo").onclick = e => { e.stopPropagation(); clearTimeout(toastT); hide(); buzz(); undo(); };
    t.onclick = () => { clearTimeout(toastT); hide(); };   // un tocco lo chiude
    clearTimeout(toastT); toastT = setTimeout(hide, ms);
  }
  const sheet = $("#sheet"), sheetCard = $(".sheet-card");
  let sheetOnClose = null;
  // schede e finestre aperte: NON entrano nella cronologia (non sono pagine nuove). Si chiudono
  // trascinandole giù o con la X, e lo swipe indietro dal bordo non le tocca
  const layers = [];
  function pushLayer(close) { layers.push(close); }
  function dropLayer(close) { const k = layers.lastIndexOf(close); if (k >= 0) layers.splice(k, 1); }
  // cronologia a forma di app: sotto c'è sempre e solo la pagina principale della sezione; sopra, al massimo,
  // la sottopagina di Utility. Così "indietro" (swipe di iOS, tasto Android, il nostro swipe)
  // risale dentro la sezione e non salta mai a sezioni o giorni visti prima
  let subPushed = false, pendingGo = null;
  // da dove si è entrati in una sottopagina di Utility (es. Oggi › Prenotazioni): "indietro" riporta lì
  let subFrom = "#utility";
  const isSub = h => /^#utility\/./.test(h);
  // cambia indirizzo e pagina subito, senza aspettare "hashchange" (su iPhone non sempre arriva)
  function setUrl(h, push) { history[push ? "pushState" : "replaceState"](null, "", h); navigate(); }
  // App dalla schermata Home: niente passi nella cronologia. Altrimenti, sui nuovi iPhone, lo scorrimento dal bordo fa
  // partire ANCHE l'"indietro" di iOS (un'istantanea di tutto lo schermo) insieme al nostro: pagine doppie o triple.
  // "Indietro" lo gestisce l'app (‹ in alto e scorrimento dal bordo), che sa sempre dove riportare
  const noHistory = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  function land(h) {
    if (noHistory()) { const cur = location.hash || "#oggi"; if (isSub(h) && !isSub(cur)) subFrom = cur; subPushed = false; setUrl(h, false); return; }
    if (isSub(h)) { const cur = location.hash || "#oggi"; if (!isSub(cur)) subFrom = cur; subPushed = true; setUrl(h, true); }
    else setUrl(h, false);
  }
  function go(h) {
    // Mappe offline è solo una scheda: si apre sopra la pagina dove si è, senza cambiare indirizzo
    // (se no, chiusa la scheda, l'indirizzo restava #utility/mappe e ritoccarla non faceva più niente)
    if (h === "#utility/mappe") { openOfflineMaps(); return; }
    const cur = location.hash || "#oggi";
    // stessa pagina: chiude la scheda aperta, altrimenti torna in cima (come ritoccare la scheda attiva su iPhone)
    if (h === cur) { if (sheetOpen()) closeSheet(); else SC.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" }); return; }
    if (noHistory()) { if (cur === "#utility" && isSub(h)) subFrom = "#utility"; land(h); return; }
    if (cur === "#utility" && isSub(h)) { subFrom = "#utility"; subPushed = true; setUrl(h, true); return; }
    if (!subPushed) { land(h); return; }
    subPushed = false; pendingGo = h; history.back();
    // rete di sicurezza: se la cronologia non risponde (passo già tolto), si va comunque alla pagina
    setTimeout(() => { if (pendingGo === h) { pendingGo = null; land(h); } }, 700);
  }
  addEventListener("popstate", () => {
    if (pendingGo) { const h = pendingGo; pendingGo = null; if (h !== (location.hash || "#oggi")) land(h); }
  });
  // tutti i link interni passano da go()
  document.addEventListener("click", e => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || e.defaultPrevented || a.target || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); go(a.getAttribute("href"));
  });
  let sheetT = null, sheetVer = 0, sheetSnap = "", fitViewport = null, tapShield = 0;
  // doppio tocco veloce (es. su Salva): il secondo tocco arriva mentre la scheda scende e passerebbe alla pagina sotto
  // (barra in basso, un'altra spesa…). Per un attimo dopo la chiusura i tocchi fuori dalla scheda non fanno niente
  document.addEventListener("click", e => { if (Date.now() < tapShield && !sheetCard.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  const sheetOpen = () => !sheet.hidden && !sheet.classList.contains("closing");
  // dentro una scheda già aperta: "push" (avanti, es. Modifica) o "pop" (indietro, es. Annulla/Salva) fanno scorrere il contenuto
  let sheetNav = "";
  const inSheet = (dir, fn) => { sheetNav = dir; fn(); sheetNav = ""; };
  function openSheet(html, onMount, onClose) {
    const nav = sheetOpen() ? sheetNav : ""; sheetNav = "";
    if (!sheetOpen()) sheetVer = dataVer;   // riaperta da dentro (es. dopo una modifica): conta da quando si è aperta la prima volta
    clearTimeout(sheetT); if (sheet.hidden) sheetCard.style.animation = ""; sheet.classList.remove("closing"); $(".sheet-bg").style.opacity = ""; sheetCard.style.transition = ""; fitViewport?.();
    if (!layers.includes(sheetLayer)) pushLayer(sheetLayer);
    $("#sheet-body").innerHTML = html; sheet.hidden = false; SC.classList.add("locked");
    // VoiceOver: il foglio si presenta col suo titolo
    const h2 = $("#sheet-body h2"); if (h2) { h2.id ||= "sheet-title"; sheetCard.setAttribute("aria-labelledby", h2.id); } else sheetCard.removeAttribute("aria-labelledby");
    if (nav) { const b = $("#sheet-body"); b.classList.remove("push", "pop"); void b.offsetWidth; b.classList.add(nav); }
    sheetCard.scrollTop = 0; sheetCard.style.transform = "";
    lazyScan();
    sheetOnClose = onClose || null;
    onMount?.($("#sheet-body"));
    sheetSnap = sheetFields();
  }
  // campi della scheda così come si è aperta: chiudendola (trascinando giù, toccando fuori, ✕ o Annulla) con qualcosa
  // di scritto e non salvato si chiede prima di buttarlo, come fanno le schede di iOS. Salva chiude senza chiedere.
  // [data-unsaved]: cose già fatte nella scheda che andrebbero perse anche loro (es. documenti allegati a una prenotazione nuova)
  const sheetFields = () => $$("#sheet-body input:not([type=search]):not([type=file]), #sheet-body textarea, #sheet-body select, #sheet-body [data-unsaved]")
    .map(i => i.dataset.unsaved ?? (i.type === "checkbox" || i.type === "radio" ? i.checked : i.value)).join("\u0001");
  // true se si può lasciare la scheda: niente di modificato, oppure si è scelto di ignorarlo
  const canLeave = async () => sheetFields() === sheetSnap || await ask({ title: "Ignorare le modifiche?", text: "Quello che hai scritto non è ancora salvato.", ok: "Ignora", danger: true });
  async function dismissSheet(v = 0) {
    if (!sheetOpen()) return;
    if (sheetFields() === sheetSnap) return closeSheet(false, false, v);
    if (await canLeave()) closeSheet();
  }
  function sheetLayer(fromHistory) { closeSheet(false, fromHistory); }
  function closeSheet(instant, fromHistory, v = 0) {
    if (!sheetOpen()) return;
    if (!fromHistory) dropLayer(sheetLayer);
    SC.classList.remove("locked");
    if (navigator.userActivation?.isActive ?? true) tapShield = Date.now() + 350;   // solo se l'ha chiusa un tocco, non un aggiornamento da remoto
    // tastiera aperta (es. dopo una ricerca): si chiude insieme alla scheda, non dopo
    const kbUp = document.body.classList.contains("kb-up");
    if (sheetCard.contains(document.activeElement)) document.activeElement.blur();
    if (instant || reduceMotion()) { sheet.hidden = true; sheetCard.style.transform = ""; fitViewport?.(); }
    else {
      sheet.classList.add("closing");   // finché scende, la scheda resta dov'è anche se la tastiera si abbassa (vedi fitViewport)
      // dopo un trascinamento la scheda continua alla velocità del dito (lancio veloce = chiusura più rapida)
      const ms = v > 0 ? Math.round(Math.min(340, Math.max(180, (sheetCard.offsetHeight / v) * .9))) : 340;
      // sopra la tastiera una scheda corta, scesa solo della sua altezza, resterebbe a metà schermo quando la tastiera sparisce:
      // scende fino in fondo allo schermo
      const to = kbUp ? `${Math.round(Math.max(sheetCard.offsetHeight * 1.05, innerHeight - sheet.getBoundingClientRect().top - sheetCard.offsetTop + 24))}px` : "105%";
      sheetCard.style.transition = `transform ${ms}ms cubic-bezier(.32, .72, 0, 1)`; sheetCard.style.transform = `translate3d(0, ${to}, 0)`;
      sheet.style.setProperty("--close-ms", ms + "ms");
      sheetT = setTimeout(() => { sheet.hidden = true; sheet.classList.remove("closing"); sheetCard.style.transition = ""; sheetCard.style.transform = ""; fitViewport?.(); }, ms);
    }
    // chiusa senza aver cambiato niente: la pagina sotto resta com'è (niente ricostruzione, foto già pronte)
    const f = sheetOnClose === rerender && dataVer === sheetVer ? null : sheetOnClose; sheetOnClose = null; f?.();
    if (pendingRemote) { pendingRemote = false; rerender(); }
  }
  document.addEventListener("focusout", () => setTimeout(() => {
    const a = document.activeElement;
    if (pendingRemote && !sheetOpen() && !typingNow()) { pendingRemote = false; rerender(); }
  }, 300));
  sheet.addEventListener("click", e => { if (e.target.closest("[data-close]")) dismissSheet(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSheet(); hideBig(); } });
  // trascina giù per chiudere: dalla lineetta o da qualunque punto quando il contenuto è in cima;
  // basta anche un colpetto veloce verso il basso
  (() => {
    let y0 = null, dy = 0, t0 = 0, lastY = 0, lastT = 0, v = 0, mode = null;
    const startAt = (y) => {
      // presa mentre sta ancora salendo: si ferma dov'è e segue il dito da lì (l'animazione CSS altrimenti ignorerebbe il dito)
      let from = 0;
      if (sheetCard.getAnimations?.().length) { from = Math.max(0, new DOMMatrix(getComputedStyle(sheetCard).transform).m42 || 0); sheetCard.style.animation = "none"; sheetCard.style.transform = `translate3d(0, ${from}px, 0)`; }
      y0 = y - from; dy = from; t0 = lastT = performance.now(); lastY = y; v = 0; sheetCard.style.transition = "none"; $(".sheet-bg").style.transition = "none"; };
    // si aggiorna una volta per fotogramma, solo con transform/opacity (lavoro della scheda grafica, niente ricalcolo della pagina)
    const bg = $(".sheet-bg"); let raf = 0;
    const paint = () => { raf = 0; sheetCard.style.transform = `translate3d(0, ${dy}px, 0)`; bg.style.opacity = String(Math.max(0, 1 - dy / 500)); };
    const moveTo = y => {
      const now = performance.now(), nv = (y - lastY) / Math.max(1, now - lastT); v = v * .4 + nv * .6; lastY = y; lastT = now;
      dy = Math.max(0, y - y0); if (!raf) raf = requestAnimationFrame(paint);
    };
    const finish = () => {
      if (y0 == null) return; y0 = null; mode = null;
      cancelAnimationFrame(raf); raf = 0; bg.style.transition = "";
      if (dy > 110 || (v > .5 && dy > 16)) {
        if (sheetFields() === sheetSnap) { buzz(); closeSheet(false, false, v); bg.style.opacity = "0"; return; }
        dismissSheet();   // c'è qualcosa di scritto: la scheda torna su e chiede prima di buttarlo
      }
      bg.style.opacity = "";
      sheetCard.style.transition = "transform .4s cubic-bezier(.32, .72, 0, 1)"; sheetCard.style.transform = "";
    };
    const grab = $(".grab");
    grab.addEventListener("pointerdown", e => { startAt(e.clientY); grab.setPointerCapture(e.pointerId); });
    grab.addEventListener("pointermove", e => { if (y0 != null) moveTo(e.clientY); });
    grab.addEventListener("pointerup", finish); grab.addEventListener("pointercancel", finish);
    sheetCard.addEventListener("touchstart", e => {
      if (e.target.closest(".grab, input, textarea, select, .chips, .mcar, .hscroll")) { mode = "no"; return; }
      mode = sheetCard.scrollTop <= 0 ? "maybe" : "no"; lastY = e.touches[0].clientY; y0 = null;
    }, { passive: true });
    sheetCard.addEventListener("touchmove", e => {
      if (mode === "no" || !mode) return;
      const y = e.touches[0].clientY;
      if (mode === "maybe") { if (y - lastY > 4 && sheetCard.scrollTop <= 0) { mode = "drag"; startAt(y); } else if (lastY - y > 4) { mode = "no"; return; } else return; }
      e.preventDefault(); moveTo(y);
    }, { passive: false });
    sheetCard.addEventListener("touchend", () => { if (mode === "drag") finish(); mode = null; });
    sheetCard.addEventListener("touchcancel", () => { if (mode === "drag") finish(); mode = null; });
  })();

  // finestra di conferma nello stile dell'app (sopra anche le schede aperte); restituisce true/false
  const openAsks = new Set();   // conferme aperte: se la pagina cambia (es. "indietro" dal bordo) si chiudono come "Annulla"
  function ask({ title, text = "", ok = "Conferma", no = "Annulla", danger = false, icon: ic = danger ? "Trash2" : "Sparkles" }) {
    return new Promise(res => {
      const d = document.createElement("div"); d.className = "dlg";
      d.innerHTML = `<div class="dlg-bg"></div><div class="dlg-card" role="alertdialog" aria-modal="true">
        <span class="dlg-ic${danger ? " danger" : ""}">${icon(ic)}</span><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ""}
        <div class="dlg-btns"><button class="btn" data-a="0">${esc(no)}</button><button class="btn ${danger ? "danger" : "primary"}" data-a="1">${esc(ok)}</button></div></div>`;
      const layer = () => close(false, true);
      pushLayer(layer);
      const close = (v, fromHistory) => { if (d.classList.contains("out")) return; if (!fromHistory) dropLayer(layer); openAsks.delete(layer); d.classList.add("out"); setTimeout(() => d.remove(), 180); document.removeEventListener("keydown", key); res(v); };
      openAsks.add(layer);
      const key = e => { if (e.key === "Escape") close(false); };
      d.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b) close(b.dataset.a === "1"); else if (e.target.classList.contains("dlg-bg")) close(false); });
      document.addEventListener("keydown", key);
      document.body.appendChild(d); d.querySelector('[data-a="1"]').focus({ preventScroll: true });
    });
  }

  function bigLayer() { hideBig(true); }
  // frase a schermo intero: anche lo scorrimento dal bordo sinistro la chiude, come "indietro" nelle altre pagine
  // (prima il gesto non faceva niente e restava solo il tocco)
  (() => {
    const b = $("#big"); let x0 = null, y0 = 0;
    b.addEventListener("touchstart", e => { const t = e.touches[0]; x0 = e.touches.length === 1 && t.clientX < 30 ? t.clientX : null; y0 = t.clientY; }, { passive: true });
    b.addEventListener("touchend", e => { const t = e.changedTouches[0]; if (x0 !== null && t.clientX - x0 > 70 && Math.abs(t.clientY - y0) < t.clientX - x0) { e.preventDefault(); hideBig(); } x0 = null; });
  })();
  function hideBig(fromHistory) {
    const b = $("#big"); if (b.hidden || b.classList.contains("out")) return;
    if (fromHistory !== true) dropLayer(bigLayer);
    if (reduceMotion()) { b.hidden = true; return; }
    b.classList.add("out"); setTimeout(() => { b.hidden = true; b.classList.remove("out"); }, 180);
  }
  function showBig(jp, sub, speakIt) {
    const b = $("#big");
    b.innerHTML = `<div class="jp">${esc(jp)}</div>${sub ? `<div class="sub">${sub}</div>` : ""}<div class="btns" style="width:100%;max-width:360px"><button class="btn" data-say>${icon("Volume2")} Ascolta</button><button class="btn primary">Chiudi</button></div>`;
    b.hidden = false;
    b.classList.remove("out");
    if (!layers.includes(bigLayer)) pushLayer(bigLayer);
    b.onclick = e => { if (e.target.closest("[data-say]")) return speak(jp); hideBig(); };
    if (speakIt) speak(jp);
  }
  function speak(text) {
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/[…／]/g, " "));
      u.lang = "ja-JP"; u.rate = .85;
      const v = speechSynthesis.getVoices().find(v => v.lang?.startsWith("ja"));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch { toast("Audio non disponibile su questo dispositivo"); }
  }

  const zonePill = z => `<span class="pill z" style="background:${zona[z].colore}">${esc(zona[z].nome)}</span>`;
  function placeMeta(p, opts = {}) {
    const m = [];
    if (!opts.noZone) m.push(zonePill(p.z));
    if (p.dur) m.push(`<span class="pill ghost">${icon("Clock")} ${esc(p.dur)}</span>`);
    if (p.eur && !opts.compact) m.push(`<span class="pill ghost">~${Math.max(1, Math.round(p.eur))} €</span>`);
    if (p.pren) m.push(booked.has(p.id) ? `<span class="pill ok">${icon("Check")} prenotato</span>` : `<span class="pill warn">${icon("Ticket")} da prenotare</span>`);
    if (p.chiuso && !(opts.day && closedOn(p, opts.day))) m.push(`<span class="pill ghost">chiuso ${esc(p.chiuso)}</span>`);
    const ds = dayOf(p.id);
    if (ds.length && !opts.noDays) m.push(`<span class="pill">${icon("CalendarDays")} ${ds.length > 3 ? `${ds.slice(0, 2).map(short).join(", ")} e altri ${ds.length - 2}` : ds.map(short).join(", ")}</span>`);   // in tanti giorni: i primi due, il resto nella scheda
    if (p.out) m.push(`<span class="pill ghost">${p.gone ? "eliminato" : "scartato"}</span>`);
    if (p.mine && !opts.compact) m.push(`<span class="pill ghost">${icon("UserRound")} ${esc(p.chi || "aggiunto")}</span>`);
    return m.join("");
  }
  function placeRow(p, opts = {}) {
    const [ic, col] = cat(p);
    return `<div class="place${p.out ? " out" : ""}${p.id === freshId ? " fresh" : ""}" data-place="${p.id}">
      <div style="position:relative">${photo(p.id, 330)}${photoUrl(p.id) ? `<span class="cat-ic" style="background:${col}">${icon(ic)}</span>` : ""}</div>
      <div class="grow"><h4>${esc(p.n)}</h4><div class="jp">${esc(p.jp)}</div><div class="meta">${placeMeta(p, opts)}</div></div>
      ${opts.right || ""}
    </div>`;
  }

  // ——— scheda luogo ———
  function openPlace(id) {
    const p = byId[id]; if (!p) return;
    const ds = dayOf(id);
    const [ic, col, cname] = cat(p);
    openSheet(`
      <div class="cover ph${photoUrl(id) ? "" : " none"}" data-pid="${id}"${photoUrl(id) ? ` data-full="${photoUrl(id, 1920)}" data-small="${photoUrl(id, 960)}"` : ""} style="${photoUrl(id) ? `background-image:url('${photoUrl(id, 960)}')` : `background:linear-gradient(135deg, ${zona[p.z].colore}, ${col})`}">${photoUrl(id) ? `<a class="credit" href="${credit(id)}" target="_blank" rel="noopener">${esc(creditLabel(id))}</a>` : icon(ic)}</div>
      <div class="row" style="gap:6px;margin-bottom:8px">${zonePill(p.z)}<span class="pill ghost"><span style="color:${col};display:contents">${icon(ic)}</span> ${cname}</span></div>
      <h2>${esc(p.n)}</h2>
      ${p.jp ? `<p class="jpname jp">${esc(p.jp)}</p>` : ""}
      ${p.d ? `<p style="margin:0">${esc(p.d)}</p>` : ""}
      ${p.mine ? `<p class="small muted" style="margin:6px 0 0">${icon("UserRound")} Aggiunto da ${esc(p.chi || "voi")}, non è nella lista Wanderlog</p>` : ""}
      ${p.edBy ? `<p class="small muted" style="margin:6px 0 0">${icon("Pencil")} Modificato da ${esc(p.edBy)}</p>` : ""}
      ${p.note ? `<div class="note">${icon("Pencil")}<span>${esc(p.note)}</span></div>` : ""}
      <div class="btns">
        <a class="btn primary" href="${gmDir(p)}" target="_blank" rel="noopener">${icon("Navigation")} Portami qui</a>
        <a class="btn" href="${gmSearch(p)}" target="_blank" rel="noopener">${icon("MapPin")} Maps</a>
      </div>
      <div class="dayact pacts" style="grid-template-columns:repeat(${1 + !!p.jp + !p.gone}, 1fr)">
        ${p.jp ? `<button id="showjp">${icon("Languages")}<span>In giapponese</span></button>` : ""}
        <button id="onmap">${icon("Map")}<span>Sulla mappa</span></button>
        ${p.gone ? "" : `<button id="editl">${icon("Pencil")}<span>Modifica</span></button>`}
      </div>
      <dl class="info">
        ${p.dur ? `<dt>Durata</dt><dd>${esc(p.dur)}</dd>` : ""}
        ${p.eur ? `<dt>Costo</dt><dd>~${fmtEur(p.eur)} € a persona <span class="muted">(${p.mine || p.eurEd ? "stima vostra" : p.eurG ? "stima Google" : "stima Wanderlog"})</span></dd>` : ""}
        ${p.chiuso ? `<dt>Chiuso</dt><dd>${esc(p.chiuso)}</dd>` : ""}
        ${p.pren && !p.gone ? `<dt>Biglietti</dt><dd><label class="check" style="border:none;padding:0"><input type="checkbox" id="bk" ${booked.has(id) ? "checked" : ""}><span>${booked.has(id) ? "<b>Prenotato</b>" : "Da prenotare in anticipo: <b>segna quando è fatto</b>"}</span></label></dd>` : ""}
        ${p.pren && !p.gone && prenOf(p) && !booked.has(id) ? `<dt>Quando</dt><dd><b class="bkw ${bookWhen(p)?.cls || ""}">${esc(cap1(bookWhen(p).txt))}</b><div class="small muted" style="margin-top:2px">${esc(prenOf(p).come)}</div></dd>` : ""}
        <dt${ds.length && !p.gone ? ' class="dt-pday"' : ""}>In programma</dt><dd>${ds.length ? ds.map(d => `<div class="pday"><span><a href="#giorni/${d}">Giorno ${dayIndex(d) + 1} · ${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}</a>${closedOn(p, d) ? ` <span class="pill warn">chiuso</span>` : ""}</span>${p.gone ? "" : `<span class="pt-r">${timeIn(`class="ptime" data-ptime="${d}" value="${esc(plan[d]?.t?.[id] || "")}" aria-label="Ora in programma"`)}<button class="iconbtn pclear" data-pclear="${d}" aria-label="Togli l'ora"${plan[d]?.t?.[id] ? "" : " hidden"}>${icon("X")}</button></span>`}</div>`).join("")
          + (p.gone ? "" : `<div class="small muted">Tocca l'ora per segnare quando andarci</div>`) : "<span class='muted'>non ancora</span>"}</dd>
      </dl>
      ${p.gone ? "" : `<h3>Aggiungi a un giorno</h3>
      <select id="addday" aria-label="Aggiungi a un giorno"><option value="">Scegli il giorno…</option>${DAYS.map((d, i) => `<option value="${d}" ${plan[d]?.i?.includes(id) ? "disabled" : ""}>Giorno ${i + 1} · ${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}${plan[d]?.l ? " — " + esc(plan[d].l) : ""}</option>`).join("")}</select>`}
      ${p.gone ? `<button class="btn primary" id="restp" style="width:100%;margin-top:16px">${icon("Undo2")} Ripristina il luogo</button>`
        : `<button class="btn" id="delp" style="width:100%;margin-top:16px;color:var(--shu)">${icon("Trash2")} Elimina luogo</button>`}
    `, el => {
      const again = () => { const y = sheetCard.scrollTop; openPlace(id); sheetCard.scrollTop = y; };   // ridisegna la scheda senza tornare in cima
      // foto della copertina che non arriva (offline e mai vista): colori e icona del luogo, non un riquadro vuoto
      const cv = $(".cover[data-full]", el);
      if (cv) { const im = new Image(); im.src = cv.dataset.small; (im.decode ? im.decode() : Promise.resolve()).catch(() => { if (!cv.isConnected) return; cv.style.backgroundImage = ""; cv.removeAttribute("data-full"); $(".credit", cv)?.remove(); noPhoto(cv); }); }
      $("#delp", el)?.addEventListener("click", () => deletePlace(p));
      $("#restp", el)?.addEventListener("click", () => restorePlace(id));
      $("#bk", el)?.addEventListener("change", e => { e.target.checked ? booked.add(id) : booked.delete(id); savePlan(); again(); });
      $("#editl", el)?.addEventListener("click", () => inSheet("push", () => p.mine ? editLuogo(lists.luoghi.find(x => x.id === id) || p, null, true) : editBase(p)));
      if ($("#showjp", el)) $("#showjp", el).onclick = () => showBig(p.jp, `${esc(p.n)}<br><span class="jp" style="font-size:1.3rem;color:var(--ink)">ここに行きたいです</span><br><small>"Vorrei andare qui"</small>`);
      $("#onmap", el).onclick = () => {
        const shown = mapFilter.d ? !!plan[mapFilter.d]?.i?.includes(id) : !p.out && (mapFilter.z === "all" || mapFilter.z === p.z);
        if (!shown) mapFilter = { z: "all", d: "", keep: id };   // "keep": la puntina c'è anche se è scartato; un altro filtro la toglie
        mapFocus = id; go("#mappa");
      };
      if ($("#addday", el)) $("#addday", el).onchange = e => {
        const d = e.target.value; if (!d) return;
        if (!byId[id] || byId[id].gone) { e.target.value = ""; return toast("Intanto questo luogo è stato eliminato da un altro"); }   // scheda aperta da prima
        getDay(d).i.push(id); savePlan(); toast(closedOn(p, d) ? `Attenzione: è chiuso ${closedTxt(p, d)}` : `Aggiunto al giorno ${dayIndex(d) + 1}: ora puoi mettere l'orario`); again();
      };
      // ora in cui andarci, giorno per giorno (la stessa che si mette in Giorni › Modifica)
      $$("[data-ptime]", el).forEach(inp => inp.onchange = () => {
        const dd = getDay(inp.dataset.ptime); dd.t ||= {};
        if (inp.value) dd.t[id] = inp.value; else delete dd.t[id];
        if (!Object.keys(dd.t).length) delete dd.t;
        savePlan(); buzz(); sheetSnap = sheetFields();   // già salvata: chiudendo la scheda non chiede di ignorarla
        const x = inp.closest(".pt-r")?.querySelector("[data-pclear]"); if (x) x.hidden = !inp.value;
      });
      // × accanto all'ora: la toglie
      $$("[data-pclear]", el).forEach(b => b.onclick = () => {
        const inp = b.parentNode.querySelector("[data-ptime]"); inp.value = ""; inp.onchange();
      });
    }, rerender);
  }
  document.addEventListener("click", e => {
    // tocco su una card con un luogo: si apre la scheda. I pulsanti dentro la card fanno la loro azione,
    // tranne quando il pulsante stesso porta il luogo (es. "Dettagli" nelle card della mappa)
    const el = e.target.closest("[data-place]"), ctl = e.target.closest("button, a, input, select, textarea");
    if (el && (!ctl || ctl === el)) openPlace(el.dataset.place);
  });

  // ——— OGGI ———
  const QUICK = [["prenotazioni", "BedDouble", "#2e6fb0", "Prenotaz."], ["spese", "HandCoins", "#7b4fa0", "Spese"], ["frasi", "Languages", "#2b4c7e", "Frasi"], ["yen", "Banknote", "#4f8a3c", "¥ ↔ €"]];
  // foto del conto alla rovescia: Fuji, pagoda Chūreitō e ciliegi (Wikimedia Commons, CC BY-SA 4.0)
  const HERO_COVER = "https://upload.wikimedia.org/wikipedia/commons/9/9e/Chureito_Pagoda_and_Mount_Fuji.jpg";
  const HERO_PLACE = { tokyo: "t33", vicino: "v1", kyoto: "k1", osaka: "o6", nara: "n2", fuji: "h3", kanazawa: "z1", altre: "a1" };
  function chapters() {
    const out = [];
    DAYS.forEach((d, i) => {
      const z = dayZone(d) || out.at(-1)?.z; if (!z) return;
      const last = out.at(-1);
      if (last && last.z === z) last.to = i; else out.push({ z, from: i, to: i, d });
    });
    return out;
  }
  // Hotel della notte + prenotazioni con orario, per Oggi e per ogni giorno
  function dayPren(d) {
    if (!code) return "";
    const hs = hotelsFor(d), h = hs[0], bs = bookingsOn(d), ci = lists.prenotazioni.filter(p => p.tipo === "hotel" && p.dal === d);
    // graffetta: apre tutti i documenti della prenotazione (es. le carte d'imbarco di tutti e quattro), si sfogliano di lato
    const docBtn = p => { const n = docsOf(p.id).length; return n ? `<button class="btn small" data-pdocs="${p.id}" aria-label="${n > 1 ? `Apri i ${n} documenti` : "Apri il documento"}">${icon("Paperclip")}${n > 1 ? `<span class="dcount">${n}</span>` : ""}</button>` : ""; };
    // si lascia un hotel (anche se stanotte se ne prende un altro); un altro hotel sulla stessa notte si vede con l'avviso
    const outHtml = checkoutsOn(d).map(p => `<div class="mini" data-pren="${p.id}">${icon("Luggage")}<span class="grow"><small>Check-out</small><b>${esc(p.titolo)}</b></span>${docBtn(p)}</div>`).join("");
    const dupHtml = hs.slice(1).map(p => `<div class="mini" data-pren="${p.id}"><span style="color:var(--warn-fg)">${icon("BedDouble")}</span><span class="grow"><small>Stessa notte, si sovrappone</small><b>${esc(p.titolo)}</b></span>${docBtn(p)}</div>`).join("");
    const arr = lists.prenotazioni.filter(p => p.tipo === "volo" && p.al === d && p.dal !== d);   // atterraggi di oggi (partiti ieri)
    const bsHtml = bs.map(p => { const [ic, col] = PTYPE[p.tipo] || PTYPE.altro; return `<div class="mini" data-pren="${p.id}"><span style="color:${col}">${icon(ic)}</span><span class="grow"><small>${p.ora ? esc(p.ora) : "Prenotato"}${p.tipo === "volo" && p.oraA ? ` → arrivo ${p.al && p.al !== p.dal ? fmtDay(p.al, { weekday: "short", day: "numeric" }) + " " : ""}${esc(p.oraA)}` : ""}</small><b>${esc(p.titolo)}</b></span>${docBtn(p)}${webLink(p.link) ? `<a class="btn small" href="${esc(webLink(p.link))}" target="_blank" rel="noopener">${icon("Link")}</a>` : ""}</div>`; }).join("");
    const noHotel = !h && d !== T.fine && !inFlight(d) ? `<a class="mini" href="#utility/prenotazioni/hotel">${icon("BedDouble")} <span class="grow">Nessun hotel per questa notte</span><b>Aggiungi</b></a>` : "";
    return `${outHtml}${arr.map(p => `<div class="mini" data-pren="${p.id}"><span style="color:${PTYPE.volo[1]}">${icon("Plane")}</span><span class="grow"><small>Atterraggio${p.oraA ? " " + esc(p.oraA) : ""}${p.a ? " · " + esc(p.a) : ""}</small><b>${esc(p.titolo)}</b></span></div>`).join("")}${bsHtml}${noHotel}${h ? `<div class="mini hotel" data-pren="${h.id}">${icon("BedDouble")}<span class="grow"><small>${ci.includes(h) ? "Check-in" + (h.ora ? " " + esc(h.ora) : "") : "Notte"}</small><b>${esc(h.titolo)}</b></span>
        ${docBtn(h)}<a class="btn small primary" href="${gmTo(addrQ(h))}" target="_blank" rel="noopener" aria-label="Portami all'hotel">${icon("Navigation")}</a><button class="btn small" data-taxi="${h.id}" aria-label="Mostra al tassista">${icon("CarTaxiFront")}</button></div>` : ""}${dupHtml}`;
  }
  function oggiPren(today, before, after) {
    if (!code || after) return "";
    // prima del viaggio solo il giorno del volo (o altro prenotato per oggi); il volo copre la notte, niente "nessun hotel"
    if (before && !bookingsOn(today).length) return "";
    const righe = dayPren(today); if (!righe.trim()) return "";   // il 7 marzo senza volo salvato: niente titolo da solo
    return `<div class="section-h"><h3>${before ? "Oggi" : "Oggi e stanotte"}</h3><a class="small" href="#utility/prenotazioni" style="font-weight:600">Tutte</a></div>${righe}`;
  }
  function renderOggi() {
    const today = todayJP();
    const idx = dayIndex(today);
    const before = today < T.inizio, after = today > T.fine;
    // alla partenza dall'Italia: si conta con la data italiana (con quella giapponese "Si parte!" uscirebbe alle 16 del giorno prima)
    const todayIT = fakeToday || new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    const daysTo = Math.ceil((new Date((T.partenza || T.inizio) + "T00:00:00Z") - new Date(todayIT + "T00:00:00Z")) / 864e5);
    const daysOf = bookDays;
    const firstDay = p => daysOf(p)[0] || "9999";
    // prima quelli ancora in tempo che scadono entro 14 giorni, poi gli scaduti (forse c'è ancora posto), poi gli altri per scadenza;
    // in fondo quelli già fatti. Con gli scaduti in cima, chi chiudeva domani finiva sotto «Mostra tutti»
    const fascia = p => { const w = bookWin(p); if (!w) return 2; const g = (Date.parse(w.entro) - Date.parse(today)) / 864e5; return g < 0 ? 1 : g <= 14 && today >= w.da ? 0 : 2; };
    const toBook = [...LUOGHI.filter(p => p.pren && !p.out), ...(window.DA_PRENOTARE || [])].sort((a, b) => booked.has(a.id) - booked.has(b.id) || fascia(a) - fascia(b) || bookBy(a).localeCompare(bookBy(b)) || firstDay(a).localeCompare(firstDay(b)) || zoneOrder[a.z] - zoneOrder[b.z]);
    const doneBook = toBook.filter(p => booked.has(p.id)).length;
    // in viaggio le scadenze sono passate: restano solo i biglietti dei prossimi giorni non ancora spuntati
    const bookList = before ? toBook : toBook.filter(p => !booked.has(p.id) && daysOf(p).some(d => d >= today));
    // il saluto segue l'ora di dove siete: in viaggio quella del Giappone
    const hh = !before && !after ? +nowJP().slice(0, 2) : new Date().getHours(), hi = "";
    const saluto = (hh >= 5 && hh < 13 ? "Buongiorno" : hh >= 13 && hh < 18 ? "Buon pomeriggio" : hh >= 18 && hh < 23 ? "Buonasera" : "Buonanotte") + (me ? ", " + esc(me) : "");
    const KANJI = { tokyo: "東京", vicino: "鎌倉", kyoto: "京都", osaka: "大阪", nara: "奈良", fuji: "箱根", kanazawa: "金沢" };
    const z0 = dayZone(T.inizio) || "tokyo", zNow = (!before && !after && whereOn(today)) || z0;
    const greet = `<div class="greet"><h2>${saluto}</h2><div class="gpills">
      <span class="gpill"><em style="color:var(--shu)">JP</em><span data-clock="Asia/Tokyo"></span></span>
      <span class="gpill"><em style="color:var(--ok)">IT</em><span data-clock="Europe/Rome"></span></span>
      <span class="gpill" id="wpill" hidden></span></div></div>`;

    let hero;
    if (before || after) hero = `<div class="hero${before ? " hero-fuji" : ""}">${before ? `<div class="ph" data-bg="${HERO_COVER}"></div><a class="credit" href="https://commons.wikimedia.org/wiki/File:Chureito_Pagoda_and_Mount_Fuji.jpg" target="_blank" rel="noopener">Foto: Wikimedia Commons · CC BY-SA 4.0</a>` : art()}<div class="hero-in">
        <span class="kicker">${before ? hi + (daysTo <= 0 ? "Si parte!" : daysTo === 1 ? "Manca" : "Mancano") : "Okaeri!"}</span>
        ${before && daysTo <= 0 ? `<div class="title">In volo verso il Giappone ✈️</div>` : before ? `<div class="big-n" data-count="${daysTo}">${daysTo}</div><div class="title">${daysTo === 1 ? "giorno" : "giorni"} alla partenza</div>` : `<div class="title">Viaggio concluso.<br>Arigatō, Giappone!</div>`}
        <p>In Giappone dal ${fmtDay(T.inizio, { day: "numeric", month: "long" })} al ${fmtDay(T.fine, { day: "numeric", month: "long", year: "numeric" })} · Niccolò & Antonella · Miriam & Paolo</p>
      </div></div>`;
    else {
      const d = getDay(today), live = d.i.filter(id => byId[id]), first = byId[live[0]], nst = live.length;
      const next = byId[live.find(id => !d.f?.includes(id))];   // "Portami": la prossima da fare (tutte fatte: niente)
      hero = `<div class="hero">${first && photoUrl(first.id) ? `<div class="ph" data-bg="${photoUrl(first.id, 960)}"></div>` : art()}${KANJI[zNow] ? `<span class="kanji" aria-hidden="true">${KANJI[zNow]}</span>` : ""}<div class="hero-in">
        <span class="kicker">${hi}Giorno ${idx + 1} di ${DAYS.length}</span>
        <div class="title">${esc(d.l || "Oggi")}</div>
        ${nst ? `<p>${nst} ${nst === 1 ? "tappa" : "tappe"} in programma</p>` : ""}
        <div class="btns"><a class="btn primary" href="#giorni/${today}">${icon("CalendarDays")} Programma</a>${next ? `<a class="btn" href="${gmDir(next)}" target="_blank" rel="noopener">${icon("Navigation")} Portami</a>` : ""}</div>
      </div></div>`;
    }

    const ch = chapters();
    view.innerHTML = `
      ${greet}
      ${hero}
      ${fogliRow()}
      <div class="quick">${QUICK.map(([k, ic, c, t]) => `<a class="qa" href="#utility/${k}"><span class="ic" style="--c:${c}">${icon(ic)}</span>${t}</a>`).join("")}</div>
      ${before ? prepCard(toBook, doneBook) : ""}
      ${!before && !after ? tripCard(today) + eveningCard(today) : ""}
      ${oggiPren(today, before, after)}
      ${!before && !after ? nearCard(today) : ""}
      ${ch.length ? `<div><div class="section-h"><h3>Il viaggio in capitoli</h3><a class="small" href="#giorni" style="font-weight:600">Tutti i giorni</a></div>
      <div class="hscroll">${ch.map((c, k) => `<a class="chapter" href="#giorni/${DAYS[c.from]}" style="--c:${zona[c.z].colore}">${photoUrl(HERO_PLACE[c.z]) ? `<div class="ph" data-bg="${photoUrl(HERO_PLACE[c.z], 330)}"></div>` : `<div class="ph" style="background:${zona[c.z].colore}"></div>`}<span class="num">${k + 1}</span><b>${esc(zona[c.z].nome)}</b><small>${c.from === c.to ? `giorno ${c.from + 1}` : `giorni ${c.from + 1}–${c.to + 1}`} · ${short(DAYS[c.from])}</small></a>`).join("")}</div></div>` : ""}
      ${!before && !after ? `<div class="card"><div class="between"><h3 style="margin:0" id="wtitle">Meteo</h3><span class="muted small" id="wtime"></span></div><div class="weather" id="weather" style="margin-top:12px"><div>…</div></div></div>` : ""}
      ${after || !bookList.length ? "" : `<div class="card">
        <div class="between"><h3 style="margin:0">${icon("Ticket")} ${before ? "Da prenotare" : "Ancora da prenotare"}</h3>${before ? `<b class="small">${doneBook}/${toBook.length}</b>` : ""}</div>
        ${before ? `<div class="progress bar-head"><i style="width:${toBook.length ? doneBook / toBook.length * 100 : 0}%"></i></div>` : ""}
        <p class="muted small" style="margin:8px 0 4px">${before ? "In ordine di urgenza: in cima quello da prenotare prima." : "In programma da oggi in poi e non ancora spuntati."} Tocca il nome per sapere come.</p>
        <div id="booklist">${bookList.map((p, k) => `<label class="check${booked.has(p.id) ? " done" : ""}"${k >= 6 ? " data-more hidden" : ""}><input type="checkbox" data-book="${p.id}" ${booked.has(p.id) ? "checked" : ""}><span class="grow"><span class="bkn"${byId[p.id] ? ` data-place="${p.id}"` : ""}>${esc(p.n)}</span><small class="sub">${(() => { const w = before && !booked.has(p.id) && bookWhen(p); return w ? `<em class="bkw ${w.cls}">${esc(w.txt)}</em> · ` : ""; })()}${esc(zona[p.z].nome)}${daysOf(p).length ? " · " + daysOf(p).map(short).join(", ") : ""}</small></span><a class="iconbtn" href="${bookUrl(p)}" target="_blank" rel="noopener" aria-label="Cerca i biglietti">${icon("ExternalLink")}</a></label>`).join("")}</div>
        ${bookList.length > 6 ? `<button class="btn small ghost" id="more" style="width:100%;margin-top:8px">Mostra tutti (${bookList.length})</button>` : ""}
      </div>`}
    `;
    $$("#booklist .bkn").forEach(b => b.addEventListener("click", e => { e.preventDefault(); const p = !b.dataset.place && toBook.find(x => x.id === b.closest(".check").querySelector("[data-book]").dataset.book); if (p) openBook(p); }));   // il nome apre la scheda, non spunta
    $$("[data-book]").forEach(cb => cb.onchange = () => {
      cb.checked ? booked.add(cb.dataset.book) : booked.delete(cb.dataset.book);
      savePlan(); cb.closest(".check").classList.toggle("done", cb.checked);
      const n = toBook.filter(p => booked.has(p.id)).length, w = n / toBook.length * 100 + "%";
      const card = cb.closest(".card"), bar = card.querySelector(".progress i"), cnt = card.querySelector(".between b"); if (bar) bar.style.width = w; if (cnt) cnt.textContent = `${n}/${toBook.length}`;
      const pr = $('[data-goto="booklist"]'); if (pr) { pr.querySelector("small").textContent = `${n}/${toBook.length}`; pr.querySelector(".ring")?.style.setProperty("--p", Math.round(n / toBook.length * 100)); pr.classList.toggle("full", n === toBook.length); }
    });
    $("#more")?.addEventListener("click", e => { $$("[data-more]").forEach(x => (x.hidden = false)); e.currentTarget.remove(); });
    $("[data-goto]")?.addEventListener("click", e => { $("#" + e.currentTarget.dataset.goto)?.closest(".card")?.scrollIntoView({ behavior: "smooth", block: "start" }); });
    if (before) window.OfflineMap?.status?.().then(st => { const n = Object.values(st).filter(Boolean).length, el = $("#prep-maps"); if (el) { el.querySelector("small").textContent = `${n}/${OfflineMap.ZONE.length} zone`; el.querySelector(".ring").style.setProperty("--p", Math.round(n / OfflineMap.ZONE.length * 100)); el.classList.toggle("full", n === OfflineMap.ZONE.length); } }).catch(() => {});
    bindPcards();
    loadWeather(today); tick();
    if (!before && !after) bindTrip(today);
  }

  const bookUrl = p => p.link || `https://www.google.com/search?q=${encodeURIComponent(p.n + " official tickets booking")}`;
  // quando prenotare (data.js › PRENOTA): "da" apre le vendite, "entro" è l'ultimo giorno sicuro. Data di oggi in Italia
  const PREN = window.PRENOTA || {};
  // DA_PRENOTARE: il giorno del luogo collegato (DisneySea) o quello scritto (bus, treni)
  const bookDays = p => { const l = p.giorno && p.luogo ? dayOf(p.luogo) : []; return l.length ? l : p.giorno ? [p.giorno] : dayOf(p.id); };
  // bus, treni e cose da fare non sono luoghi: il nome apre una scheda con quando e come
  function openBook(p) {
    const w = prenOf(p), q = !booked.has(p.id) && bookWhen(p), gg = bookDays(p);
    openSheet(`<h2>${esc(p.n)}</h2><dl class="info">
      ${q ? `<dt>Quando</dt><dd><b class="bkw ${q.cls}">${esc(cap1(q.txt))}</b></dd>` : ""}
      ${w?.come ? `<dt>Come</dt><dd>${esc(w.come)}</dd>` : ""}
      ${gg.length ? `<dt>In programma</dt><dd>${gg.map(d => fmtDay(d, { weekday: "short", day: "numeric", month: "short" })).join(", ")}</dd>` : ""}</dl>
      <div class="btns"><button class="btn" data-close>Chiudi</button><a class="btn primary" href="${bookUrl(p)}" target="_blank" rel="noopener">${icon("ExternalLink")} ${p.link ? "Apri il sito" : "Cerca"}</a></div>`);
  }
  const bookBy = p => bookWin(p)?.entro || "9999-12-31";
  // finestra di vendita di data.js riportata al giorno in programma: con "prima" le vendite aprono N giorni prima della
  // visita (si sposta con lei); in ogni caso "entro" non va oltre il giorno prima di andarci
  // un luogo vostro con lo stesso nome di uno di Wanderlog eliminato (es. Tokyo Tower rimesso a mano) ne usa le regole
  function prenOf(p) {
    if (PREN[p.id] || !p.mine || !p.n) return PREN[p.id] || null;
    const k = String(p.n).trim().toLowerCase(), hit = [...BASE_ORIG].find(([id, o]) => PREN[id] && String(o.n || "").trim().toLowerCase() === k);
    return hit ? PREN[hit[0]] : null;
  }
  function bookWin(p) {
    const w = prenOf(p); if (!w) return null;
    const v = bookDays(p)[0]; if (!v) return w;
    const add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    let { da, entro } = w;
    if (w.prima > 0) { const span = Math.round((Date.parse(entro) - Date.parse(da)) / 864e5); da = add(v, -w.prima); entro = add(da, span); }
    // mesi: stesso giorno N mesi prima (se quel giorno non c'è, il 1° del mese dopo), primo: il 1° del mese; ieri: in Italia è il giorno prima
    if (w.mesi > 0) {
      const [y, m, g] = v.split("-").map(Number), dim = new Date(Date.UTC(y, m - 1 - w.mesi + 1, 0)).getUTCDate();
      da = new Date(w.primo ? Date.UTC(y, m - 1 - w.mesi, 1) : g <= dim ? Date.UTC(y, m - 1 - w.mesi, g) : Date.UTC(y, m - w.mesi, 1)).toISOString().slice(0, 10);
      if (w.ieri) da = add(da, -1);
      entro = add(da, w.giorni || 0);
    }
    const last = add(v, -1); if (entro > last) entro = last; if (da > entro) da = entro;
    return { ...w, da, entro, ...(w.entroOra && entro !== w.entro ? { entroOra: "" } : {}) };
  }
  function bookWhen(p, today = todayJP()) {
    const w = bookWin(p); if (!w) return null;
    const left = Math.round((new Date(w.entro + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5);
    const fd = d => fmtDay(d, { day: "numeric", month: "short" });
    const alle = w.entroOra ? ` alle ${w.entroOra}` : "";   // ora di chiusura italiana (lotteria Nintendo)
    if (left < 0) return { txt: w.fare ? `era entro il ${fd(w.entro)}` : `entro il ${fd(w.entro)}: controllate se c'è ancora posto`, cls: "late" };
    if (today >= w.da) return { txt: left === 0 ? "entro oggi" + alle : left === 1 ? "entro domani" + alle : `entro il ${fd(w.entro)}${alle} · ${left} giorni`, cls: left <= 14 ? "late" : "now" };
    return { txt: w.da === w.entro ? `il ${fd(w.da)}, appena apre` : `dal ${fd(w.da)} · entro il ${fd(w.entro)}${alle}`, cls: "" };
  }
  // prima di partire: a che punto siete con i preparativi
  function prepCard(toBook, doneBook) {
    // anello di avanzamento intorno all'icona: --p = percentuale fatta, --c = colore della voce
    const pct = (n, tot) => tot ? Math.round(Math.min(1, n / tot) * 100) : 0;
    const row = (tag, attr, ic, col, label, val, n, tot, id = "") => `<${tag} class="prep${pct(n, tot) === 100 ? " full" : ""}" ${attr}${id ? ` id="${id}"` : ""}><span class="ring" style="--c:${col};--p:${pct(n, tot)}"><span>${icon(ic)}</span></span><span class="grow between"><b>${label}</b><small>${val}</small></span>${icon("ChevronRight")}</${tag}>`;
    const tot = CHECKLIST.reduce((s, [, it]) => s + it.length, 0);
    const rows = [row("button", 'data-goto="booklist"', "Ticket", "#d4442f", "Biglietti da prenotare", `${doneBook}/${toBook.length}`, doneBook, toBook.length)];
    if (code) {
      const NIGHTS = nights(), covered = NIGHTS.filter(hotelFor).length, voli = lists.prenotazioni.filter(p => p.tipo === "volo").length;
      rows.push(row("a", 'href="#utility/prenotazioni/hotel"', "BedDouble", "#2e6fb0", "Hotel", `${covered}/${NIGHTS.length} notti`, covered, NIGHTS.length));
      rows.push(row("a", 'href="#utility/prenotazioni/volo"', "Plane", "#7b4fa0", "Voli", voli ? `${voli} ${voli === 1 ? "inserito" : "inseriti"}` : "da inserire", Math.min(voli, 2), 2));
    }
    rows.push(row("a", 'href="#utility/checklist"', "Luggage", "#c89b3c", "Valigia e documenti", `${checksDone()}/${tot}`, checksDone(), tot));
    rows.push(row("a", 'href="#utility/mappe"', "CloudOff", "#1f9488", "Mappe offline", "…", 0, 1, "prep-maps"));
    return `<div class="card"><h3 style="margin:0 0 2px">Prima di partire</h3>${rows.join("")}${code ? "" : `<p class="small muted" style="margin:8px 0 0">Con il codice del viaggio vedrete qui anche hotel e voli.</p>`}</div>`;
  }
  // in viaggio: la prossima tappa di oggi (in base agli orari, se li avete messi)
  // ——— Oggi in viaggio: tappe da timbrare, spesa veloce, sera, vicino a te ———
  function toggleDone(today, id, on) {
    const d = getDay(today), f = new Set(d.f || []);
    on ? f.add(id) : f.delete(id); d.f = d.i.filter(x => f.has(x)); savePlan();
  }
  function tripCard(today) {
    const d = plan[today], ids = (d?.i || []).filter(id => byId[id]);
    const quick = `<button class="btn small primary" id="qspesa">${icon("Plus")} Spesa</button>`;
    if (!ids.length && today === T.fine) return `<div class="card tripc"><div class="between"><h3 style="margin:0">Si torna a casa ✈️</h3>${quick}</div><p class="small muted" style="margin:6px 0 0">Ultimo giorno: niente tappe in programma.${code && bookingsOn(today).length ? ` Il volo è qui sotto, in "Oggi e stanotte".` : ""}</p></div>`;
    if (!ids.length && notArrived()) return `<div class="card tripc"><div class="between"><h3 style="margin:0">Programma non ancora arrivato</h3>${quick}</div><p class="small muted" style="margin:6px 0 0">Serve la rete una volta su questo telefono: poi il programma c'è anche offline.</p></div>`;
    if (!ids.length) return `<div class="card tripc"><div class="between"><h3 style="margin:0">Giornata libera</h3>${quick}</div><p class="small muted" style="margin:6px 0 0">Nessuna tappa in programma. Guardate "Vicino a te" qui sotto.</p></div>`;
    const done = new Set(d.f || []), n = ids.filter(id => done.has(id)).length, k = ids.findIndex(id => !done.has(id));
    const p = k >= 0 ? byId[ids[k]] : null, prev = k > 0 ? byId[ids[k - 1]] : null, t = d.t || {};
    return `<div class="card tripc"><div class="between"><h3 style="margin:0">${p ? (n ? "Prossima tappa" : "Prima tappa") : "Tappe di oggi fatte 🎉"}</h3>${quick}</div>
      <div class="bar"><i style="width:${n / ids.length * 100}%"></i></div><div class="small muted">${n} di ${nOf(ids.length, "tappa", "tappe")}</div>
      ${p ? `<div class="row" data-place="${p.id}" style="margin-top:12px">${photo(p.id, 330, "ns-ph")}<div class="grow"><b>${esc(p.n)}</b>${p.jp ? `<div class="small muted jp">${esc(p.jp)}</div>` : ""}<div class="small muted">${t[p.id] ? `${icon("Clock")} ${esc(t[p.id])}${prev ? " · " : ""}` : ""}${prev ? `a ${fmtKm(kmBetween(prev, p))} dalla tappa prima` : ""}</div></div></div>
      <div class="btns"><a class="btn primary" href="${gmDir(p)}" target="_blank" rel="noopener">${icon("Navigation")} Portami qui</a><button class="btn" data-fatto="${p.id}" aria-label="Fatto">Fatto 済</button></div>` : ""}
      <div class="stops">${ids.map(id => `<label class="check${done.has(id) ? " done" : ""}"><input type="checkbox" data-stop="${id}" ${done.has(id) ? "checked" : ""}><span><b>${esc(byId[id].n)}</b>${t[id] ? ` <small class="muted">${esc(t[id])}</small>` : ""}</span></label>`).join("")}</div></div>`;
  }
  const onOggi = () => (location.hash || "#oggi") === "#oggi";
  function bindTrip(today) {
    $("#qspesa")?.addEventListener("click", () => code ? editSpesa({ data: todayJP() }, true) : askWho(true));
    $$("[data-stop]").forEach(c => c.onchange = () => { toggleDone(today, c.dataset.stop, c.checked); setTimeout(() => { if (onOggi()) keepScroll(render); }, 420); });
    $$("[data-fatto]").forEach(b => b.onclick = () => { buzz(); toggleDone(today, b.dataset.fatto, true); keepScroll(render); });
    $("#nearbtn")?.addEventListener("click", () => {
      if (!navigator.geolocation) return toast("Posizione non disponibile");
      toast("Cerco la tua posizione…");
      // la posizione può arrivare dopo qualche secondo: si ridisegna Oggi solo se è ancora sullo schermo
      // "Aggiorna": sempre una posizione nuova (con maximumAge Safari ridava quella di prima, anche dopo un tragitto in metro)
      navigator.geolocation.getCurrentPosition(pos => { nearPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, at: Date.now() }; dataVer++; if (onOggi()) keepScroll(render); },
        geoFail, { enableHighAccuracy: true, timeout: 12000, maximumAge: nearPos ? 0 : 60000 });
    });
  }
  // sera (dalle 21 in Giappone): com'è andata e cosa c'è domani
  function eveningCard(today) {
    if (nowJP() < "21:00" || today === T.fine) return "";
    const d = plan[today] || {}, ids = (d.i || []).filter(id => byId[id]), done = ids.filter(id => d.f?.includes(id));
    let km = 0; for (let j = 1; j < done.length; j++) km += kmBetween(byId[done[j - 1]], byId[done[j]]) * 1.25;
    const sp = speseVive().filter(s => s.data === today && s.cat !== "rimborso"), tot = sp.reduce((a, s) => a + s.eur, 0);
    const tom = DAYS[dayIndex(today) + 1], td = tom && plan[tom], first = td?.i?.map(id => byId[id]).find(Boolean), tb = !first && tom && bookingsOn(tom).find(p => p.ora);
    // giornata libera e senza spese: niente "0/0 tappe · – · –", solo cosa c'è domani
    const stats = ids.length || tot;
    return `<div class="card evening"><h3 style="margin:0">${stats ? "Com'è andata oggi" : "Buonanotte"}</h3>
      ${stats ? `<div class="stat"><div><b>${done.length}/${ids.length}</b><small>tappe</small></div><div><b>${km < 1 ? "–" : fmtKm(km)}</b><small>a piedi (stima)</small></div><div><b>${tot ? fmtInt(tot) + " €" : "–"}</b><small>spesi oggi</small></div></div>` : ""}
      ${tom ? `<p class="small" style="margin:${stats ? 12 : 6}px 0 0"><b>Domani</b> · ${esc(td?.l || (td?.i?.length ? dayTitle(tom) : "giornata libera"))}${first ? ` · prima tappa ${esc(first.n)}${td.t?.[first.id] ? " alle " + esc(td.t[first.id]) : ""}` : tb ? ` · ${esc(tb.titolo)} alle ${esc(tb.ora)}` : ""}</p>` : `<p class="small" style="margin:${stats ? 12 : 6}px 0 0"><b>Domani si torna a casa.</b> Buon viaggio! ✈️</p>`}</div>`;
  }
  // vicino a te: luoghi della lista entro 1,5 km (anche di altri giorni), su richiesta
  let nearPos = null;
  function nearCard(today) {
    if (!nearPos || Date.now() - nearPos.at > 30 * 60e3) return `<div class="card row"><span class="pic" style="--c:#1f9488">${icon("LocateFixed")}</span><div class="grow"><b>Vicino a te</b><div class="small muted">I posti della vostra lista qui intorno</div></div><button class="btn small" id="nearbtn">Mostra</button></div>`;
    const doneToday = new Set(plan[today]?.f || []);
    const list = LUOGHI.filter(p => !p.out && !doneToday.has(p.id)).map(p => [p, kmBetween(nearPos, p)]).filter(([, km]) => km <= 1.5).sort((a, b) => a[1] - b[1]).slice(0, 5);
    return `<div class="card nearl"><div class="between"><h3 style="margin:0">Vicino a te</h3><button class="btn small" id="nearbtn">${icon("RotateCcw")} Aggiorna</button></div>
      ${list.length ? list.map(([p, km]) => `<div class="row" data-place="${p.id}">${photo(p.id, 330)}<div class="grow"><b>${esc(p.n)}</b><div class="small muted">${fmtKm(km)}${dayOf(p.id).includes(today) ? " · in programma oggi" : dayOf(p.id)[0] ? ` · in programma ${short(dayOf(p.id)[0])}` : " · non in programma"}</div></div>${icon("ChevronRight")}</div>`).join("") : `<p class="small muted" style="margin:10px 0 0">Nessun posto della lista entro 1,5 km.</p>`}</div>`;
  }


  const CITTA_METEO = [["Tokyo", 35.68, 139.76], ["Kyoto", 35.01, 135.77], ["Osaka", 34.69, 135.50], ["Nara", 34.68, 135.83], ["Fuji", 35.50, 138.76], ["Kanazawa", 36.56, 136.66]];
  const WMO = c => c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 ? "🌧️" : c <= 77 ? "❄️" : c <= 82 ? "🌦️" : c <= 86 ? "🌨️" : "⛈️";
  const ZCOORD = { tokyo: ["Tokyo", 35.68, 139.76], vicino: ["Kamakura", 35.32, 139.55], kyoto: ["Kyoto", 35.01, 135.77], osaka: ["Osaka", 34.69, 135.50], nara: ["Nara", 34.68, 135.83], fuji: ["Hakone", 35.23, 139.03], kanazawa: ["Kanazawa", 36.56, 136.66], altre: ["Tokyo", 35.68, 139.76] };
  // dove siete quel giorno: zona delle tappe; se è libero, quella dell'hotel (della notte, o di ieri se oggi si lascia) o dell'ultimo giorno in programma
  function whereOn(d) {
    const z = dayZone(d); if (z && z !== "altre") return z;
    const h = hotelFor(d) || hotelFor(DAYS[dayIndex(d) - 1]); if (h?.lat) { const hz = guessZone(h.lat, h.lng); if (hz !== "altre") return hz; }
    for (let i = dayIndex(d) - 1; i >= 0; i--) { const pz = dayZone(DAYS[i]); if (pz && pz !== "altre") return pz; }
    return z || "tokyo";
  }
  async function loadWeather(today) {
    const [city, lat, lng] = ZCOORD[whereOn(today)];
    const key = city + today;
    const paint = w => {
      const pill = $("#wpill"); if (pill && w) { pill.hidden = false; pill.innerHTML = `${WMO(w.cur[1])} ${esc(city)} ${Math.round(w.cur[0])}°`; }
      const el = $("#weather"); if (!el || !w) return;
      $("#wtitle").textContent = "Meteo a " + city;
      el.innerHTML = `<div>Adesso<b>${WMO(w.cur[1])} ${Math.round(w.cur[0])}°</b></div>` + w.days.map(([n, c, mx, mn, pr]) => `<div>${n}<b>${WMO(c)} ${Math.round(mx)}°</b><small>min ${Math.round(mn)}° · pioggia ${pr ?? 0}%</small></div>`).join("");
      $("#wtime").textContent = "agg. " + new Date(w.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    };
    const cached = LS.get("weather2", null);
    if (cached?.key === key) { paint(cached); if (Date.now() - cached.at < 20 * 60e3) return; }
    try {
      const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=2&timezone=Asia%2FTokyo`, { signal: AbortSignal.timeout?.(10e3) })).json();   // rete debole: dopo 10 s si lascia perdere invece di restare su "…"
      const w = { key, at: Date.now(), cur: [j.current.temperature_2m, j.current.weather_code], days: j.daily.time.map((_, i) => [i ? "Domani" : "Oggi", j.daily.weather_code[i], j.daily.temperature_2m_max[i], j.daily.temperature_2m_min[i], j.daily.precipitation_probability_max[i]]) };
      LS.set("weather2", w); paint(w);
    } catch { if (cached?.key !== key) { const el = $("#weather"); if (el) el.innerHTML = `<div style="grid-column:1/-1">${navigator.onLine ? "Meteo non disponibile adesso: riprovo alla prossima apertura" : "Meteo non disponibile offline"}</div>`; } }
  }

  // ——— GIORNI ———
  let selDay = LS.get("selDay", null), editMode = false;
  // toglie una tappa da un giorno insieme al suo orario e alla spunta "fatta"; restituisce quanto serve per rimetterla
  function takeStop(d, id) {
    const dd = getDay(d), k = dd.i.indexOf(id); if (k < 0) return null;
    const s = { d, id, k, prev: dd.i[k - 1], next: dd.i[k + 1], tm: dd.t?.[id], done: !!dd.f?.includes(id) };
    dd.i.splice(k, 1);
    if (dd.t?.[id]) { delete dd.t[id]; if (!Object.keys(dd.t).length) delete dd.t; }
    if (s.done) dd.f = dd.f.filter(x => x !== id);
    return s;
  }
  // "Annulla": la rimette al suo posto anche se intanto il giorno è cambiato (dopo la tappa che la precedeva, o prima
  // di quella che la seguiva), con orario e spunta; se intanto qualcuno l'ha già rimessa non si raddoppia
  function putStop(s) {
    const dd = getDay(s.d);
    if (!dd.i.includes(s.id)) {
      const a = dd.i.indexOf(s.prev), b = dd.i.indexOf(s.next);
      dd.i.splice(a >= 0 ? a + 1 : b >= 0 ? b : Math.max(0, Math.min(+s.k || 0, dd.i.length)), 0, s.id);   // posizione rovinata (negativa, testo): mai da fondo
    }
    if (s.tm && !dd.t?.[s.id]) (dd.t ||= {})[s.id] = s.tm;
    if (s.done) { const f = new Set([...(dd.f || []), s.id]); dd.f = dd.i.filter(x => f.has(x)); }
  }
  // giorno da mostrare: quello chiesto, se no l'ultimo guardato; durante il viaggio il primo giro su Giorni di ogni
  // giornata (seenOn = giornata in cui si è guardato l'ultima volta) parte da oggi
  function pickDay(sel, sub, today, seenOn) {
    if (sub && DAYS.includes(sub)) return sub;
    if (DAYS.includes(today) && seenOn !== today) return today;
    return DAYS.includes(sel) ? sel : DAYS.includes(today) ? today : DAYS[0];
  }
  const ZSHORT = { tokyo: "Tokyo", vicino: "Dintorni", kyoto: "Kyoto", osaka: "Osaka", nara: "Nara", fuji: "Fuji", kanazawa: "Kanaz.", altre: "Altro" };
  function renderGiorni(sub) {
    const today = todayJP();
    selDay = pickDay(selDay, sub, today, LS.get("selDayOn", null));
    LS.set("selDay", selDay); LS.set("selDayOn", today);
    const d = selDay, i = dayIndex(d), day = getDay(d);
    const live = day.i.filter(id => byId[id]);   // tappe di luoghi che esistono ancora (uno eliminato non lascia buchi)
    // percorso: le tappe ancora da fare (quelle già fatte non servono più), tutte se ne resta una sola
    const togo = live.filter(id => !day.f?.includes(id)), route = togo.length > 1 ? togo : live;
    const first = live.map(id => byId[id]).find(p => photoUrl(p.id));
    const editedBy = lastEdit?.by && lastEdit.by !== "?" ? ` · ultima modifica di ${esc(lastEdit.by)}` : "";

    view.innerHTML = `
      <div class="daystrip" id="strip">${DAYS.map((x, k) => { const z = dayZone(x), prev = k ? dayZone(DAYS[k - 1]) : null, move = z && prev && z !== prev; return `<a class="dchip${x === d ? " on" : ""}${x === today ? " today" : ""}" href="#giorni/${x}" style="--c:${z ? zona[z].colore : "var(--muted)"}" ${x === d ? ' aria-current="page"' : ""} aria-label="Giorno ${k + 1}, ${fmtDay(x)}${x === today ? ", oggi" : ""}${z ? ", " + zona[z].nome : landsOn(x) ? ", arrivo" : flightOn(x) ? ", partenza" : ", libero"}${move ? ", trasferimento" : ""}"><small>${fmtDay(x, { weekday: "short" }).replace(".", "")}</small><b>${fmtDay(x, { day: "numeric" })}</b><em>${move ? icon("TrainFront") : ""}${z ? ZSHORT[z] : landsOn(x) ? "arrivo" : flightOn(x) ? "partenza" : "libero"}</em></a>`; }).join("")}</div>
      <div class="daycover" id="cover">${first ? `<div class="ph" data-bg="${photoUrl(first.id, 960)}"></div>` : art()}
        <span class="dn">Giorno ${i + 1}<small>/ ${DAYS.length}</small></span>
        <div class="dtxt"><div class="kicker">${fmtDay(d)}</div>${editMode ? `<input id="dlabel" value="${esc(day.l)}" placeholder="Dai un nome al giorno…" aria-label="Nome del giorno">` : `<div class="dtitle">${esc(dayTitle(d))}</div>`}</div>
      </div>
      ${editMode ? `<textarea id="dnote" rows="2" placeholder="Nota del giorno (orari, treni, cose da ricordare)…" style="margin-bottom:14px">${esc(day.n || "")}</textarea>`
        : day.n ? `<div class="daynote">${icon("Sparkles")}<span>${esc(day.n)}</span></div>` : ""}
      ${dayPren(d)}
      <div class="dayact">
        <button id="add">${icon("Plus")}<span>Aggiungi</span></button>
        ${live.length ? `<a href="#mappa" id="dmap">${icon("Map")}<span>Mappa</span></a>` : `<button disabled>${icon("Map")}<span>Mappa</span></button>`}
        ${live.length > 1 ? `<a href="${gmRoute(route)}" id="droute" target="_blank" rel="noopener">${icon("Route")}<span>Percorso</span></a>` : `<button disabled>${icon("Route")}<span>Percorso</span></button>`}
        <button id="edit" class="${editMode ? "on" : ""}" ${live.length || editMode ? "" : "disabled"}>${icon(editMode ? "Check" : "Pencil")}<span>${editMode ? "Fatto" : "Modifica"}</span></button>
      </div>
      ${editMode && live.length ? `<p class="small muted" style="margin:0 0 6px">Trascina il numero per cambiare l'ordine · metti un orario alle tappe</p>`
        : live.length > 1 ? `<p class="small muted" style="margin:0 0 6px">Tieni premuta una tappa per spostarla · scorri a sinistra per toglierla</p>` : ""}
      ${live.length ? `<ul class="tl${editMode ? " editing" : ""}">${day.i.map((id, k) => {
        const p = byId[id]; if (!p) return "";
        const at = live.indexOf(id), next = byId[live[at + 1]], tm = day.t?.[id];
        const right = editMode ? `<div class="edit">${timeIn(`class="ttime" data-time="${id}" value="${esc(tm || "")}" aria-label="Orario di ${esc(p.n)}"`)}<button class="iconbtn danger" data-rm="${k}" aria-label="Rimuovi ${esc(p.n)}">${icon("Trash2")}</button></div>` : "";
        const row = placeRow(p, { noDays: true, compact: true, noZone: true, right, day: d }).replace('<div class="meta">', `<div class="meta">${closedOn(p, d) ? closedPill(p, d) : ""}${tm ? `<span class="pill">${icon("Clock")} ${esc(tm)}</span>` : ""}`);
        const fatto = day.f?.includes(id);
        return `<li data-k="${k}"${fatto ? ' class="done"' : ""}>${editMode ? `<span class="n grip" data-grip="${k}" style="background:${zona[p.z].colore}" aria-hidden="true">${icon("GripVertical")}</span>${at > 0 ? `<button class="sr" data-mv="${id}" data-to="${at - 1}">Sposta su: ${esc(p.n)}</button>` : ""}${at < live.length - 1 ? `<button class="sr" data-mv="${id}" data-to="${at + 1}">Sposta giù: ${esc(p.n)}</button>` : ""}` : fatto ? `<span class="n done" role="img" aria-label="Fatta">済</span>` : `<span class="n" style="background:${zona[p.z].colore}">${at + 1}</span>`}<div class="sw">${editMode ? "" : `<div class="swipebg">${icon("Trash2")} Togli</div>`}${row}</div>${next ? `<div class="hop">${hop(p, next)}</div>` : ""}</li>`;
      }).join("")}</ul>` : landsOn(d) ? `<div class="empty" style="margin-top:14px">Si atterra${landsOn(d).oraA ? " alle " + esc(landsOn(d).oraA) : ""}: il resto della giornata è vostro.<br><button class="btn small primary" id="add2" style="margin-top:10px">${icon("Plus")} Aggiungi tappe</button></div>`
        : flightOn(d) ? `<div class="empty" style="margin-top:14px">Giorno della partenza: niente tappe in programma.<br><button class="btn small" id="add2" style="margin-top:10px">${icon("Plus")} Aggiungi una tappa</button></div>`
        : notArrived() ? `<div class="empty" style="margin-top:14px">Il programma non è ancora arrivato su questo telefono: serve la rete una volta. Poi c'è anche offline.</div>`
        : `<div class="empty" style="margin-top:14px">Nessuna tappa per questo giorno.<br><button class="btn small primary" id="add2" style="margin-top:10px">${icon("Plus")} Aggiungi tappe</button></div>`}
      <div class="btns daynav">
        ${i > 0 ? `<a class="btn" href="#giorni/${DAYS[i - 1]}">‹ Giorno ${i}</a>` : ""}
        ${i < DAYS.length - 1 ? `<a class="btn" href="#giorni/${DAYS[i + 1]}">Giorno ${i + 2} ›</a>` : ""}
      </div>
      <div class="card daysync">
        <div class="row"><span class="contact"><span class="ic">${icon(sync ? "Users" : "Smartphone")}</span></span><div class="grow small">${sync
          ? `<b>Programma condiviso</b> tra voi quattro<div class="muted"><span id="dsync">${syncStatus === "online" ? "Sincronizzato" : "In attesa di rete"}</span>${editedBy}</div>`
          : `<b>Programma salvato su questo telefono</b><div class="muted">Per mandarlo agli altri usa Condividi.</div>`}</div></div>
        ${sync ? "" : `<div class="btns"><button class="btn small" id="share">${icon("Share2")} Condividi</button></div>`}
      </div>
    `;
    $("#strip .on")?.scrollIntoView({ inline: "center", block: "nearest" });
    // il giorno toccato si accende subito, mentre il contenuto si prepara a scorrere
    $("#strip").addEventListener("click", e => { const c = e.target.closest(".dchip"); if (!c || c.classList.contains("on")) return; const o = $("#strip .on"); o?.classList.remove("on"); o?.removeAttribute("aria-current"); c.classList.add("on"); c.setAttribute("aria-current", "page"); buzz(); });
    bindPcards();
    // nome e nota si salvano mentre si scrive: chiudendo l'app con la tastiera aperta iPhone non fa uscire dal campo
    const textField = (sel, k) => $(sel)?.addEventListener("input", e => { const v = e.target.value.trim(); if (getDay(d)[k] !== v) { getDay(d)[k] = v; savePlan(); } });
    textField("#dlabel", "l"); textField("#dnote", "n");
    $("#droute")?.addEventListener("click", () => { if (route.length > ROUTE_MAX) toast(`Google Maps prende ${ROUTE_MAX} tappe alla volta: il percorso arriva fino a ${byId[route[ROUTE_MAX - 1]].n}`); });
    $("#add").onclick = () => openPicker(d);
    $("#add2")?.addEventListener("click", () => openPicker(d));
    $("#dmap")?.addEventListener("click", () => { mapFilter = { z: "all", d }; });
    $("#edit").onclick = () => { editMode = !editMode; keepScroll(() => renderGiorni()); };
    // togli una tappa (con "Annulla")
    const removeStop = k => {
      const s = takeStop(d, getDay(d).i[k]); if (!s) return;
      savePlan(); keepScroll(() => renderGiorni());
      toast(`${byId[s.id]?.n || "Tappa"}: tolta`, () => { markFresh(s.id); putStop(s); savePlan(); keepScroll(() => renderGiorni()); });
    };
    $$("[data-rm]").forEach(b => b.onclick = () => collapse(b.closest("li")).then(() => removeStop(+b.dataset.rm)));
    $$("[data-time]").forEach(inp => inp.onchange = () => {
      const dd = getDay(d); dd.t ||= {};
      if (inp.value) dd.t[inp.dataset.time] = inp.value; else delete dd.t[inp.dataset.time];
      if (!Object.keys(dd.t).length) delete dd.t;
      savePlan();
    });
    // riordino: la tappa segue il dito e le altre le fanno posto; vicino al bordo alto o basso la pagina scorre da sola,
    // così anche nei giorni lunghi l'ultima tappa arriva fino in cima. Restituisce move(y) / end()
    // Mentre si sposta, le modifiche degli altri aspettano (pendingRemote): ridisegnando, la tappa sotto il dito sparirebbe.
    // Alla fine si sposta la tappa per nome, non per posizione: se intanto il giorno è cambiato, finisce comunque
    // dopo la tappa che le sta sopra sullo schermo (o prima di quella sotto)
    const moveStop = (shown, id, to) => {
      const dd = getDay(d);
      if (!id || !dd.i.includes(id)) return false;
      const want = shown.filter(x => x !== id); want.splice(to, 0, id);
      const above = want.slice(0, to).reverse(), below = want.slice(to + 1);
      // le tappe di luoghi che non ci sono più restano dove sono
      const rest = dd.i.filter(x => x !== id), a = above.find(x => rest.includes(x)), b = below.find(x => rest.includes(x));
      rest.splice(a ? rest.indexOf(a) + 1 : b ? rest.indexOf(b) : to, 0, id);
      if (rest.join() === dd.i.join()) return false;
      dd.i = rest; savePlan(); buzz(); return true;
    };
    // con VoiceOver non si trascina: "Sposta su / giù" (nascosti a chi vede); dopo, il fuoco resta sulla tappa spostata
    $$("[data-mv]").forEach(b => b.onclick = () => {
      const id = b.dataset.mv, shown = getDay(d).i.filter(x => byId[x]), to = +b.dataset.to, up = to < shown.indexOf(id);
      if (!moveStop(shown, id, to)) return;
      keepScroll(() => renderGiorni());
      const bs = $$(`[data-mv="${id}"]`); (up ? bs[0] : bs[bs.length - 1])?.focus();
    });
    const startReorder = (li, y0) => {
      reordering?.end();
      const items = [...li.parentElement.children], from = items.indexOf(li), s0 = SC.scrollTop;
      const shown = getDay(d).i.filter(x => byId[x]), id = shown[from];
      const rects = items.map(x => { const r = x.getBoundingClientRect(); return { top: r.top + s0, h: r.height }; }), h = rects[from].h;
      let to = from, y = y0, raf = 0;
      li.classList.add("dragging"); buzz();
      const paint = () => {
        const dy = y - y0 + SC.scrollTop - s0, mid = rects[from].top + h / 2 + dy;
        li.style.transform = `translateY(${dy}px)`;
        to = rects.filter((r, j) => j !== from && r.top + r.h / 2 < mid).length;
        items.forEach((x, j) => { if (j === from) return; x.style.transform = from < to && j > from && j <= to ? `translateY(${-h}px)` : to < from && j >= to && j < from ? `translateY(${h}px)` : ""; });
      };
      const tick = () => {
        raf = 0;
        const top = ($(".top")?.offsetHeight || 0) + 70, bottom = innerHeight - 150;   // sopra la testata, sotto la barra delle schede
        const v = y < top ? -Math.min(18, (top - y) / 4) : y > bottom ? Math.min(18, (y - bottom) / 4) : 0;
        const before = SC.scrollTop; if (v) SC.scrollTop += v;
        paint(); if (v && SC.scrollTop !== before) raf = requestAnimationFrame(tick);
      };
      const r = {
        move(ny) { y = ny; if (!raf) raf = requestAnimationFrame(tick); },
        end() {
          if (reordering !== r) return; reordering = null;
          cancelAnimationFrame(raf);
          items.forEach(x => (x.style.transform = "")); li.classList.remove("dragging");
          if (to !== from) moveStop(shown, id, to);
          if (pendingRemote && !sheetOpen() && !typingNow()) { pendingRemote = false; rerender(); } else keepScroll(() => renderGiorni());
        },
      };
      reordering = r;
      return r;
    };
    // in Modifica: trascina il numero
    $$("[data-grip]").forEach(g => g.addEventListener("pointerdown", e => {
      e.preventDefault();
      const r = startReorder(g.closest("li"), e.clientY);
      g.setPointerCapture(e.pointerId);
      const move = ev => r.move(ev.clientY);
      const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); r.end(); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
    }));
    // fuori da Modifica: tieni premuta una tappa e trascinala (come nei Promemoria di iPhone)
    let reorder = null;
    if (!editMode) $$(".tl li").forEach(li => {
      let t = null, x0 = 0, y0 = 0;
      const block = e => {   // niente scorrimento della pagina mentre si sposta
        if (reorder && reordering !== reorder) reorder = null;   // finito da fuori (app in secondo piano)
        if (reorder) { e.preventDefault(); reorder.move(e.touches[0].clientY); } else document.removeEventListener("touchmove", block);
      };
      const stop = e => {
        clearTimeout(t); t = null;
        if (!reorder) return;
        e.preventDefault();   // niente tocco dopo: non apre la scheda del luogo
        document.removeEventListener("touchmove", block); const r = reorder; reorder = null; r.end();
      };
      li.addEventListener("touchstart", e => {
        if (e.touches.length > 1 || e.target.closest("a, button, input, select, .hop")) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        clearTimeout(t); t = setTimeout(() => { t = null; reorder = startReorder(li, y0); document.addEventListener("touchmove", block, { passive: false }); }, 420);
      }, { passive: true });
      li.addEventListener("touchmove", e => { if (t && Math.hypot(e.touches[0].clientX - x0, e.touches[0].clientY - y0) > 8) { clearTimeout(t); t = null; } }, { passive: true });
      li.addEventListener("touchend", stop); li.addEventListener("touchcancel", stop);
    });
    // scorri una tappa verso sinistra per toglierla
    if (!editMode) $$(".tl li").forEach(li => {
      const card = $(".place", li); if (!card) return;
      let x0 = 0, y0 = 0, dx = 0, on = null;
      li.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; on = null; card.style.transition = "none"; }, { passive: true });
      li.addEventListener("touchmove", e => {
        if (reorder) return;   // la tappa si sta spostando: non è uno scorrimento per toglierla
        const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
        if (on === null && (Math.abs(mx) > 10 || Math.abs(my) > 10)) on = Math.abs(mx) > Math.abs(my) * 1.3 && mx < 0;
        if (!on) return;
        dx = Math.min(0, mx); card.style.transform = `translateX(${dx}px)`; li.classList.add("swiping"); li.classList.toggle("swipe-go", dx < -110);
      }, { passive: true });
      li.addEventListener("touchend", () => {
        card.style.transition = "";
        if (on && dx < -110) { card.style.transform = "translateX(-110%)"; setTimeout(() => collapse(li).then(() => removeStop(+li.dataset.k)), 140); }
        else { card.style.transform = ""; li.classList.remove("swipe-go"); setTimeout(() => li.classList.remove("swiping"), 220); }
      });
    });
    $("#share")?.addEventListener("click", sharePlan);
  }
  // Giorni: tocchi sui giorni e scorrimento sulla copertina, ascoltati su tutto il documento così valgono anche
  // mentre il contenuto sta ancora scorrendo (la copertina sotto il dito può essere quella del giorno che sta uscendo)
  (() => {
    let g = null;
    const inBand = (el, y) => { const r = el?.getBoundingClientRect(); return !!r && y >= r.top && y <= r.bottom; };   // solo in altezza: mentre scorre di lato la copertina è spostata
    const curDay = () => { const c = location.hash.split("/")[1]; return DAYS.includes(c) ? c : selDay; };
    document.addEventListener("touchstart", e => {
      g = null; if (!location.hash.startsWith("#giorni") || e.touches.length !== 1 || sheetOpen()) return;
      const t = e.touches[0]; g = { x: t.clientX, y: t.clientY, at: performance.now(), cover: inBand($("#cover"), t.clientY) && !editMode };
    }, { passive: true });
    document.addEventListener("touchend", e => {
      if (!g) return; const t = e.changedTouches[0], dx = t.clientX - g.x, dy = t.clientY - g.y, s0 = g; g = null;
      // tocco su un giorno (fila in alto o "Giorno N ›"): si cambia appena il dito si alza. Se si aspettasse il click,
      // iOS scarterebbe i tocchi ravvicinati (li tratta come doppio tocco) e cambiare giorno di corsa non funzionerebbe
      const day = Math.hypot(dx, dy) < 10 && performance.now() - s0.at < 600 && e.target.closest?.("#strip .dchip, .daynav a");
      if (day) {
        e.preventDefault();   // niente click dopo: il giorno è già cambiato
        const h = day.getAttribute("href");
        if (day.classList.contains("dchip") && h !== location.hash) { $("#strip .on")?.classList.remove("on"); day.classList.add("on"); }
        if (h !== location.hash) { buzz(); go(h); }
        return;
      }
      if (s0.cover && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        const j = DAYS.indexOf(curDay()) + (dx < 0 ? 1 : -1); if (DAYS[j]) go("#giorni/" + DAYS[j]); return;
      }
    }, { passive: false });
  })();
  // ridisegna senza muovere quello che si sta guardando: se intanto arriva una prenotazione o una spesa più in alto
  // (da un altro telefono) la card sotto gli occhi resta dov'era, invece di scivolare giù
  let keeping = false;   // ridisegno sul posto: le liste lunghe si disegnano intere, sennò la pagina risale
  function keepScroll(fn) {
    const y = SC.scrollTop, hb = $(".top")?.getBoundingClientRect().bottom || 0;
    const a = y > 0 ? $$("#view [data-pren].pcard, #view [data-spesa]").find(e => e.getBoundingClientRect().bottom > hb) : null;
    const key = a && (a.dataset.pren ? `[data-pren="${CSS.escape(a.dataset.pren)}"].pcard` : `[data-spesa="${CSS.escape(a.dataset.spesa)}"]`), off = a?.getBoundingClientRect().top;
    keeping = true; try { fn(); } finally { keeping = false; }
    SC.scrollTop = y;
    const b = key && $("#view " + key); if (b) SC.scrollTop += b.getBoundingClientRect().top - off;
  }

  // changed: il giorno è già cambiato prima di aprire (es. luogo nuovo appena creato da qui), chiudendo va ridisegnato
  function openPicker(d, changed) {
    let fz = dayZone(d) || "all", fq = "";
    const v0 = changed ? -1 : dataVer;
    const draw = el => {
      const list = LUOGHI.filter(p => !p.out && (fz === "all" || p.z === fz) && (!fq || matches(p.n + " " + p.jp + " " + p.d, fq)));
      $("#pk-list", el).innerHTML = list.map(p => {
        const inDay = plan[d]?.i?.includes(p.id);
        const other = dayOf(p.id).filter(x => x !== d);
        return placeRow(p, { noDays: true, compact: true, noZone: fz !== "all", day: d, right: `<span class="iconbtn" style="${inDay ? "background:var(--ok);color:#fff" : ""}">${icon(inDay ? "Check" : "Plus")}</span>` })
          .replace('class="place', `data-pick="${p.id}" class="place`).replace(/data-place="[^"]+"/, "")
          .replace('<div class="meta">', `<div class="meta">${closedOn(p, d) ? closedPill(p, d) : ""}${other.length ? `<span class="pill">già il ${other.map(short).join(", ")}</span>` : ""}`);
      }).join("") + `<button class="btn addl" data-newl style="width:100%;margin-top:6px">${icon("Plus")} ${fq ? `Non c'è? Aggiungi «${esc($("#pk-q", el).value.trim())}»` : "Aggiungi un luogo che non è in lista"}</button>`;
    };
    openSheet(`
      <h2>Giorno ${dayIndex(d) + 1}</h2><p class="lead">${cap1(fmtDay(d))} · tocca per aggiungere o togliere</p>
      <div class="searchbox">${icon("Search")}<input type="search" id="pk-q" placeholder="Cerca un luogo…" autocomplete="off"></div>
      <div class="chips">${[["all", "Tutte"], ...ZONE.map(z => [z.id, z.nome])].map(([id, n]) => `<button class="chip${id === fz ? " on" : ""}" data-pz="${id}">${id !== "all" ? `<span class="dot" style="background:${zona[id].colore}"></span>` : ""}${esc(n)}</button>`).join("")}</div>
      <div id="pk-list"></div>
      <div class="sheetfoot" style="position:sticky;bottom:0;padding-top:10px;background:linear-gradient(transparent, var(--bg) 30%)"><button class="btn primary" data-close style="width:100%">Fatto</button></div>
    `, el => {
      draw(el);
      $("#pk-q", el).oninput = e => { fq = e.target.value.toLowerCase().trim(); draw(el); };
      $$("[data-pz]", el).forEach(c => c.onclick = () => { fz = c.dataset.pz; $$("[data-pz]", el).forEach(x => x.classList.toggle("on", x === c)); draw(el); });
      $("#pk-list", el).onclick = e => {
        if (e.target.closest("[data-newl]")) return editLuogo({ n: $("#pk-q", el).value.trim() }, d);
        const it = e.target.closest("[data-pick]"); if (!it) return;
        const day = getDay(d); const id = it.dataset.pick; const k = day.i.indexOf(id);
        // eliminato intanto da un altro (il foglio era già aperto): niente tappa di un luogo che non c'è più
        if (k < 0 && (!byId[id] || byId[id].gone)) { toast("Intanto questo luogo è stato eliminato da un altro"); return draw(el); }
        if (k >= 0) takeStop(d, id); else { day.i.push(id); markFresh(id); buzz(); if (closedOn(byId[id], d)) toast(`Attenzione: ${byId[id].n} è chiuso ${closedTxt(byId[id], d)}`); }
        savePlan(); draw(el);
      };
    }, () => { if (dataVer !== v0 && location.hash.startsWith("#giorni")) keepScroll(render); });
  }

  // ——— condivisione programma via link (quando la sync non è attiva) ———
  const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
  async function sharePlan() {
    const clean = Object.fromEntries(Object.entries(plan).filter(([, v]) => v.l || v.n || v.i.length));
    const url = location.origin + location.pathname + "#import=" + b64e(JSON.stringify({ p: clean, b: [...booked] }));
    const text = "Ecco il programma aggiornato del Giappone 🇯🇵 — aprilo per importarlo:";
    try {
      if (navigator.share) await navigator.share({ title: "Programma Giappone", text, url });
      else { await navigator.clipboard.writeText(url); toast("Link copiato: mandalo nel gruppo"); }
    } catch (e) { if (e?.name !== "AbortError") prompt("Copia questo link:", url); }
  }
  function maybeImport() {
    // link con una prenotazione già compilata (#pren=…): apre il modulo pronto, si controlla e si salva
    const q = location.hash.match(/^#pren=(.+)$/);
    if (q) {
      let d = null; try { d = JSON.parse(b64d(q[1])); } catch {}
      land("#utility/prenotazioni");
      if (!d || !PTYPE[d.tipo]) { toast("Link non valido"); return true; }
      if (!code) { askWho(true); return true; }
      const p = {}; for (const k of ["tipo", "titolo", "dal", "al", "ora", "da", "a", "codice", "link", "note", "indirizzo", "jp"]) if (typeof d[k] === "string") p[k] = d[k].slice(0, 400);
      const dup = lists.prenotazioni.find(x => x.tipo === p.tipo && x.dal === p.dal && (x.ora || "") === (p.ora || ""));
      setTimeout(() => { if (dup) toast("Questa prenotazione c'è già"); editPren(dup || p); }, 350);
      return true;
    }
    const m = location.hash.match(/^#import=(.+)$/); if (!m) return false;
    // link rotto, troncato o con dati rovinati: avviso e niente import (prima "null" o un giorno vuoto davano la pagina bianca)
    let data; try { data = JSON.parse(b64d(m[1])); } catch {}
    if (!data || typeof data !== "object" || !data.p || typeof data.p !== "object" || Array.isArray(data.p)) { history.replaceState(null, "", "#giorni"); render(); toast("Link non valido: fatevelo rimandare"); return true; }
    const p = Object.fromEntries(Object.entries(cleanPlan(data.p)).filter(([d]) => DAYS.includes(d))), b = Array.isArray(data.b) ? data.b.filter(x => typeof x === "string") : null;
    const n = Object.values(p).reduce((s, d) => s + d.i.length, 0), g = Object.values(p).filter(d => d.i.length || d.l || d.n).length, nb = b?.length || 0;
    if (!g && !nb) { history.replaceState(null, "", "#giorni"); render(); toast("Link non valido: fatevelo rimandare"); return true; }
    history.replaceState(null, "", "#giorni"); render();
    openSheet(`<h2>Importa programma</h2><p>Questo link contiene un programma con <b>${n} ${n === 1 ? "tappa" : "tappe"}</b> in ${g} ${g === 1 ? "giorno" : "giorni"}${nb ? ` e ${nb} ${nb === 1 ? "prenotazione segnata" : "prenotazioni segnate"}` : ""}.</p><p class="muted small">${code ? "Sostituirà il programma condiviso, per tutti e quattro." : "Sostituirà il programma salvato su questo telefono."}</p><div class="btns"><button class="btn" data-close>Annulla</button><button class="btn primary" id="imp">Importa</button></div>`, el => {
      $("#imp", el).onclick = () => {
        plan = p; if (b) booked = new Set(b);
        savePlan(); closeSheet(); toast("Programma importato ✓"); render();
      };
    });
    return true;
  }

  // ——— LUOGHI ———
  // liste lunghe: si disegnano subito le prime righe (quelle che si vedono), il resto al frame successivo
  let progTok = 0, progRest = null;
  function putProgressive(el, html) {
    const tok = ++progTok, cut = html.split(/(?=<h3>|<div class="place)/);
    if (cut.length <= 30 || keeping) { el.innerHTML = html; lazyScan(); return; }
    el.innerHTML = cut.slice(0, 26).join(""); lazyScan();
    const rest = () => { progRest = null; if (tok !== progTok) return; el.insertAdjacentHTML("beforeend", cut.slice(26).join("")); lazyScan(); };
    progRest = rest; setTimeout(() => progRest === rest && rest(), 40);
  }
  let lf = { z: "all", q: "", out: false, pren: false, mine: false, near: null, view: LS.get("lview", "g") };
  // galleria: per ogni città una fila di card a foto piena da sfogliare (come Apple Maps); l'elenco resta per cercare e filtrare
  function galCard(p) {
    const ds = dayOf(p.id), [ic, col] = cat(p), u = photoUrl(p.id, 960);
    return `<div class="gcard${p.id === freshId ? " fresh" : ""}" data-place="${p.id}">${u ? `<div class="ph" data-bg="${u}"></div>` : `<div class="ph none" style="background:linear-gradient(135deg, ${zona[p.z].colore}, ${col})">${icon(ic)}</div>`}
      <div class="gin"><b>${esc(p.n)}</b>${p.jp ? `<small class="jp">${esc(p.jp)}</small>` : ""}<div class="gtags">${ds[0] ? `<span>${icon("CalendarDays")} ${short(ds[0])}</span>` : ""}${p.pren ? `<span${booked.has(p.id) ? ' class="ok"' : ""}>${booked.has(p.id) ? "済 prenotato" : `${icon("Ticket")} da prenotare`}</span>` : ""}${p.dur ? `<span>${icon("Clock")} ${esc(p.dur.length > 24 ? p.dur.slice(0, 22).trimEnd() + "…" : p.dur)}</span>` : ""}</div></div></div>`;   // durata lunga: per intero nella scheda
  }
  let nearWait = false;   // posizione chiesta e non ancora arrivata
  function renderLuoghi() {
    // ridisegno sul posto (es. chiusa la scheda dopo una modifica): le file di foto restano dove le avevi sfogliate
    const galX = Object.fromEntries($$("#view .gal[data-gz]").map(g => [g.dataset.gz, g.scrollLeft]));
    if (LUOGHI.length <= BASE_N) lf.mine = false;   // il filtro "Aggiunti da voi" sparisce: non deve restare acceso di nascosto
    view.innerHTML = `
      <div class="between"><h2>Luoghi</h2><button class="btn small primary" id="addl" data-top>${icon("Plus")} Aggiungi</button></div><p class="lead">${LUOGHI.filter(p => !p.out && !p.mine).length} posti dalla vostra lista Wanderlog${LUOGHI.length > BASE_N ? ` · ${LUOGHI.length - BASE_N} ${LUOGHI.length - BASE_N === 1 ? "aggiunto" : "aggiunti"} da voi` : ""}</p>

      <div class="searchbox">${icon("Search")}<input type="search" id="lq" placeholder="Cerca templi, quartieri, cibo…" value="${esc(lf.q)}" autocomplete="off"></div>
      <div class="chips">
        ${[["all", "Tutte"], ...ZONE.map(z => [z.id, z.nome])].map(([id, n]) => `<button class="chip${lf.z === id ? " on" : ""}" data-z="${id}">${id !== "all" ? `<span class="dot" style="background:${zona[id].colore}"></span>` : ""}${esc(n)}</button>`).join("")}
      </div>
      <div class="chips" style="padding-top:0">
        <button class="chip${lf.near ? " on" : ""}" id="fnear">${icon("LocateFixed")} Vicino a me</button>
        <button class="chip${lf.pren ? " on" : ""}" id="fpren">${icon("Ticket")} Da prenotare</button>
        ${LUOGHI.length > BASE_N ? `<button class="chip${lf.mine ? " on" : ""}" id="fmine">${icon("UserRound")} Aggiunti da voi</button>` : ""}
        <button class="chip${lf.out ? " on" : ""}" id="fout">Scartati ed eliminati</button>
      </div>
      <div class="between" style="margin:0 0 4px"><span class="small muted" id="lcount"></span><div class="seg lview"><button data-lv="g">${icon("LayoutGrid")} Foto</button><button data-lv="l">${icon("ListChecks")} Elenco</button></div></div>
      <div id="llist"></div>`;
    const draw = () => {
      const qq = lf.q.toLowerCase().trim();
      // vista a foto anche con i filtri (da prenotare, aggiunti da voi, scartati); con ricerca o "vicino a me" resta l'elenco
      const gallery = lf.view === "g" && !qq && !lf.near;
      $$("[data-lv]").forEach(b => b.classList.toggle("on", b.dataset.lv === lf.view));
      $(".lview")?.classList.toggle("off", !!(qq || lf.near));
      if (gallery) {
        const keep = p => (lf.out || !p.out) && (!lf.pren || p.pren) && (!lf.mine || p.mine);
        const zs = lf.z === "all" ? ZONE.map(z => z.id) : [lf.z];
        let html = "", n = 0;
        const group = (ps, title, col) => { if (!ps.length) return; n += ps.length; html += `<h3 class="galh">${col ? `<span class="dot" style="background:${col}"></span>` : ""}${esc(title)}<small>${ps.length}</small></h3><div class="gal" data-gz="${esc(title)}">${ps.map(galCard).join("")}</div>`; };
        for (const z of zs) group(LUOGHI.filter(p => !p.out && p.z === z && keep(p)).sort((a, b) => (dayOf(a.id)[0] || "9").localeCompare(dayOf(b.id)[0] || "9") || (photoUrl(b.id) ? 1 : 0) - (photoUrl(a.id) ? 1 : 0)), zona[z].nome, zona[z].colore);
        if (lf.out) group(LUOGHI.filter(p => p.out && (lf.z === "all" || p.z === lf.z) && keep(p)), "Scartati ed eliminati");
        $("#lcount").textContent = `${n} ${n === 1 ? "posto" : "posti"}`;
        $("#llist").innerHTML = html || `<p class="empty">Nessun risultato</p>`;
        $$("#llist .gal[data-gz]").forEach(g => { if (galX[g.dataset.gz]) g.scrollLeft = galX[g.dataset.gz]; });
        lazyScan(); return;
      }
      const list = LUOGHI.filter(p => (lf.out || !p.out) && (lf.z === "all" || p.z === lf.z) && (!lf.pren || p.pren) && (!lf.mine || p.mine) && (!qq || matches(p.n + " " + p.jp + " " + p.d + " " + (CAT[p.c]?.[2] || "") + " " + zona[p.z].nome, qq)))
        .sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (lf.near ? kmBetween(lf.near, a) - kmBetween(lf.near, b) : zoneOrder[a.z] - zoneOrder[b.z]));
      let last = null, html = "";
      // niente risultati con zona o filtri accesi: prima di "Aggiungilo" (che creerebbe un doppione) si dice dove sono
      let hits = [];
      const empty = () => {
        if (!qq) return `<p class="empty">Nessun risultato</p>`;
        hits = LUOGHI.filter(p => matches(p.n + " " + p.jp + " " + p.d + " " + (CAT[p.c]?.[2] || "") + " " + zona[p.z].nome, qq)); const all = hits.length;
        return all ? `<div class="empty">Nessun luogo per «${esc(lf.q.trim())}» con questi filtri, ma ${all === 1 ? "ce n'è 1" : `ce ne sono ${all}`} togliendoli.<br><button class="btn small primary" id="clrf" style="margin-top:10px">${icon("Search")} Cerca dappertutto</button></div>`
          : `<div class="empty">Nessun luogo trovato per «${esc(lf.q.trim())}».<br><button class="btn small primary" id="addq" style="margin-top:10px">${icon("Plus")} Aggiungilo</button></div>`;
      };
      const wire = () => {
        $("#addq")?.addEventListener("click", () => editLuogo({ n: lf.q.trim() }));
        $("#clrf")?.addEventListener("click", () => { Object.assign(lf, { z: "all", pren: false, mine: false, out: lf.out || hits.every(p => p.out) }); keepScroll(renderLuoghi); });
      };
      if (lf.near) {
        const near = list.slice(0, 40);
        $("#lcount").textContent = list.length > 40 ? `I 40 più vicini su ${list.length}` : `${list.length} ${list.length === 1 ? "posto" : "posti"}, dal più vicino`;
        putProgressive($("#llist"), near.map(p => placeRow(p).replace('<div class="meta">', `<div class="meta"><span class="pill">${icon("Navigation")} ${fmtKm(kmBetween(lf.near, p))}</span>`)).join("") || empty());
        wire(); return;
      }
      for (const p of list) {
        const key = p.out ? "out" : p.z;
        if (key !== last && lf.z === "all") html += `<h3>${p.out ? "Scartati ed eliminati" : `<span class="dot" style="background:${zona[p.z].colore};margin-right:6px"></span>${esc(zona[p.z].nome)}`}</h3>`;
        last = key; html += placeRow(p, { noZone: lf.z !== "all" || true });
      }
      $("#lcount").textContent = `${list.length} ${list.length === 1 ? "posto" : "posti"}`;
      putProgressive($("#llist"), html || empty());
      wire();
    };
    $$("[data-lv]").forEach(b => b.onclick = () => { lf.view = b.dataset.lv; LS.set("lview", lf.view); buzz(); draw(); });
    draw();
    $("#lq").oninput = e => { lf.q = e.target.value; draw(); };
    $$("[data-z]").forEach(c => c.onclick = () => { lf.z = c.dataset.z; $$("[data-z]").forEach(x => x.classList.toggle("on", x === c)); draw(); });
    $("#fpren").onclick = e => { lf.pren = !lf.pren; e.currentTarget.classList.toggle("on", lf.pren); draw(); };
    $("#fout").onclick = e => { lf.out = !lf.out; e.currentTarget.classList.toggle("on", lf.out); draw(); };
    $("#fmine")?.addEventListener("click", e => { lf.mine = !lf.mine; e.currentTarget.classList.toggle("on", lf.mine); draw(); });
    $("#addl").onclick = () => editLuogo({});
    $("#fnear").onclick = e => {
      const b = e.currentTarget;
      if (lf.near) { lf.near = null; b.classList.remove("on"); return draw(); }
      if (!navigator.geolocation) return toast("Posizione non disponibile");
      toast("Cerco la tua posizione…");
      if (nearWait) return;   // già chiesta: un secondo tocco non ne fa partire un'altra
      nearWait = true;
      navigator.geolocation.getCurrentPosition(pos => {
        nearWait = false;
        lf.near = { lat: pos.coords.latitude, lng: pos.coords.longitude }; dataVer++;
        if (b.isConnected) { b.classList.add("on"); draw(); }
        // lasciata la pagina e tornati prima che arrivasse: quella nuova si ridisegna con il filtro acceso
        else if ((location.hash || "#oggi") === "#luoghi" && !sheetOpen()) keepScroll(renderLuoghi);
      }, err => { nearWait = false; geoFail(err); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
    };
  }

  // ——— MAPPA ———
  // Due motori con la stessa interfaccia: Google (online) e MapLibre (offline, zone scaricate).
  // In automatico si usa Google; senza rete, o se Google non si carica, si passa alla mappa offline.
  let mapFilter = { z: "all", d: "" }, mapFocus = null;
  let mapMode = LS.get("mapMode", "auto");          // "auto" | "offline"
  let mapsPromise, eng = null;                      // motore attivo
  const engines = {}, engineInit = {};              // google / offline, creati una volta sola
  // gmOk: Google caricato · gmAuth: chiave rifiutata (fino alla prossima apertura dell'app non funzionerà)
  // gmScript: lo script, anche se ancora in arrivo (riprovando non se ne aggiunge un secondo: Google si romperebbe)
  let gmOk = false, gmAuth = false, gmScript = null, gmFail = null;
  function addGmScript() {
    if (gmScript) return;
    // Google rifiuta la chiave dopo aver già disegnato la mappa (con la sua pagina d'errore): si passa all'offline
    window.gm_authFailure = () => { gmAuth = true; gmFail?.(new Error("auth")); googleRefused(); };
    const s = gmScript = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${T.mapsKey}&loading=async&callback=__gmReady&language=it&region=JP&v=weekly`;
    s.async = true; s.onerror = () => { s.remove(); gmScript = null; gmFail?.(new Error("net")); };
    document.head.appendChild(s);
  }
  // poco dopo l'avvio si scarica già lo script di Google, così la Mappa si apre prima (il conteggio di Google parte solo
  // quando si crea la mappa). Niente attesa di 8 secondi qui: quella la fa loadMaps quando la mappa serve davvero
  function preloadMaps() {
    if (gmOk || gmScript || mapMode === "offline" || !navigator.onLine || navigator.connection?.saveData) return;
    window.__gmReady = () => { gmOk = true; };
    addGmScript();
  }
  function loadMaps() {
    if (gmAuth) return Promise.reject(new Error("auth"));
    if (gmOk) return Promise.resolve();
    if (mapsPromise) return mapsPromise;
    mapsPromise = new Promise((res, rej) => {
      gmFail = err => { mapsPromise = null; rej(err); };
      window.__gmReady = () => { gmOk = true; res(); };
      addGmScript();
      // rete lenta: dopo 8 secondi si passa alla mappa offline, e la prossima volta si riprova Google
      setTimeout(() => { if (!gmOk) gmFail?.(new Error("timeout")); }, 8000);
    });
    return mapsPromise;
  }
  function googleRefused() {
    const g = engines.google; if (!g) return;
    try { g.destroy(); } catch {}
    g.el.remove(); delete engines.google;
    if (eng === g) { eng = null; if ($("#mapslot")) pickEngine(); }
  }
  // a piedi e in treno: via numeri di strade e autostrade, uscite, sensi unici e blocchi "1丁目";
  // restano stazioni (con i nomi), linee dei treni, fermate dei bus, parchi, quartieri e aeroporti
  const MAP_CLEAN = [
    { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
    { featureType: "road.highway", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "administrative.land_parcel", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "transit.station", elementType: "labels", stylers: [{ visibility: "on" }] },
  ];
  const MAP_LIGHT = [
    { elementType: "geometry", stylers: [{ color: "#f7f5f0" }] },
    { featureType: "landscape.man_made", elementType: "geometry", stylers: [{ color: "#f1eee7" }] },
    { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#e3efd6" }] },
    { elementType: "labels.text.fill", stylers: [{ color: "#3f3a34" }] },
    { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: "#8fcbe6" }] },
    { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#2f6f91" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#dcd6ca" }] },
    { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#7a7268" }] },
    { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#fbd58a" }] },
    { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#e9b75c" }] },
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#b9e0a5" }] },
    { featureType: "poi.park", elementType: "labels.text", stylers: [{ visibility: "on" }] },
    { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#3f7a3a" }] },
    { featureType: "transit.line", elementType: "geometry", stylers: [{ color: "#8d8478" }] },
    { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#2b4d8c" }] },
    { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#c9bda8" }] },
    ...MAP_CLEAN,
  ];
  const MAP_DARK = [
    { elementType: "geometry", stylers: [{ color: "#24262b" }] },
    { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#22302a" }] },
    { elementType: "labels.text.fill", stylers: [{ color: "#d3cdc2" }] },
    { elementType: "labels.text.stroke", stylers: [{ color: "#15161a" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: "#123a52" }] },
    { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#7db8d6" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: "#3b3e46" }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#2a2c32" }] },
    { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#a39d93" }] },
    { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#77602f" }] },
    { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#4d4024" }] },
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#27492f" }] },
    { featureType: "poi.park", elementType: "labels.text", stylers: [{ visibility: "on" }] },
    { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#8cc78b" }] },
    { featureType: "transit.line", elementType: "geometry", stylers: [{ color: "#8a8174" }] },
    { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#9dbdf0" }] },
    { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#565049" }] },
    ...MAP_CLEAN,
  ];
  const mapBg = () => isDark() ? "#24262b" : "#f1eee7";

  // segnaposto (stesso disegno per i due motori)
  const pinCache = {};
  function pinSvg(col, inner) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44"><path d="M17 42.5s14-14.2 14-24.5A14 14 0 0 0 3 18c0 10.3 14 24.5 14 24.5z" fill="${col}" stroke="#fff" stroke-width="2"/>${inner}</svg>`;
  }
  function pinUrl(kind, p, n) {
    const key = kind + (p ? p.z + p.c : "") + (n || "");
    if (!pinCache[key]) {
      const col = kind === "hotel" ? "#2e6fb0" : zona[p.z].colore;
      const glyph = kind === "hotel" ? "BedDouble" : cat(p)[0];
      const inner = n
        ? `<circle cx="17" cy="16" r="9.5" fill="#fff"/><text x="17" y="20.3" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="${col}">${n}</text>`
        : `<g transform="translate(8.6 7.6) scale(.7)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${nodesSvg(iconNodes(glyph))}</g>`;
      pinCache[key] = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(pinSvg(col, inner));
    }
    return pinCache[key];
  }
  const pinSize = n => (n ? [38, 49] : [30, 39]);
  function iwHtml(id) {
    const p = byId[id];
    return `<div class="gm-iw">${photo(id, 330)}<div class="iwtxt"><b>${esc(p.n)}</b><div class="jp">${esc(p.jp)}</div><button data-iw="${id}">Dettagli e indicazioni</button></div></div>`;
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-iw]"); if (b) openPlace(b.dataset.iw); });
  // puntina dell'hotel: nome, notti e il pulsante per aprire la prenotazione
  function hotelIwHtml(h) {
    const d = x => x ? fmtDay(x, { day: "numeric", month: "short" }) : "?";
    return `<div class="gm-iw"><div class="iwtxt"><b>${esc(h.titolo || "Hotel")}</b><div class="jp">${esc(h.jp || h.indirizzo || "")}</div><div class="jp">${d(h.dal)} → ${d(h.al)}</div><button data-iwh="${esc(h.id)}">Apri prenotazione</button></div></div>`;
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-iwh]"); if (!b) return; const h = lists.prenotazioni.find(x => x.id === b.dataset.iwh); if (h) editPren(h); else toast("Prenotazione non più presente"); });
  const hotelsWithPos = () => lists.prenotazioni.filter(p => p.tipo === "hotel" && p.lat && p.lng);

  // ——— puntine vicine raggruppate in un pallino con il numero (si apre toccandolo) ———
  const CLUSTER_PX = 46;
  function worldXY(p, scale) { const s = Math.sin(p.lat * Math.PI / 180); return [(p.lng + 180) / 360 * scale, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale]; }
  function clusterize(ids, zoom, tile) {
    const scale = tile * 2 ** zoom, groups = [];
    for (const id of ids) {
      const [x, y] = worldXY(byId[id], scale);
      const g = groups.find(c => (c.x - x) ** 2 + (c.y - y) ** 2 < CLUSTER_PX ** 2);
      if (g) g.ids.push(id); else groups.push({ x, y, ids: [id] });
    }
    return groups.map(g => {
      const ps = g.ids.map(id => byId[id]), c = {};
      ps.forEach(p => (c[p.z] = (c[p.z] || 0) + 1));
      return { ids: g.ids, lat: ps.reduce((a, p) => a + p.lat, 0) / ps.length, lng: ps.reduce((a, p) => a + p.lng, 0) / ps.length, col: zona[Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]].colore };
    });
  }
  const clusterCache = {};
  function clusterIcon(n, col) {
    const key = n + col;
    if (!clusterCache[key]) {
      const r = n < 10 ? 16 : n < 50 ? 19 : 22, sz = r * 2 + 10, c = sz / 2;
      clusterCache[key] = { size: sz, url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}"><circle cx="${c}" cy="${c}" r="${r + 4}" fill="${col}" opacity=".28"/><circle cx="${c}" cy="${c}" r="${r}" fill="${col}" stroke="#fff" stroke-width="2.5"/><text x="${c}" y="${c + 4.6}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="${n < 100 ? 13.5 : 12}" fill="#fff">${n}</text></svg>`) };
    }
    return clusterCache[key];
  }
  // quali puntine mostrare e quali pallini: niente raggruppamento con le tappe di un giorno o da molto vicino
  function clusterPlan(vis, nums, zoom, tile, maxZ) {
    const ids = [...vis].filter(id => byId[id]);
    if (Object.keys(nums).length || zoom >= maxZ) return { groups: [], hidden: new Set() };
    const groups = clusterize(ids, zoom, tile).filter(g => g.ids.length > 1), hidden = new Set();
    groups.forEach(g => g.ids.forEach(id => hidden.add(id)));
    return { groups, hidden };
  }

  // la scheda di un luogo deve stare tutta tra i filtri in alto e la barra (o le schede) in basso
  function keepInView(el, panBy) {
    if (!el) return;
    const r = el.getBoundingClientRect(), top = ($(".map-ui")?.getBoundingClientRect().bottom || 0) + 12;
    const car = $("#mcar"), bottom = (car && !car.hidden ? car.getBoundingClientRect().top : ($("#tabs")?.getBoundingClientRect().top || innerHeight)) - 12;
    const dy = r.top < top ? r.top - top : r.bottom > bottom ? r.bottom - bottom : 0;
    const dx = r.left < 8 ? r.left - 8 : r.right > innerWidth - 8 ? r.right - innerWidth + 8 : 0;   // puntina vicino al bordo
    if (dx || dy) panBy(Math.round(dx), Math.round(dy));
  }

  // ——— motore Google ———
  function googleEngine(el) {
    let map, iw, you, route, curVis = new Set(), curNums = {}, lastZ = null, cl = []; const mk = {}, hk = {};
    const recluster = () => {
      if (!map) return;
      const z = map.getZoom(); lastZ = z;
      cl.forEach(m => m.setMap(null)); cl = [];
      const { groups, hidden } = clusterPlan(curVis, curNums, z, 256, 16);
      for (const [id, m] of Object.entries(mk)) m.setVisible(curVis.has(id) && !hidden.has(id));
      for (const g of groups) {
        const ic = clusterIcon(g.ids.length, g.col);
        const m = new google.maps.Marker({ map, position: { lat: g.lat, lng: g.lng }, zIndex: 200 + g.ids.length, title: `${g.ids.length} luoghi`,
          icon: { url: ic.url, scaledSize: new google.maps.Size(ic.size, ic.size), anchor: new google.maps.Point(ic.size / 2, ic.size / 2) } });
        m.addListener("click", () => { iw.close(); zoomInto(g); });
        cl.push(m);
      }
    };
    const openIw = (id, anchor) => {
      const html = iwHtml(id); iw.setContent(html); iw.open({ map, anchor });
      // a tempo e non con "domready": con la finestrella già aperta su un altro luogo Google non lo manda.
      // La seconda volta: la foto arrivata dopo la allunga verso l'alto
      const fit = () => { if (iw.getContent() === html && iw.isOpen) keepInView(el.querySelector(".gm-style-iw-c"), (dx, dy) => map.panBy(dx, dy)); };
      setTimeout(fit, 150); setTimeout(fit, 900);
    };
    const zoomInto = g => {
      const b = new google.maps.LatLngBounds(); g.ids.forEach(id => b.extend({ lat: byId[id].lat, lng: byId[id].lng }));
      const span = Math.max(b.toSpan().lat(), b.toSpan().lng());
      if (span < .002) { map.panTo({ lat: g.lat, lng: g.lng }); map.setZoom(Math.min(18, map.getZoom() + 3)); }
      else map.fitBounds(b, { top: mapPadTop(), bottom: mapPadBottom(), left: 50, right: 50 });
    };
    const icon = (url, n) => { const [w, h] = pinSize(n); return { url, scaledSize: new google.maps.Size(w, h), anchor: new google.maps.Point(w / 2, h - 1) }; };
    return {
      kind: "google",
      async init() {
        await loadMaps();
        const { Map, InfoWindow } = await google.maps.importLibrary("maps");
        const { Marker } = await google.maps.importLibrary("marker");
        map = new Map(el, {
          center: { lat: 35.3, lng: 137.5 }, zoom: 6, disableDefaultUI: true, gestureHandling: "greedy",   // zoom con due dita
          clickableIcons: false, styles: isDark() ? MAP_DARK : MAP_LIGHT, keyboardShortcuts: false,
          backgroundColor: mapBg(),   // i pezzi di mappa non ancora arrivati hanno il colore del terreno, non il grigio di Google
        });
        // lo spostamento lo fa keepInView (Google sposterebbe solo dentro la mappa, sotto filtri e barra, e i due si sommerebbero)
        iw = new InfoWindow({ headerDisabled: true, disableAutoPan: true });
        map.addListener("click", () => iw.close());
        map.addListener("idle", () => { if (map.getZoom() !== lastZ) recluster(); });
        if (gmAuth) throw new Error("auth");
        route = new google.maps.Polyline({ map, strokeOpacity: 0, icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, strokeColor: "#d4442f", scale: 3 }, offset: "0", repeat: "12px" }] });
      },
      show(vis, nums) {
        // puntine allineate ai luoghi (anche quelli aggiunti, modificati o tolti da voi)
        for (const p of LUOGHI) {
          if ((p.out && !vis.has(p.id)) || mk[p.id]) continue;
          const m = new google.maps.Marker({ map, title: p.n });
          m.addListener("click", () => openIw(p.id, m));
          mk[p.id] = m;
        }
        for (const id of Object.keys(mk)) if (!byId[id]) { mk[id].setMap(null); delete mk[id]; }
        for (const [id, m] of Object.entries(mk)) { const p = byId[id]; m.setPosition({ lat: p.lat, lng: p.lng }); m.setTitle(p.n); }
        for (const [id, m] of Object.entries(mk)) { const n = nums[id] || 0; m.setIcon(icon(pinUrl("p", byId[id], n), n)); m.setZIndex(n ? 100 - n : 1); }
        curVis = vis; curNums = nums; recluster();
        { const live = new Set(hotelsWithPos().map(h => h.id)); for (const id of Object.keys(hk)) if (!live.has(id)) { hk[id].setMap(null); delete hk[id]; } }   // hotel eliminato o senza più posizione
        for (const h of hotelsWithPos()) {
          if (!hk[h.id]) {
            const m = hk[h.id] = new google.maps.Marker({ map, title: h.titolo, icon: icon(pinUrl("hotel")), zIndex: 50 });   // sopra le puntine, sotto i numeri del giorno
            const id = h.id; m.addListener("click", () => { const x = lists.prenotazioni.find(y => y.id === id); if (x) { iw.setContent(hotelIwHtml(x)); iw.open({ map, anchor: m }); } });
          }
          hk[h.id].setPosition({ lat: h.lat, lng: h.lng });
        }
        iw?.close();
      },
      route(pts) { route.setPath(pts.map(([lng, lat]) => ({ lat, lng }))); },
      fit(pts) {
        if (!pts.length) return;
        if (pts.length === 1) { map.setCenter({ lat: pts[0][1], lng: pts[0][0] }); map.setZoom(14); return; }
        const b = new google.maps.LatLngBounds(); pts.forEach(([lng, lat]) => b.extend({ lat, lng }));
        map.fitBounds(b, { top: mapPadTop(), bottom: mapPadBottom(), left: 40, right: 60 });
      },
      focus(id, popup) { const p = byId[id]; if (!p) return; map.panTo({ lat: p.lat, lng: p.lng }); if (map.getZoom() < 16) map.setZoom(16); recluster(); if (popup) openIw(id, mk[id]); },
      you(ll) { you ||= new google.maps.Marker({ map, zIndex: 999, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#2e7bf6", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } }); you.setPosition({ lat: ll[1], lng: ll[0] }); map.panTo({ lat: ll[1], lng: ll[0] }); map.setZoom(15); },
      theme() { map?.setOptions({ styles: isDark() ? MAP_DARK : MAP_LIGHT }); el.style.backgroundColor = mapBg(); },
      destroy() { Object.values(mk).concat(Object.values(hk), cl, you ? [you] : []).forEach(m => m.setMap(null)); route?.setMap(null); google.maps.event.clearInstanceListeners(map); map = null; },
    };
  }

  // ——— motore offline (MapLibre) ———
  function offlineEngine(el) {
    let map, popup, you, curVis = new Set(), curNums = {}, cl = []; const mk = {}, hk = {}; let routePts = [];
    const recluster = () => {
      if (!map) return;
      cl.forEach(m => m.remove()); cl = [];
      const { groups, hidden } = clusterPlan(curVis, curNums, map.getZoom(), 512, 15);
      for (const [id, m] of Object.entries(mk)) m.getElement().style.display = curVis.has(id) && !hidden.has(id) ? "" : "none";
      for (const g of groups) {
        const ic = clusterIcon(g.ids.length, g.col), e = document.createElement("img");
        e.src = ic.url; e.width = e.height = ic.size; e.className = "ml-pin ml-cluster"; e.alt = `${g.ids.length} luoghi`; e.style.zIndex = 200 + g.ids.length;
        e.addEventListener("click", ev => { ev.stopPropagation(); popup.remove(); zoomInto(g); });
        cl.push(named(new maplibregl.Marker({ element: e, anchor: "center" }).setLngLat([g.lng, g.lat]).addTo(map), `${g.ids.length} luoghi: tocca per avvicinarti`));
      }
    };
    const openPop = id => {
      const q = byId[id]; if (!q) return; popup.setLngLat([q.lng, q.lat]).setHTML(iwHtml(id)).addTo(map);
      setTimeout(() => keepInView(popup.getElement(), (dx, dy) => {
        const target = map.unproject([el.clientWidth / 2 + dx, el.clientHeight / 2 + dy]);
        map.easeTo({ center: target, duration: 250 });
        setTimeout(() => { const n = map.getCenter(); if (Math.abs(n.lat - target.lat) + Math.abs(n.lng - target.lng) > 1e-6) map.jumpTo({ center: target }); }, 450);   // se l'animazione non è arrivata
      }), 40);
    };
    const zoomInto = g => {
      const pts = g.ids.map(id => [byId[id].lng, byId[id].lat]);
      const b = pts.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      const span = Math.max(b.getNorth() - b.getSouth(), b.getEast() - b.getWest());
      if (span < .002) map.easeTo({ center: [g.lng, g.lat], zoom: Math.min(18, map.getZoom() + 3) });
      else { const h = el.clientHeight; map.fitBounds(b, { padding: h > 420 ? { top: mapPadTop(), bottom: mapPadBottom(), left: 50, right: 50 } : 30, maxZoom: 17 }); }
    };
    let fitAt = 0, fitPts = [];
    const doFit = pts => {
      if (!pts.length) return;
      map.resize();
      if (pts.length === 1) { map.jumpTo({ center: pts[0], zoom: 14 }); return; }
      const b = pts.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      const h = el.clientHeight, w = el.clientWidth;
      const pad = h > 420 && w > 200 ? { top: mapPadTop(), bottom: mapPadBottom(), left: 40, right: 60 } : 20;
      try { map.fitBounds(b, { padding: pad, duration: 0, maxZoom: 15 }); } catch { map.jumpTo({ center: b.getCenter(), zoom: 9 }); }
    };
    // senza rete, oltre lo zoom della panoramica e fuori dalle zone scaricate c'è solo lo sfondo vuoto: lo si dice
    const hint = () => {
      const h = $("#mhint"); if (!h) return;
      if (!map || eng?.kind !== "offline" || navigator.onLine || map.getZoom() < 9) { h.hidden = true; return; }
      const c = map.getCenter();
      OfflineMap.covers([c.lng, c.lat]).then(({ ok, baseMax }) => {
        const h2 = $("#mhint"); if (!map || !h2) return;
        const was = h2.hidden; h2.hidden = ok || map.getZoom() < baseMax + 1;
        // l'avviso è comparso subito dopo un'inquadratura: la si rifà, così non copre le prime puntine
        if (was && !h2.hidden && Date.now() - fitAt < 1500 && fitPts.length) { fitAt = 0; doFit(fitPts); }
      }, () => {});
    };
    // VoiceOver: la libreria chiama ogni puntina "Map marker"; si legge il nome del luogo
    const named = (m, t) => { m.getElement().setAttribute("aria-label", t); return m; };
    const markerEl = (url, n) => { const [w, h] = pinSize(n); const i = document.createElement("img"); i.src = url; i.width = w; i.height = h; i.className = "ml-pin"; return i; };
    const addRoute = () => {
      if (!map.getSource("route")) {
        map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#d4442f", "line-width": 3, "line-dasharray": [1.5, 1.5] }, layout: { "line-cap": "round" } });
      }
      map.getSource("route").setData({ type: "Feature", geometry: { type: "LineString", coordinates: routePts }, properties: {} });
    };
    return {
      kind: "offline",
      async init() {
        map = await OfflineMap.create(el, { dark: isDark(), center: [137.5, 35.3], zoom: 5 });
        await new Promise(r => { map.once("load", r); setTimeout(r, 6000); });   // senza rete può non arrivare mai: si va avanti comunque
        popup = new maplibregl.Popup({ offset: 34, closeButton: false, maxWidth: "240px", className: "ml-pop" });
        map.on("style.load", addRoute);
        map.on("zoomend", recluster);
        map.on("moveend", hint);
        addRoute();
      },
      hint,
      show(vis, nums) {
        for (const p of LUOGHI) {
          if ((p.out && !vis.has(p.id)) || mk[p.id]) continue;
          const id = p.id, m = new maplibregl.Marker({ element: markerEl(pinUrl("p", p)), anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(map);
          m.getElement().addEventListener("click", ev => { ev.stopPropagation(); openPop(id); });
          mk[id] = m;
        }
        for (const id of Object.keys(mk)) if (!byId[id]) { mk[id].remove(); delete mk[id]; }
        for (const [id, m] of Object.entries(mk)) m.setLngLat([byId[id].lng, byId[id].lat]);
        for (const [id, m] of Object.entries(mk)) {
          const n = nums[id] || 0, e = m.getElement(), [w, h] = pinSize(n);
          e.src = pinUrl("p", byId[id], n); e.width = w; e.height = h; e.style.zIndex = n ? 100 - n : 1;
          e.setAttribute("aria-label", (n ? `Tappa ${n}: ` : "") + byId[id].n);
        }
        curVis = vis; curNums = nums; recluster();
        { const live = new Set(hotelsWithPos().map(h => h.id)); for (const id of Object.keys(hk)) if (!live.has(id)) { hk[id].remove(); delete hk[id]; } }   // hotel eliminato o senza più posizione
        for (const h of hotelsWithPos()) { if (hk[h.id]) hk[h.id].setLngLat([h.lng, h.lat]); else { const e = markerEl(pinUrl("hotel")), id = h.id; e.style.zIndex = 50; e.addEventListener("click", ev => { ev.stopPropagation(); const x = lists.prenotazioni.find(y => y.id === id); if (x?.lat) popup.setLngLat([x.lng, x.lat]).setHTML(hotelIwHtml(x)).addTo(map); }); hk[h.id] = named(new maplibregl.Marker({ element: e, anchor: "bottom" }).setLngLat([h.lng, h.lat]).addTo(map), `Hotel: ${h.titolo || "hotel"}`); } }   // prima la posizione, poi sulla mappa
        popup?.remove();
      },
      route(pts) { routePts = pts; if (map.isStyleLoaded()) addRoute(); },
      fit(pts) { fitPts = pts; fitAt = Date.now(); doFit(pts); },
      focus(id, pop) { const p = byId[id]; if (!p) return; map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15.5) }); if (pop) setTimeout(() => openPop(id), 350); },
      you(ll) {
        // il segnaposto va creato già con la posizione: senza, la libreria va in errore a ogni movimento e la mappa si blocca
        if (!you) { const d = document.createElement("div"); d.className = "ml-you"; you = named(new maplibregl.Marker({ element: d }).setLngLat(ll).addTo(map), "La tua posizione"); }
        else you.setLngLat(ll);
        // la mappa offline copre solo il Giappone: fuori (es. ancora in Italia) si avvisa invece di portare la mappa sul vuoto
        const [lng, lat] = ll;
        if (lng < 122 || lng > 154 || lat < 24 || lat > 46) return toast("Sei fuori dal Giappone: la mappa offline copre solo il Giappone");
        // zona non scaricata: senza rete ci sarebbe solo lo sfondo vuoto, quindi niente zoom stretto e un avviso
        OfflineMap.covers(ll).then(({ ok, baseMax }) => {
          if (!map) return;
          const off = !ok && !navigator.onLine;   // con la rete le zone non scaricate arrivano lo stesso
          map.easeTo({ center: ll, zoom: off ? Math.min(map.getZoom() + 1, baseMax) : 15 });
          if (off) toast("Questa zona non è scaricata: scaricala da Mappe offline per vedere le strade");
        }, () => map?.easeTo({ center: ll, zoom: 15 }));
      },
      theme() { if (map) OfflineMap.setTheme(map, isDark()); },
      resize() { map?.resize(); },
      destroy() { popup?.remove(); map?.remove(); map = null; },
    };
  }

  // la mappa è a tutto schermo: i margini dello zoom tengono conto di intestazione, filtri, barra e schede
  // in alto: sotto i filtri (misurati: cambiano con il telefono e il testo grande) più l'altezza di una puntina
  const mapPadTop = () => { const u = $(".map-ui"), s = $("#mapslot"); return u && s ? Math.round(u.getBoundingClientRect().bottom - s.getBoundingClientRect().top) + 58 : ($(".top")?.offsetHeight || 60) + 120; };
  const mapPadBottom = () => { const n = $("#tabs"); const navSpace = n ? innerHeight - n.getBoundingClientRect().top : 110; return navSpace + ($("#mcar") && !$("#mcar").hidden ? Math.max(190, $("#mcar").offsetHeight + 30) : 24); };
  let wantEngine = null;   // l'ultima mappa chiesta (tasto Google/Offline, rete che cade)
  async function useEngine(kind) {
    const slot = $("#mapslot"); if (!slot) return;
    wantEngine = kind;
    if (!engines[kind]) {
      engineInit[kind] ||= (async () => {
        const el = document.createElement("div"); el.className = "mapel";
        const e = kind === "google" ? googleEngine(el) : offlineEngine(el);
        e.el = el; ($("#mapslot") || slot).appendChild(el);
        try { await e.init(); engines[kind] = e; } catch (err) { el.remove(); throw err; } finally { engineInit[kind] = null; }
      })();
      await engineInit[kind];
      // nel frattempo è stata scelta l'altra mappa (es. «Offline» toccato mentre Google caricava): questa si chiude
      if (wantEngine !== kind) { const e = engines[kind]; if (e && e !== eng) { try { e.destroy?.(); } catch {} e.el.remove(); delete engines[kind]; } return; }
      if (!$("#mapslot")) return;   // nel frattempo si è cambiata pagina
    }
    eng = engines[kind];
    const cur = $("#mapslot");
    $(".map-loading", cur)?.remove();
    // l'altra mappa (se c'era) viene chiusa: libera memoria e batteria
    for (const [k, e] of Object.entries(engines)) if (e !== eng) { try { e.destroy?.(); } catch {} e.el.remove(); delete engines[k]; }
    if (eng.el.parentNode !== cur) cur.appendChild(eng.el);
    eng.el.hidden = false;
    eng.resize?.();
    $("#mmode") && ($("#mmode").innerHTML = eng.kind === "offline" ? `${icon("CloudOff")} Offline` : `${icon("Map")} Google`);
    $("#mmode")?.classList.toggle("on", eng.kind === "offline");
    if ($("#mhint")) $("#mhint").hidden = true;
    // aperta da "Sulla mappa": niente inquadratura di tutto il Giappone (con Google arrivava dopo e copriva lo zoom sul luogo)
    if (mapFocus && !byId[mapFocus]) mapFocus = null;   // luogo eliminato intanto (da un altro telefono)
    applyMapFilter(!mapFocus);
    if (mapFocus) { const id = mapFocus; mapFocus = null; eng.focus(id, true); }
    eng.hint?.();
  }

  function renderMappa() {
    view.classList.add("full");
    const dayOpts = DAYS.map((d, i) => `<option value="${d}" ${mapFilter.d === d ? "selected" : ""}>Giorno ${i + 1} · ${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}${plan[d]?.l ? " — " + esc(plan[d].l) : ""}</option>`).join("");
    view.innerHTML = `<div class="mapwrap">
      <div class="map-ui">
        <div class="chips">${[["all", "Tutte"], ...ZONE.map(z => [z.id, z.nome])].map(([id, n]) => `<button class="chip${!mapFilter.d && mapFilter.z === id ? " on" : ""}" data-mz="${id}">${id !== "all" ? `<span class="dot" style="background:${zona[id].colore}"></span>` : ""}${esc(n)}</button>`).join("")}</div>
        <div class="row" style="gap:8px"><select id="mday" aria-label="Filtra per giorno"><option value="">Tutti i giorni</option>${dayOpts}</select>
          <button class="chip" id="mmode" title="Mappa Google o offline">${icon("Map")} Google</button><button class="chip" id="mdl" aria-label="Mappe offline">${icon("Download")}</button></div>
        <button class="mhint" id="mhint" hidden>${icon("CloudOff")}<span>Qui senza rete c'è solo la panoramica: per vedere le strade scarica la zona da <u>Mappe offline</u></span></button>
      </div>
      <div id="mapslot" style="position:absolute;inset:0"><div class="map-loading">${icon("Map")}<span>Carico la mappa…</span></div></div>
      <div class="mcar" id="mcar" hidden></div>
      <button class="locbtn" id="loc" aria-label="La mia posizione">${icon("LocateFixed")}</button>
    </div>`;
    $$("[data-mz]").forEach(c => c.onclick = () => { mapFilter = { z: c.dataset.mz, d: "" }; $("#mday").value = ""; $$("[data-mz]").forEach(x => x.classList.toggle("on", x === c)); applyMapFilter(true); });
    $("#mday").onchange = e => { mapFilter = { z: "all", d: e.target.value }; $$("[data-mz]").forEach(x => x.classList.toggle("on", !e.target.value && x.dataset.mz === "all")); applyMapFilter(true); };
    $("#loc").onclick = locateMe;
    $("#mdl").onclick = $("#mhint").onclick = openOfflineMaps;
    $("#mmode").onclick = () => {
      if (eng?.kind === "offline") { if (!navigator.onLine) return toast("Sei offline: serve la rete per Google"); mapMode = "auto"; LS.set("mapMode", mapMode); pickEngine(); }
      else { mapMode = "offline"; LS.set("mapMode", mapMode); pickEngine(); }
    };
    pickEngine();
  }
  async function pickEngine() {
    const wantOffline = mapMode === "offline" || !navigator.onLine;
    try {
      if (!wantOffline) {
        try { return await useEngine("google"); }
        catch (err) {
          if (wantEngine !== "google") return;   // intanto si è scelta la mappa offline
          toast(err.message === "auth" ? "Chiave Google rifiutata: uso la mappa offline" : navigator.onLine ? "Google Maps non risponde: uso la mappa offline" : "Sei offline: uso la mappa offline");
        }
      }
      // senza rete e senza niente scaricato ci sarebbero solo le puntine sul vuoto
      if (!navigator.onLine && !(await OfflineMap.status()).giappone) {
        if (!$("#mapslot")) return;
        wantEngine = null;
        return mapFallback("Senza rete serve una mappa scaricata, e su questo telefono non ce n'è ancora nessuna. Con il Wi-Fi scaricala da Mappe offline (il tasto ⬇ sulla mappa, o Utility → Mappe offline): da lì in poi funzionerà anche senza rete.");
      }
      await useEngine("offline");
    } catch (err) {
      console.warn("Mappa:", err);
      mapFallback(navigator.onLine ? "Non riesco a caricare la mappa. Riprova tra poco." : "Senza rete la mappa offline non è ancora pronta su questo telefono. Appena hai il Wi-Fi apri la Mappa una volta (o scarica le zone con ⬇): da lì in poi funzionerà sempre.");
    }
  }
  // senza niente scaricato resta Google, con i pezzi di mappa che ha già caricato (meglio del vuoto)
  addEventListener("offline", async () => { if (location.hash.startsWith("#mappa") && eng?.kind === "google" && (await OfflineMap.status()).giappone) pickEngine(); });
  addEventListener("online", () => engines.offline?.hint?.());
  addEventListener("offline", () => engines.offline?.hint?.());

  function mapFallback(msg) {
    view.classList.remove("full"); document.body.classList.remove("on-map");
    view.innerHTML = `<div class="card"><b>${icon("CloudOff")} Mappa non disponibile</b><p class="small">${msg}</p><button class="btn small primary" id="mretry">${icon("RotateCcw")} Riprova</button><p class="small muted" style="margin-bottom:0">Intanto ecco i luoghi: "Portami qui" apre l'app Google Maps.</p></div>
      ${LUOGHI.filter(p => !p.out && (mapFilter.d ? plan[mapFilter.d]?.i?.includes(p.id) : (mapFilter.z === "all" || p.z === mapFilter.z))).map(p => placeRow(p)).join("")}`;
    $("#mretry").onclick = () => renderMappa();
  }

  // luogo eliminato, spostato o aggiunto (qui o da un altro telefono) con la mappa aperta: puntine, percorso e schede
  // si rifanno solo se è cambiato qualcosa che si vede (così una finestrella aperta non si chiude per niente)
  let mapSig = "";
  const mapState = () => JSON.stringify([mapFilter, mapFilter.d ? plan[mapFilter.d]?.i : 0, LUOGHI.map(p => [p.id, p.lat, p.lng, p.n, p.c, p.z, !!p.out, FOTO[p.id]?.u || ""]), hotelsWithPos().map(h => [h.id, h.lat, h.lng])]);
  function refreshMap() {
    if (!eng || !$("#mapslot") || mapState() === mapSig) return;
    const y = $("#mcar")?.scrollLeft;
    applyMapFilter(false);
    if (y && $("#mcar")) $("#mcar").scrollLeft = y;
  }
  function applyMapFilter(fit) {
    if (!eng) return;
    mapSig = mapState();
    const dayIds = mapFilter.d ? (plan[mapFilter.d]?.i || []).filter(id => byId[id]) : null;
    const vis = new Set(), nums = {};
    if (dayIds) dayIds.forEach((id, k) => { vis.add(id); nums[id] = k + 1; });
    else LUOGHI.forEach(p => { if ((!p.out && (mapFilter.z === "all" || p.z === mapFilter.z)) || p.id === mapFilter.keep) vis.add(p.id); });
    eng.show(vis, nums);
    fixHotels();   // puntine hotel mancanti o lontane dalle loro tappe
    const pts = dayIds ? dayIds.map(id => [byId[id].lng, byId[id].lat]) : [];
    eng.route(pts);
    renderCarousel(dayIds);
    if (!fit) return;
    if (dayIds && !dayIds.length) return toast("Nessuna tappa in questo giorno");
    try { eng.fit([...vis].map(id => [byId[id].lng, byId[id].lat])); } catch (err) { console.warn("Mappa (zoom):", err); }
  }

  // schede scorrevoli con le tappe del giorno: la mappa segue la scheda al centro
  function renderCarousel(dayIds) {
    const c = $("#mcar"); if (!c) return;
    if (!dayIds?.length) { c.hidden = true; $("#loc")?.classList.remove("up"); return; }
    c.hidden = false; $("#loc")?.classList.add("up");
    // "dove sono" sta sopra le schede: la loro altezza cambia con nomi lunghi e testo grande dell'iPhone
    const fitLoc = () => $("#loc")?.style.setProperty("--car-h", c.offsetHeight + "px");
    if (!c._ro && window.ResizeObserver) { c._ro = new ResizeObserver(fitLoc); c._ro.observe(c); }
    c.innerHTML = dayIds.map((id, k) => { const p = byId[id]; return `<div class="mcard" data-mc="${id}"><div style="position:relative">${photo(id, 330)}<span class="mnum" style="background:${zona[p.z].colore}">${k + 1}</span></div><div class="grow"><b>${esc(p.n)}</b><div class="small muted">${p.dur ? esc(p.dur) : esc(zona[p.z].nome)}</div><div class="row" style="gap:6px;margin-top:6px"><a class="btn small primary" href="${gmDir(p)}" target="_blank" rel="noopener">${icon("Navigation")}</a><button class="btn small" data-place="${id}">Dettagli</button></div></div></div>`; }).join("");
    c.scrollLeft = 0; fitLoc();
    let t; c.onscroll = () => { clearTimeout(t); t = setTimeout(() => {
      const mid = c.getBoundingClientRect().left + c.clientWidth / 2;
      const card = [...c.children].reduce((b, x) => { const r = x.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - mid) < Math.abs(b.r.left + b.r.width / 2 - mid) ? { x, r } : b; }, { x: c.children[0], r: c.children[0].getBoundingClientRect() }).x;
      if (card?.dataset.mc && card.dataset.mc !== c.dataset.cur) { c.dataset.cur = card.dataset.mc; eng?.focus(card.dataset.mc, false); }
    }, 140); };
  }

  function locateMe() {
    if (!navigator.geolocation) return toast("Posizione non disponibile");
    // GPS lento (al chiuso, appena accesi): senza un segnale il tocco sembrava non fare niente per secondi
    const slow = setTimeout(() => toast("Cerco la tua posizione…"), 900);
    navigator.geolocation.getCurrentPosition(pos => { clearTimeout(slow); eng?.you([pos.coords.longitude, pos.coords.latitude]); },
      err => { clearTimeout(slow); geoFail(err); }, { enableHighAccuracy: true, timeout: 10000 });
  }

  // ——— foto offline: le miniature di tutti i luoghi (le salva il service worker) ———
  const FOTO_MB = 6;   // miniature dei luoghi salvate per l'offline: misurate circa 6 MB (v191)
  const thumbUrls = () => Object.keys(FOTO).map(id => photoUrl(id, 330));
  async function photosSaved() {
    try { const c = await caches.open("jp27-cdn"); let n = 0; for (const u of thumbUrls()) if (await c.match(u)) n++; return n; } catch { return 0; }
  }
  async function savePhotos(onProgress) {
    const urls = thumbUrls(); let done = 0;
    const c = await caches.open("jp27-cdn");
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async u => { if (!(await c.match(u))) { try { await fetch(u, { mode: "no-cors" }); } catch {} } done++; }));
      onProgress?.(done / urls.length);
    }
    const ok = await photosSaved(); if (ok < urls.length * .9) throw new Error("foto");
  }

  // chiede a iOS di non cancellare i dati dell'app (mappe, foto, documenti) quando il telefono resta senza spazio.
  // Su iPhone viene concessa all'app aperta dalla schermata Home
  async function keepData() { try { return !!(await navigator.storage?.persisted?.()) || !!(await navigator.storage?.persist?.()); } catch { return false; } }

  // ——— gestione mappe offline ———
  // i download vanno avanti anche chiudendo la scheda: lo stato sta qui fuori, così riaprendola si vede
  // l'avanzamento (e non "Scarica", che farebbe partire un secondo download) e alla fine la scheda si
  // aggiorna solo se è aperta (prima si riapriva da sola, anche sopra un'altra scheda)
  const zjobs = {};            // zona → { f: 0…1, done: Promise }
  const zfail = new Set();     // zone il cui ultimo tentativo non è riuscito → "Riprova"
  let zall = null, fotoJob = null;   // "Scarica tutte" { label, text } e foto { f, done }
  const mapsOpen = () => sheetOpen() && !!$("#sheet-body #zfoto");
  const pct = f => Math.round(f * 100) + "%";
  function paintMaps() {
    if (!mapsOpen()) return;
    const busy = (b, bar, f) => { if (!b) return; b.disabled = true; b.textContent = pct(f); b.setAttribute("aria-label", `${b.closest(".zrow")?.querySelector("b")?.textContent || ""}: ${pct(f)}`); bar.hidden = false; $("i", bar).style.width = pct(f); };
    for (const [id, j] of Object.entries(zjobs)) { const card = $(`#sheet-body [data-zone="${id}"]`); if (card) busy($("[data-zdl]", card), $(".progress", card), j.f); }
    if (fotoJob) busy($("#sheet-body #fdl"), $("#sheet-body #zfoto .progress"), fotoJob.f);
    const all = $("#sheet-body #zall"); if (all && zall) { all.disabled = true; all.textContent = zall.text; }
  }
  const refreshMaps = () => { if (mapsOpen()) openOfflineMaps(); };
  // scarica una zona (se sta già scaricando, aspetta quel download invece di farne un altro)
  function zoneDownload(z) {
    if (zjobs[z.id]) return zjobs[z.id].done;
    const j = zjobs[z.id] = { f: 0 }; zfail.delete(z.id);
    j.done = OfflineMap.download(z, f => { j.f = f; if (zall?.cur === z) zall.text = zall.label(z, f); paintMaps(); })
      .then(async () => { OfflineMap.reset(); engines.offline?.hint?.(); await keepData(); })
      .catch(e => { zfail.add(z.id); throw e; })
      .finally(() => { delete zjobs[z.id]; });
    paintMaps();
    return j.done;
  }
  function photosDownload() {
    if (fotoJob) return fotoJob.done;
    const j = fotoJob = { f: 0 };
    j.done = savePhotos(f => { j.f = f; if (zall) zall.text = `Foto: ${pct(f)}`; paintMaps(); }).then(() => keepData()).finally(() => { fotoJob = null; });
    paintMaps();
    return j.done;
  }

  async function openOfflineMaps() {
    const st = await OfflineMap.status(), used = await OfflineMap.usedMB();
    const kept = await keepData();
    const nFoto = Object.keys(FOTO).length, fotoOk = (await photosSaved()) >= nFoto * .9;
    const row = z => `<div class="card zrow" data-zone="${z.id}"><div class="row"><span class="pic" style="--c:${z.base ? "#6b5a45" : "#1f9488"}">${icon(z.base ? "Map" : "Mountain")}</span>
      <div class="grow"><b>${esc(z.nome)}</b><div class="small muted">${z.mb.toLocaleString("it-IT")} MB${z.base ? " · si scarica con la prima zona" : ""}</div></div>
      ${st[z.id] ? `<span class="pill ok">${icon("Check")} offline</span><button class="iconbtn danger" data-zdel="${z.id}" aria-label="Elimina la mappa offline di ${esc(z.nome)}">${icon("Trash2")}</button>` : `<button class="btn small primary" data-zdl="${z.id}" aria-label="${zfail.has(z.id) ? "Riprova" : "Scarica"} ${esc(z.nome)}">${icon("Download")} ${zfail.has(z.id) ? "Riprova" : "Scarica"}</button>`}</div>
      <div class="progress" hidden style="margin-top:10px"><i style="width:0"></i></div></div>`;
    openSheet(`<div class="ttl"><span class="pic" style="--c:#1f9488">${icon("CloudOff")}</span><h2>Mappe offline</h2></div>
      <p class="lead">Scaricale ora col Wi-Fi: in Giappone la mappa funzionerà anche senza rete, con la vostra posizione GPS. Per navigare con i treni serve comunque la rete (Google Maps).</p>
      ${OfflineMap.ZONE.some(z => !st[z.id]) || !fotoOk ? `<button class="btn primary" id="zall" style="width:100%;margin-bottom:14px">${icon("Download")} Scarica tutte (${Math.round(OfflineMap.ZONE.filter(z => !st[z.id]).reduce((a, z) => a + z.mb, 0) + (fotoOk ? 0 : FOTO_MB))} MB)</button>` : `<p class="small" style="color:var(--ok);margin-top:0">${icon("Check")} Tutte le zone sono disponibili offline</p>`}
      ${OfflineMap.ZONE.map(row).join("")}
      <div class="card zrow" id="zfoto"><div class="row"><span class="pic" style="--c:#7b4fa0">${icon("Palette")}</span>
        <div class="grow"><b>Foto dei luoghi</b><div class="small muted">${nFoto} miniature · circa ${FOTO_MB} MB</div></div>
        ${fotoOk ? `<span class="pill ok">${icon("Check")} offline</span>` : `<button class="btn small primary" id="fdl">${icon("Download")} Scarica</button>`}</div>
        <div class="progress" hidden style="margin-top:10px"><i style="width:0"></i></div></div>
      <div class="card zrow" id="zkeep"><div class="row"><span class="pic" style="--c:${kept ? "var(--ok)" : "#b8860b"}">${icon("ShieldCheck")}</span>
        <div class="grow"><b>${kept ? "Protette da iPhone" : "Non ancora protette"}</b><div class="small muted">${kept ? "Mappe, foto e documenti restano anche se lo spazio finisce."
          : standalone ? "Se lo spazio finisce, iPhone potrebbe cancellarle." : "Aprila dalla schermata Home: solo così iPhone le conserva."}${used >= 1 ? ` Occupano circa ${used} MB.` : ""}</div></div>
        ${kept ? `<span class="pill ok">${icon("Check")} attiva</span>` : `<button class="btn small" id="zprot">Proteggi</button>`}</div></div>`, el => {
      paintMaps();
      $("#zprot", el)?.addEventListener("click", async () => {
        const ok = await keepData(); buzz();
        toast(ok ? "Dati protetti ✓" : "iPhone non l'ha concessa: apri l'app dalla schermata Home e riprova");
        if (ok) refreshMaps();
      });
      $$("[data-zdl]", el).forEach(b => b.onclick = async () => {
        const z = OfflineMap.ZONE.find(x => x.id === b.dataset.zdl); if (zjobs[z.id]) return;
        try { await zoneDownload(z); toast(`${z.nome}: pronta offline ✓`); }
        catch { toast("Download non riuscito: riprova col Wi-Fi"); }
        if (!zall) refreshMaps();
      });
      $("#zall", el)?.addEventListener("click", async () => {
        if (zall) return;
        const todo = OfflineMap.ZONE.filter(z => !st[z.id]);
        zall = { label: (z, f) => `${z.nome}: ${pct(f)} (${todo.indexOf(z) + 1}/${todo.length})`, text: "…" }; paintMaps();
        try {
          // una zona dopo l'altra; quella che stava già scaricando non riparte: si aspetta il suo download
          for (const z of todo) if (!(await OfflineMap.status())[z.id]) { zall.cur = z; zall.text = zall.label(z, zjobs[z.id]?.f ?? 0); paintMaps(); await zoneDownload(z); }
          if ((await photosSaved()) < nFoto * .9) await photosDownload();
          toast("Tutte le mappe sono offline ✓");
        } catch { toast("Download interrotto: riprova col Wi-Fi"); }
        zall = null; refreshMaps();
      });
      $("#fdl", el)?.addEventListener("click", async () => {
        if (fotoJob) return;
        try { await photosDownload(); toast("Foto salvate per l'offline ✓"); }
        catch { toast("Alcune foto non si sono scaricate: riprova col Wi-Fi"); }
        if (!zall) refreshMaps();
      });
      $$("[data-zdel]", el).forEach(b => b.onclick = async () => {
        const z = OfflineMap.ZONE.find(x => x.id === b.dataset.zdel);
        if (!(await ask({ title: `Eliminare "${z.nome}"?`, text: "La mappa offline verrà tolta da questo telefono. Potrai riscaricarla quando vuoi.", ok: "Elimina", danger: true }))) return;
        await OfflineMap.remove(z); OfflineMap.reset(); engines.offline?.hint?.(); refreshMaps();
      });
    });
  }

  // ——— UTILITY ———
  const UTIL = [
    ["prenotazioni", "BedDouble", "#2e6fb0", "Prenotazioni", "Hotel, voli, biglietti"],
    ["spese", "HandCoins", "#7b4fa0", "Spese", "Chi deve a chi"],
    ["yen", "Banknote", "#4f8a3c", "¥ ↔ €", "Convertitore"],
    ["frasi", "Languages", "#2b4c7e", "Frasi utili", "Con pronuncia audio"],
    ["sos", "Siren", "#d4442f", "Emergenze", "Numeri e ambasciata"],
    ["mappe", "CloudOff", "#1f9488", "Mappe offline", "Scarica le zone"],
    ["budget", "Wallet", "#b8860b", "Budget", "Alloggi e Tokyo"],
    ["checklist", "Luggage", "#c89b3c", "Checklist", "Valigia e documenti"],
    ["fogli", "FileText", "#1d7a46", "I miei fogli", "Itinerari fatti in Excel"],   // solo per chi li usa (FOGLI_DI)
    ...Object.entries(GUIDE).map(([k, g]) => [k, g.icon, g.col, g.titolo, { trasporti: "Suica, Shinkansen, JR Pass", galateo: "Cosa fare e non fare", soldi: "Contanti, ATM, tax free", stagione: "Clima ed eventi", pratico: "Prese, eSIM, farmaci", installa: "Aggiungila alla Home" }[k] || ""]),
  ];
  // in alto le 4 cose di ogni giorno (riquadri grandi), sotto il resto in elenchi sobri stile Impostazioni di iPhone
  const UTOP = ["prenotazioni", "spese", "frasi", "yen"];
  const UGROUPS = [["In viaggio", ["fogli", "sos", "mappe"]], ["Prima di partire", ["checklist", "budget", "pratico", "installa"]], ["Guide", ["trasporti", "soldi", "galateo", "stagione"]]];
  function renderUtility(sub, sub2) {
    const from = isSub(subFrom) ? "#utility" : subFrom, fromTab = from.slice(1).split("/")[0];
    const back = `<a class="back" href="${from}">${icon("ChevronLeft")} ${esc(TABS.find(t => t[0] === fromTab)?.[2] || "Utility")}</a>`;
    if (!sub) {
      view.innerHTML = `<h2>Utility</h2><p class="lead">Tutto quello che serve in viaggio, anche offline.</p>
        <div class="ugrid">${UTOP.map(k => UTIL.find(u => u[0] === k)).map(([k, ic, c, t, s]) => `<a class="ucard" href="#utility/${k}"><span class="ic" style="--c:${c}">${icon(ic)}</span><b>${t}</b>${s ? `<small>${s}</small>` : ""}</a>`).join("")}</div>
        ${UGROUPS.map(([g, keys]) => `<h3 class="ugroup">${g}</h3><div class="card ulist">${UTIL.filter(u => (u[0] !== "fogli" || myFogli()) && (keys.includes(u[0]) || (g === "Guide" && !UTOP.includes(u[0]) && !UGROUPS.some(([, ks]) => ks.includes(u[0]))))).map(([k, ic, , t, s]) => `<a class="urow" href="#utility/${k}"><span class="uic">${icon(ic)}</span><span class="grow"><b>${t}</b>${s ? `<small>${s}</small>` : ""}</span>${icon("ChevronRight")}</a>`).join("")}</div>`).join("")}
        <h3 class="ugroup">Impostazioni</h3>
        <div class="card row"><div class="grow"><b>Accesso</b><div class="muted small">${me ? esc(me) : "Nome non scelto"} · ${code ? "dati condivisi attivi" : "codice del viaggio non inserito"}</div></div><button class="btn small${code ? "" : " primary"}" id="whoami">${icon(code ? "UserRound" : "KeyRound")} ${code ? "Cambia" : "Inserisci"}</button></div>`;
      $("#whoami").onclick = () => askWho();   // senza argomenti: chiede il codice solo se manca
      view.insertAdjacentHTML("beforeend", `<div class="card row"><div class="grow"><b>Tema</b><div class="muted small">Auto segue l'iPhone</div></div>
        <div class="seg">${[["", "Auto"], ["light", "Chiaro"], ["dark", "Scuro"]].map(([k, t]) => `<button data-theme="${k}" class="${theme === k ? "on" : ""}">${t}</button>`).join("")}</div></div>`);
      $$("[data-theme]", view).forEach(b => b.onclick = () => { buzz(); setTheme(b.dataset.theme); });
      notifCard();
      const lb = +LS.get("lastBackup", 0) || 0, ago = lb > 0 ? Math.max(0, Math.floor((Date.now() - lb) / 864e5)) : -1;   // rovinato: "mai"; orologio indietro: "oggi"
      view.insertAdjacentHTML("beforeend", `<div class="card row"><div class="grow"><b>Backup</b><div class="muted small">${ago < 0 ? "Mai fatto su questo telefono" : `Ultimo su questo telefono: ${ago === 0 ? "oggi" : ago === 1 ? "ieri" : ago + " giorni fa"}`}</div></div><button class="btn small" id="backup">${icon("Download")} Apri</button></div>`);
      $("#backup").onclick = openBackup;
      view.insertAdjacentHTML("beforeend", `<div class="card row"><div class="grow"><b>Versione ${APP_VERSION}</b><div class="muted small">Se qualcosa non sembra aggiornato, scarica di nuovo l'app (le mappe offline restano).</div></div><button class="btn small" id="forceupd">${icon("RotateCcw")} Aggiorna adesso</button></div>`);
      $("#forceupd").onclick = forceUpdate;
      if (code) syncCard();
      return;
    }
    const g = GUIDE[sub];
    if (g) { view.innerHTML = `${back}<h2>${g.titolo}</h2><div class="card prose">${g.html}</div>`; return; }
    if (sub === "frasi") return renderFrasi(back);
    if (sub === "yen") return renderYen(back);
    if (sub === "sos") {
      view.innerHTML = `${back}<h2>Emergenze</h2><p class="lead">Tocca per chiamare.</p>
        ${CONTATTI.map(c => `<a class="card contact" href="tel:${c.n.replace(/\s/g, "")}" style="text-decoration:none;color:inherit"><span class="ic">${icon("Phone")}</span><div class="grow"><b>${c.t}</b><div style="color:var(--shu);font-weight:800;font-variant-numeric:tabular-nums">${c.n}</div><div class="muted small">${c.d}</div></div>${icon("ChevronRight")}</a>`).join("")}
        <div class="card"><h3 style="margin-top:0">Frasi rapide</h3>${FRASI.find(f => f.cat === "Emergenza").items.map(phraseRow).join("")}${frasiDi("Emergenza").map(myPhraseRow).join("")}</div>
        <p class="muted small">Prima di partire registratevi su <a href="https://www.dovesiamonelmondo.it" target="_blank" rel="noopener">Dove siamo nel mondo</a> (Farnesina). Verificate i numeri prima del viaggio.</p>`;
      bindPhrases(); return;
    }
    if (sub === "budget") return renderBudget(back);
    if (sub === "prenotazioni") return renderPren(back, sub2);
    // aperta da un indirizzo (es. riavvio dell'app lì): si resta su Utility con la scheda sopra
    if (sub === "mappe") { history.replaceState(null, "", "#utility"); lastHash = "#utility"; subPushed = false; renderUtility(); setTimeout(openOfflineMaps, 50); return; }
    if (sub === "spese") return renderSpese(back);
    if (sub === "checklist") return renderChecklist(back);
    if (sub === "fogli") return renderFogli(back);
    go("#utility");
  }

  const phraseRow = ([jp, ro, it], id) => `<div class="phrase" data-jp="${esc(jp)}" data-it="${esc(it)}" data-ro="${esc(ro)}"><div class="grow"><div class="jp">${esc(jp)}</div>${ro ? `<div class="ro">${esc(ro)}</div>` : ""}<div class="it">${esc(it)}</div></div>${typeof id === "string" ? `<button class="iconbtn" data-editf="${esc(id)}" aria-label="Modifica">${icon("Pencil")}</button>` : ""}<button class="iconbtn" data-speak aria-label="Ascolta">${icon("Volume2")}</button></div>`;
  // frasi aggiunte da voi: stanno in fondo alla loro categoria, dopo quelle dell'app; senza categoria (o con una che non c'è) in "Le nostre"
  const NOSTRE = "Le nostre", JP_RE = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/;
  const catFrase = c => FRASI.some(g => g.cat === c) ? c : NOSTRE;
  const frasiDi = cat => lists.frasi.filter(f => catFrase(f.cat) === cat).sort((a, b) => a.ts - b.ts || String(a.id).localeCompare(String(b.id)));
  const myPhraseRow = f => phraseRow([f.jp, f.ro, f.it], f.id);
  function bindPhrases() {
    $$(".phrase").forEach(el => el.onclick = e => {
      if (e.target.closest("[data-speak]")) return speak(el.dataset.jp);
      const ed = e.target.closest("[data-editf]");
      if (ed) { const f = lists.frasi.find(x => x.id === ed.dataset.editf); if (f) editFrase(f); return; }
      showBig(el.dataset.jp, `${el.dataset.ro ? `<span style="color:var(--shu);font-weight:700">${esc(el.dataset.ro)}</span><br>` : ""}${esc(el.dataset.it)}`, true);
    });
  }
  // ricerca: italiano, giapponese, pronuncia e categoria. Le vocali lunghe si trovano comunque le si scriva
  // (arigatō, arigato, arigatou) e la punteggiatura non conta
  const corte = t => fold(t).replace(/o[ou]/g, "o").replace(/uu/g, "u");
  const fraseOk = ([jp, ro, it], cat, q) => { const w = q.replace(/[?!？！。、,;:…"«»]/g, " "); return matches([it, jp, ro, cat].join(" "), w) || matches(corte(ro), corte(w)); };
  function renderFrasi(back) {
    const q0 = $("#view #fq")?.value || "";   // ridisegno sul posto (es. dopo una modifica): la ricerca resta
    view.innerHTML = `${back}<div class="between"><h2>Frasi utili</h2><button class="btn small primary" id="addf" data-top>${icon("Plus")} Aggiungi</button></div><p class="lead">Tocca ${icon("Volume2")} per ascoltare. Tocca la frase per mostrarla a schermo intero.</p>
      <div class="searchbox" style="margin-bottom:var(--sp-3)">${icon("Search")}<input type="search" id="fq" placeholder="Cerca bagno, conto, arigatō…" value="${esc(q0)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
      <div id="flist"></div>`;
    $("#addf").onclick = () => editFrase({});
    const draw = () => {
      const q = $("#fq").value.trim();
      $("#flist").innerHTML = [{ cat: NOSTRE, items: [] }, ...FRASI].map(g => {
        const rows = g.items.filter(x => !q || fraseOk(x, g.cat, q)).map(x => phraseRow(x)).concat(frasiDi(g.cat).filter(f => !q || fraseOk([f.jp, f.ro, f.it], g.cat, q)).map(myPhraseRow));
        return rows.length ? `<div class="card"><h3 style="margin-top:0">${g.cat}</h3>${rows.join("")}</div>` : "";
      }).join("") || `<div class="empty">Nessuna frase trovata per «${esc(q)}».<br><button class="btn small primary" id="addfq" style="margin-top:10px">${icon("Plus")} Aggiungila</button></div>`;
      $("#addfq")?.addEventListener("click", () => editFrase(JP_RE.test(q) ? { jp: q } : { it: q }));
      bindPhrases();
    };
    $("#fq").oninput = draw;
    draw();
  }
  function editFrase(f) {
    const isNew = !f.id, cat0 = isNew ? NOSTRE : catFrase(f.cat); let cat = cat0;
    openSheet(`<div class="ttl"><span class="pic" style="--c:#2b4c7e">${icon("Languages")}</span><h2>${isNew ? "Nuova frase" : "Modifica frase"}</h2></div>
      <label class="fl"><span>Italiano</span><input id="f-it" value="${esc(f.it || "")}" placeholder="es. Possiamo avere due piatti?" autocomplete="off" maxlength="120"></label>
      <p class="small" style="margin:-4px 0 12px"><a href="https://translate.google.com/?sl=it&tl=ja&op=translate" id="f-tr" target="_blank" rel="noopener">${icon("ExternalLink")} Apri in Google Traduttore</a></p>
      <label class="fl"><span>Giapponese</span><input id="f-jp" lang="ja" value="${esc(f.jp || "")}" placeholder="Incolla qui il testo giapponese" autocomplete="off" autocapitalize="off" maxlength="120"></label>
      <label class="fl"><span>Pronuncia (facoltativa)</span><input id="f-ro" value="${esc(f.ro || "")}" placeholder="es. arigatō gozaimasu" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="160"></label>
      <div class="fl"><span>Categoria</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${[NOSTRE, ...FRASI.map(g => g.cat)].map(c => `<button class="chip" data-fcat="${esc(c)}">${esc(c)}</button>`).join("")}</div></div><i id="f-st" hidden></i>
      <button class="btn small" id="f-say" style="margin-bottom:14px">${icon("Volume2")} Prova l'audio</button>
      <div class="btns">${isNew ? `<button class="btn" data-close>Annulla</button>` : `<button class="btn" id="f-del" style="color:var(--shu)">${icon("Trash2")} Elimina</button>`}<button class="btn primary" id="f-save">Salva</button></div>
    `, el => {
      const v = id => $("#" + id, el).value.replace(/\s+/g, " ").trim();
      const draw = () => { $$("[data-fcat]", el).forEach(b => b.classList.toggle("on", b.dataset.fcat === cat)); $("#f-st", el).dataset.unsaved = cat; };
      draw();
      $$("[data-fcat]", el).forEach(b => b.onclick = () => { cat = b.dataset.fcat; draw(); });
      $("#f-tr", el).addEventListener("click", e => { e.currentTarget.href = "https://translate.google.com/?sl=it&tl=ja&op=translate&text=" + encodeURIComponent(v("f-it")); });
      $("#f-say", el).onclick = () => v("f-jp") ? speak(v("f-jp")) : toast("Scrivi prima il testo giapponese");
      $("#f-save", el).onclick = async () => {
        if (!sheetOpen()) return;   // già salvata: la scheda si sta chiudendo
        const it = v("f-it"), jp = v("f-jp"), ro = v("f-ro");
        if (!it) return toast("Scrivi la frase in italiano");
        if (!jp) return toast("Scrivi il testo giapponese");
        if (!JP_RE.test(jp)) return toast("In «Giapponese» servono i caratteri giapponesi: la lettura va in «Pronuncia»");
        if (FRASI.some(g => g.items.some(x => x[0] === jp)) || lists.frasi.some(x => x.id !== f.id && x.jp === jp)) return toast("Questa frase c'è già");
        let item = { id: "f" + uid(), it, jp, ro, cat, da: me || "", ts: Date.now() };
        if (!isNew) {
          const cur = lists.frasi.find(x => x.id === f.id);
          // intanto un altro l'ha eliminata: si chiede prima di rimetterla
          if (!cur && !(await ask({ title: "Intanto è stata eliminata", text: `Qualcun altro ha eliminato "${f.it}" mentre la modificavi. Vuoi rimetterla, con le tue modifiche?`, ok: "Rimetti", icon: "RotateCcw" }))) { closeSheet(); rerender(); return; }
          // si parte dalla frase com'è adesso: si scrivono solo i campi cambiati qui
          item = { ...(cur || f) };
          if (it !== f.it) item.it = it;
          if (jp !== f.jp) item.jp = jp;
          if (ro !== f.ro) item.ro = ro;
          if (cat !== cat0) item.cat = cat;
        }
        putItem("frasi", item); if (isNew && $("#view #fq")) $("#fq").value = "";   // la frase nuova si vede anche se si stava cercando altro
        closeSheet(); rerender(); toast(isNew ? "Frase aggiunta ✓" : "Salvato ✓");
      };
      $("#f-del", el)?.addEventListener("click", () => {
        const old = lists.frasi.find(x => x.id === f.id);
        if (old) delItem("frasi", f.id);
        closeSheet(); rerender();
        if (old) toast("Frase eliminata", () => { putItem("frasi", old, true); rerender(); });
      });
    });
  }

  function renderYen(back) {
    const st = LS.get("rate", null) || {}, r0 = okRate(st.r) || 170;
    view.innerHTML = `${back}<h2>Yen ↔ Euro</h2><p class="lead" id="rate"></p>
      <div class="card">
        <div class="conv"><div><label for="jpy">Yen</label><input inputmode="decimal" id="jpy" value="1.000" autocomplete="off"></div><span class="muted" style="padding-top:18px">=</span><div><label for="eur">Euro</label><input inputmode="decimal" id="eur" autocomplete="off"></div></div>
        <div class="qchips">${[100, 500, 1000, 3000, 5000, 10000, 30000].map(v => `<button class="chip" data-y="${v}">${fmtInt(v)} ¥</button>`).join("")}</div>
      </div>
      <div class="card small"><b>A occhio:</b> 1.000 ¥ ≈ <span id="k">${(1000 / r0).toFixed(2).replace(".", ",")}</span> €. Un pasto in un ristorantino costa 1.000–1.500 ¥, un caffè al konbini 150 ¥ e una corsa in metro 180–300 ¥.</div>`;
    let rate = r0;
    const jpy = $("#jpy"), eur = $("#eur");
    const showRate = d => { $("#rate").textContent = `1 € = ${rate.toFixed(2).replace(".", ",")} ¥ · ${d ? "aggiornato al " + new Date(d).toLocaleDateString("it-IT") : "tasso indicativo (offline)"}`; $("#k").textContent = (1000 / rate).toFixed(2).replace(".", ","); };
    // scritti come in Italia: 1.000 ¥ e 5,64 € (si legge anche 1000 e 5.64)
    // il tastierino dell'iPhone ha la virgola: "12000,5" ¥ qui vale 12.000,5 (prima il campo euro restava vuoto senza dire perché)
    const fromY = () => { const t = jpy.value, y = parseNum(t, true) >= 0 ? parseNum(t, true) : /€/.test(t) ? NaN : parseNum(t); eur.value = y >= 0 ? (y / rate).toFixed(2).replace(".", ",") : ""; };
    const fromE = () => { const e = parseNum(eur.value); jpy.value = e >= 0 ? fmtInt(e * rate) : ""; };
    jpy.oninput = fromY; eur.oninput = fromE;
    // toccando un campo si riparte da vuoto; se si esce senza scrivere niente torna il valore di prima
    let prev = null;
    [jpy, eur].forEach(inp => {
      inp.onfocus = () => { prev = [jpy.value, eur.value]; jpy.value = eur.value = ""; };
      inp.onblur = () => { if (prev && !jpy.value && !eur.value) [jpy.value, eur.value] = prev; prev = null; };
    });
    $$("[data-y]").forEach(b => b.onclick = () => { jpy.value = fmtInt(b.dataset.y); fromY(); });
    fromY(); showRate(okRate(st.r) ? st.d : null);
    refreshRate((r, d) => { rate = r; if ($("#jpy") === jpy) { fromY(); showRate(d); } });
  }

  function renderBudget(back) {
    const eur = v => fmtEur(v) + " €";
    const B = window.BUDGET_TOKYO, toE = y => y / B.cambio;
    const rng = ([a, b], f) => a === b ? f(a) : `${f(a)} – ${f(b)}`;
    const tot = l => l.reduce((s, x) => [s[0] + x[2][0], s[1] + x[2][1]], [0, 0]);
    // alloggi: gli hotel inseriti in Prenotazioni, con la quota a persona del costo collegato
    const hotels = lists.prenotazioni.filter(okHotel).sort((a, b) => a.dal.localeCompare(b.dal));
    const quota = h => { const s = spesaOf(h.id); if (!s) return null; const per = s.perChi?.length ? s.perChi : T.viaggiatori; return s.eur / per.length; };
    const alloggi = hotels.reduce((s, h) => s + (quota(h) || 0), 0), senza = hotels.filter(h => quota(h) == null).length;
    const at = tot(B.attrazioni), sp = tot(B.spostamenti), tk = [at[0] + sp[0], at[1] + sp[1]];
    const lo = alloggi + toE(tk[0]), hi = alloggi + toE(tk[1]);
    const row = (t, sub, v) => `<tr><td>${t}${sub ? `<div class="muted small">${sub}</div>` : ""}</td><td>${v}</td></tr>`;
    const yrow = ([d, n, y, note]) => row(esc(n), [d ? short(d) : "", note || ""].filter(Boolean).join(" · "), `${rng(y, v => eur(toE(v)))}<div class="muted small" style="font-weight:400">${rng(y, fmtInt)} ¥</div>`);
    view.innerHTML = `${back}<h2>Budget</h2><p class="lead">Stima a persona: alloggi inseriti nell'app e, per ora, attrazioni e spostamenti di Tokyo.</p>
      <div class="hero solid" style="min-height:0"><span class="kanji" aria-hidden="true">予算</span><div class="hero-in" style="min-height:170px"><span class="kicker">Totale a persona</span><div class="big-n" style="font-size:2rem">${rng([lo, hi].map(Math.round), v => fmtInt(v) + " €")}</div><p>Alloggi <b>${eur(alloggi)}</b> · Tokyo <b>${rng(tk, v => eur(toE(v)))}</b></p></div></div>
      <div class="card"><h3 style="margin-top:0">Alloggi</h3>${hotels.length ? `<table class="budget">${hotels.map(h => { const q = quota(h), n = nightsOf(h); return `<tr data-hotel style="cursor:pointer"><td>${esc(h.titolo || "Hotel")}<div class="muted small">${short(h.dal)} → ${short(h.al)} · ${n} ${n === 1 ? "notte" : "notti"}</div></td><td>${q == null ? `<span class="muted" style="font-weight:400">costo da inserire</span>` : eur(q)}</td></tr>`; }).join("")}${row("<b>Totale a persona</b>", senza ? `${senza} senza costo` : "", eur(alloggi))}</table>` : `<p class="muted small">Nessun hotel in <a href="#utility/prenotazioni/hotel">Prenotazioni</a>.</p>`}
        <p class="muted small" style="margin-bottom:0">Quota a persona del costo inserito nella prenotazione.</p></div>
      <div class="card"><h3 style="margin-top:0">Tokyo · 21–25 febbraio</h3>
        <h4>Attrazioni</h4><table class="budget">${B.attrazioni.map(yrow).join("")}${row("<b>Totale attrazioni</b>", "", rng(at, v => eur(toE(v))))}</table>
        <h4>Spostamenti (Suica)</h4><table class="budget">${B.spostamenti.map(yrow).join("")}${row("<b>Totale spostamenti</b>", "", rng(sp, v => eur(toE(v))))}</table>
        <h4>Extra facoltativi</h4><table class="budget">${B.extra.map(([n, y, note]) => yrow(["", n, y, note])).join("")}</table>
        <h4>Arrivo e partenza</h4><table class="budget">${B.trasferimenti.map(([n, y, note]) => yrow(["", n, y, note])).join("")}</table>
        <p class="muted small" style="margin-bottom:0">Extra, arrivo e partenza non sono nel totale. Cambio 1 € = ${String(B.cambio).replace(".", ",")} ¥.</p></div>
      <p class="muted small">Quello che spendete davvero, e chi deve quanto a chi, è in <a href="#utility/spese">Spese</a>.</p>`;
    $$("[data-hotel]").forEach(r => r.onclick = () => { location.hash = "#utility/prenotazioni/hotel"; });
  }

  function renderChecklist(back) {
    const total = CHECKLIST.reduce((s, [, it]) => s + it.length, 0);
    const head = () => `<div class="between small"><span class="muted">Salvata su questo telefono</span><b>${checksDone()}/${total}</b></div><div class="progress bar-head"><i style="width:${checksDone() / total * 100}%"></i></div>`;
    view.innerHTML = `${back}<h2>Checklist</h2><div class="card" id="ckhead">${head()}</div>
      ${CHECKLIST.map(([g, items]) => `<div class="card"><h3 style="margin-top:0">${g}</h3>${items.map(t => `<label class="check${checks.has(t) ? " done" : ""}"><input type="checkbox" data-ck="${esc(t)}" ${checks.has(t) ? "checked" : ""}><span>${esc(t)}</span></label>`).join("")}</div>`).join("")}`;
    $$("[data-ck]").forEach(cb => cb.onchange = () => {
      cb.checked ? checks.add(cb.dataset.ck) : checks.delete(cb.dataset.ck); LS.set("checks", [...checks]);
      cb.parentElement.classList.toggle("done", cb.checked); $("#ckhead").innerHTML = head();
    });
  }

  // ——— DOCUMENTI allegati alle prenotazioni (carte d'imbarco, voucher, biglietti) ———
  // Foto e PDF diventano immagini JPEG (i PDF pagina per pagina): si aprono con lo stesso visore delle foto,
  // si condividono tra voi quattro su Firestore e restano sul telefono (cache "jp27-docs") per l'offline.
  const DOCS = "jp27-docs";
  const docKey = (id, k) => new URL(`__doc/${id}/${k}`, location.href).href;
  const docsOf = pid => lists.allegati.filter(a => a.pren === pid).sort((a, b) => a.t - b.t);
  async function docBlob(a, k) {
    const c = await caches.open(DOCS), hit = await c.match(docKey(a.id, k));
    if (hit) return hit.blob();
    if (!sync || !navigator.onLine) return null;
    const bytes = await sync.getPage(a.id, k).catch(() => null); if (!bytes) return null;
    const blob = new Blob([bytes], { type: "image/jpeg" });
    await c.put(docKey(a.id, k), new Response(blob, { headers: { "Content-Type": "image/jpeg" } }));
    return blob;
  }
  // indirizzo dell'immagine di una pagina: vale finché il visore è aperto e si libera alla chiusura. Prima restavano
  // tutti: aprire e chiudere 50 documenti teneva in memoria ogni pagina vista (150 MB e più, Safari chiude l'app)
  async function docURL(a, k) {
    const b = await docBlob(a, k).catch(() => null);
    return b && URL.createObjectURL(b);
  }
  // in sottofondo scarica i documenti che mancano su questo telefono (così ci sono anche senza rete) e toglie quelli eliminati
  // La voce arriva prima delle pagine (un PDF grande con rete lenta ci mette un po'): le pagine che non sono ancora
  // sul server si riprovano da sole, sempre più di rado (15 s, 30 s, 1 min… fino a 10 min). Prima si provava una
  // volta sola: senza aprire il documento, sull'altro telefono non c'era offline.
  let prefetching = false, prefetchAgain = false, prefetchT = 0, prefetchTry = 0; const docPrep = new Set();   // docPrep: documenti che si stanno allegando adesso (pagine già salvate, voce non ancora)
  async function prefetchDocs() {
    if (!sync || !navigator.onLine || !("caches" in window)) return;
    if (prefetching) { prefetchAgain = true; return; }   // arrivato altro mentre si scaricava: un altro giro subito dopo
    prefetching = true; clearTimeout(prefetchT); let missing = 0;
    try {
      const c = await caches.open(DOCS), keep = new Set(); let got = 0;
      for (const a of lists.allegati) for (let k = 0; k < a.pagine; k++) {
        if (isFoglio(a) && a.pren !== fogliKey()) break;   // i fogli di un altro: su questo telefono non servono
        keep.add(docKey(a.id, k)); if (!k) keep.add(docKey(a.id, "t"));
        if (!(await c.match(docKey(a.id, k)))) { if (await docBlob(a, k)) got++; else missing++; }
      }
      for (const r of await c.keys()) if (!keep.has(r.url) && !docPrep.has(r.url.split("__doc/")[1]?.split("/")[0])) await c.delete(r);
      if (got) { keepData(); $$("[data-dth]:not(.ok)").forEach(fillThumb); }
    } catch { missing++; } finally {
      prefetching = false;
      if (prefetchAgain) { prefetchAgain = false; prefetchT = setTimeout(prefetchDocs, 500); }
      else if (missing) prefetchT = setTimeout(prefetchDocs, Math.min(10 * 60e3, 15e3 * 2 ** prefetchTry++));
      else prefetchTry = 0;
    }
  }
  addEventListener("online", () => setTimeout(prefetchDocs, 2000));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(prefetchDocs, 3000); });
  // miniatura: prima pagina del documento, rimpicciolita una volta sola e salvata accanto alle pagine ("t"):
  // con la pagina intera (fino a 2800 px) dieci miniature tenevano in memoria centinaia di MB di immagini
  const thumbURLs = new Map();
  async function docThumb(a) {
    if (thumbURLs.has(a.id)) return thumbURLs.get(a.id);
    const c = await caches.open(DOCS), key = docKey(a.id, "t");
    let b = await (await c.match(key))?.blob();
    if (!b) {
      const big = await docBlob(a, 0); if (!big) return null;
      try {
        const bm = await createImageBitmap(big), r = Math.min(1, 160 / Math.min(bm.width, bm.height)), cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(bm.width * r)); cv.height = Math.max(1, Math.round(bm.height * r));
        cv.getContext("2d").drawImage(bm, 0, 0, cv.width, cv.height); bm.close?.();
        b = await new Promise(res => cv.toBlob(res, "image/jpeg", .8)); cv.width = cv.height = 0;
      } catch { b = null; }
      if (b) await c.put(key, new Response(b, { headers: { "Content-Type": "image/jpeg" } })).catch(() => {}); else b = big;
    }
    if (thumbURLs.has(a.id)) return thumbURLs.get(a.id);   // preparata intanto da un'altra miniatura dello stesso documento
    if (!lists.allegati.some(x => x.id === a.id)) return null;   // eliminato intanto
    const u = URL.createObjectURL(b); thumbURLs.set(a.id, u); return u;
  }
  function fillThumb(el) {
    const a = lists.allegati.find(x => x.id === el.dataset.dth); if (!a) return;
    docThumb(a).catch(() => null).then(u => { if (u && el.isConnected) { el.style.backgroundImage = `url("${u}")`; el.classList.add("ok"); } });
  }
  let thumbF = 0;
  new MutationObserver(() => { if (!thumbF) thumbF = requestAnimationFrame(() => { thumbF = 0; $$("[data-dth]:not(.ok):not(.wait)").forEach(el => { el.classList.add("wait"); fillThumb(el); }); }); }).observe(document.body, { childList: true, subtree: true });
  const docBtn = a => `<button class="doc" data-doc="${a.id}"><span class="dth" data-dth="${a.id}">${icon("FileText")}</span><span class="dtx"><b>${esc(a.nome)}</b><small>${a.pagine > 1 ? a.pagine + " pagine" : "1 pagina"}</small></span></button>`;
  // as: uno o più documenti, le pagine si sfogliano tutte di seguito. Mentre si scarica, altri tocchi non aprono un secondo visore
  let docOpening = false;
  async function openDocs(as) {
    if (docOpening || !as.length || $(".viewer")) return;
    docOpening = true; let waitShown = false;
    const wait = setTimeout(() => { waitShown = true; toast("Scarico il documento…"); }, 500);
    try {
      const pages = [], free = () => pages.forEach(p => URL.revokeObjectURL(p.u));
      for (const a of as) for (let k = 0; k < a.pagine; k++) {
        const u = await docURL(a, k);
        if (!u) { free(); clearTimeout(wait); toast(navigator.onLine ? `Documento non ancora caricato ${a.by && a.by !== "?" && a.by !== me ? "da " + a.by : "da chi l'ha aggiunto"}: arriva da solo appena apre l'app con la rete` : "Documento non ancora scaricato su questo telefono: serve la rete una volta"); return; }
        pages.push({ a, k, u });
      }
      clearTimeout(wait); if (waitShown) $("#toast").hidden = true;
      as.forEach(a => $$(`[data-dth="${a.id}"]:not(.ok)`).forEach(fillThumb));   // arrivato adesso: anche la miniatura
      buzz();
      openViewer(pages.map(p => p.u), null, {
        title: k => pages[k].a.nome, share: k => docBlob(pages[k].a, pages[k].k).then(b => b || fetch(pages[k].u).then(r => r.blob())),   // eliminato intanto: la copia già aperta
        fileName: k => pages[k].a.nome + (pages[k].a.pagine > 1 ? " " + (pages[k].k + 1) : ""),
        onClose: free,
      });
    } finally { clearTimeout(wait); docOpening = false; }
  }
  document.addEventListener("click", e => {
    const d = e.target.closest("[data-doc], [data-pdocs]"); if (!d) return;
    e.preventDefault();
    const as = d.dataset.doc ? lists.allegati.filter(a => a.id === d.dataset.doc) : docsOf(d.dataset.pdocs);
    if (!as.length) return toast("Documento eliminato intanto da un altro");   // scheda aperta da prima dell'eliminazione
    openDocs(as);
  });

  // foto → JPEG (al massimo ~900 KB, il limite di un documento Firestore è 1 MB)
  // le foto partono da 2800 px sul lato lungo: uno screenshot dell'iPhone (fino a 2796) resta com'è, così i codici a barre
  // sottili delle carte d'imbarco restano leggibili; le foto pesanti si rimpiccioliscono da sole finché stanno nel limite
  async function toJpeg(src, max = 2000) {
    let q = .85, blob = null;
    for (let i = 0; i < 7; i++) {
      const r = Math.min(1, max / Math.max(src.width, src.height)), cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(src.width * r)); cv.height = Math.max(1, Math.round(src.height * r));
      const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(src, 0, 0, cv.width, cv.height);
      blob = await new Promise(res => cv.toBlob(res, "image/jpeg", q)); cv.width = cv.height = 0;
      if (blob && blob.size <= 900e3) return blob;
      q = Math.max(.6, q - .08); max = Math.round(max * .85);
    }
    throw new Error("troppo grande");
  }
  // immagine dal file: se createImageBitmap non legge un HEIC (alcuni browser) si prova con <img>;
  // solo per gli HEIC, perché <img> mostra anche un'immagine rovinata a metà invece di dare errore
  async function readImage(file) {
    try { return await createImageBitmap(file); } catch (err) {
      if (!/hei[cf]/i.test(file.type + " " + file.name.split(".").pop())) throw err;
      const u = URL.createObjectURL(file);
      try { const im = new Image(); im.src = u; await im.decode(); if (!im.naturalWidth) throw err; return im; }
      catch { throw err; } finally { URL.revokeObjectURL(u); }
    }
  }
  // PDF → una immagine per pagina, con pdf.js caricato solo quando serve
  const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFW = PDFJS.replace("pdf.min.js", "pdf.worker.min.js");
  // il worker si legge (dalla copia salvata dal service worker, se c'è) e si avvia da un indirizzo locale:
  // così funziona anche senza rete, senza dipendere da come il browser carica i worker di altri siti
  let pdfWorker = null;
  async function loadPdf() {
    if (!window.pdfjsLib) await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = PDFJS; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    if (!pdfWorker) pdfWorker = await fetch(PDFW).then(r => r.ok ? r.blob() : null).then(b => b && URL.createObjectURL(new Blob([b], { type: "text/javascript" }))).catch(() => null);
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker || PDFW;
    return pdfjsLib;
  }
  // con la scheda di una prenotazione aperta e la rete, pdf.js si scarica in sottofondo (lo salva il service worker):
  // così un PDF si può allegare anche più avanti senza rete
  let pdfWarm = false;
  function warmPdf() { if (pdfWarm || !navigator.onLine) return; pdfWarm = true; for (const u of [PDFJS, PDFW]) fetch(u).catch(() => { pdfWarm = false; }); }
  const PDF_MAX = 20;
  async function pdfPages(file, step, conv = async cv => [await toJpeg(cv)]) {
    const lib = await loadPdf(), pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const n = Math.min(pdf.numPages, PDF_MAX), out = [];
    out.total = pdf.numPages;
    for (let i = 1; i <= n; i++) {
      step(n > 1 ? `Pagina ${i} di ${n}…` : "Preparo il documento…");
      const pg = await pdf.getPage(i), w = pg.getViewport({ scale: 1 }).width, h = pg.getViewport({ scale: 1 }).height,
        vp = pg.getViewport({ scale: Math.min(3, 1700 / w, Math.sqrt(8e6 / (w * h))) });   // al massimo ~8 milioni di pixel: una pagina lunghissima (ricevuta) non supera il limite dei canvas di Safari
      const cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: x, viewport: vp }).promise;
      out.push(...await conv(cv)); cv.width = cv.height = 0;
    }
    pdf.destroy?.();
    return out;
  }
  // nome del documento: senza estensione, al massimo 60 caratteri (senza spezzare un'emoji), "Documento" se vuoto
  // (60 come il maxlength dei campi, che conta le emoji come 2: così il campo non ne mostra una spezzata)
  const cut60 = s => { let o = ""; for (const ch of String(s || "")) { if (o.length + ch.length > 60) break; o += ch; } return o.trim(); };
  const docName = s => cut60(String(s || "").replace(/\.[^.]*$/, "").trim()) || "Documento";
  // { a } = allegato, { err } = perché non si è potuto, { a, cut } = PDF con più di PDF_MAX pagine (tenute le prime);
  // alive(): false se intanto la scheda di una prenotazione nuova è stata chiusa senza salvarla (non si allega più niente)
  async function addDoc(pid, file, step, alive = () => true, sheet = false) {
    const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!pdf && file.type && !file.type.startsWith("image/")) return { err: "si possono allegare solo foto e PDF" };
    let pages;
    try {
      step("Preparo il documento…");
      if (pdf) pages = await pdfPages(file, step, sheet ? cv => sliceJpegs(cv) : undefined);
      else { const im = await readImage(file); try { pages = sheet ? await sliceJpegs(im) : [await toJpeg(im, 2800)]; } finally { im.close?.(); } }
      if (sheet && pages.length > SHEET_MAX) return { err: "il foglio è troppo lungo: dividilo in due file" };
      if (sheet && pages.total > pages.length) return { err: `il PDF ha più di ${PDF_MAX} pagine: dividilo in due file` };   // un foglio non perde pagine in silenzio
    }
    catch (err) {
      console.warn("Documento:", err);
      return { err: pdf && err?.name === "PasswordException" ? "il PDF è protetto da password (fanne uno screenshot)" : !navigator.onLine && pdf && !window.pdfjsLib ? "per leggere un PDF la prima volta serve la rete" : pdf ? "non riesco a leggere questo PDF" : "non riesco a leggere questa immagine" };
    }
    // prima le pagine sul telefono, poi la voce (tutto insieme, senza attese in mezzo): chiudendo la scheda a metà
    // non resta una voce senza pagine né pagine mandate al server per una voce già tolta
    const id = uid(), c = await caches.open(DOCS);
    docPrep.add(id);   // la pulizia in sottofondo non deve togliere queste pagine prima che ci sia la voce
    try {
      for (const [k, b] of pages.entries()) await c.put(docKey(id, k), new Response(b, { headers: { "Content-Type": "image/jpeg" } }));
      if (!alive()) { for (let k = 0; k < pages.length; k++) c.delete(docKey(id, k)); return {}; }
    } finally { docPrep.delete(id); }
    const a = putItem("allegati", { id, pren: pid, nome: docName(file.name), pagine: pages.length, t: Date.now(), dev: DEV });
    docUp[a.id] = pages.length; LS.set("docUp", docUp); uploadDocs();
    keepData();
    return { a, cut: pages.total > pages.length ? pages.total : 0 };
  }
  // Pagine dei documenti non ancora confermate dal server (id → numero di pagine): si mandano dalla copia sul
  // telefono quando la sincronizzazione è attiva e si rimandano a ogni avvio finché il server non le conferma.
  // Senza, un documento allegato prima che la sincronizzazione parta, o perso con il database locale,
  // arrivava agli altri senza pagine.
  // docSending: id → sincronizzazione che lo sta mandando (dopo una ripartenza quella nuova lo rimanda)
  const docUp = LS.get("docUp", {}), docSending = new Map();
  async function uploadDocs() {
    if (!sync || !code || !("caches" in window)) return;
    const s = sync, c = await caches.open(DOCS).catch(() => null); if (!c) return;
    if (s !== sync) return;
    for (const [id, n] of Object.entries(docUp)) {
      if (docSending.get(id) === s) continue;
      docSending.set(id, s);
      (async () => {
        const pages = [];
        for (let k = 0; k < n; k++) {
          const r = await c.match(docKey(id, k));
          if (!r) return "lost";   // copia sparita prima dell'invio (iOS ha liberato spazio): non si può più mandare
          pages.push(new Uint8Array(await r.arrayBuffer()));
        }
        if (!(id in docUp)) return;   // eliminato mentre si leggevano le pagine: non si riscrivono dopo la cancellazione
        await Promise.all(pages.map((b, k) => s.putPage(id, k, b)));
      })().then(res => {
        delete docUp[id]; LS.set("docUp", docUp);
        // senza pagine gli altri vedrebbero per sempre "non ancora caricato": si toglie e si chiede di riallegarlo
        const a = res === "lost" && lists.allegati.find(x => x.id === id);
        if (a) { delDoc(a); toast(`«${a.nome}» non è più su questo telefono (iOS ha liberato spazio) e non era ancora condiviso: allegalo di nuovo`); }
      },
        err => { console.warn("Documento:", err); if (s === sync) toast("Documento non caricato: riprovo alla prossima apertura"); })
        .finally(() => { if (docSending.get(id) === s) docSending.delete(id); });
    }
  }
  async function delDoc(a) {
    delItem("allegati", a.id);
    if (a.id in docUp) { delete docUp[a.id]; LS.set("docUp", docUp); }
    const c = await caches.open(DOCS).catch(() => null);
    c?.delete(docKey(a.id, "t")); const tu = thumbURLs.get(a.id); if (tu) { URL.revokeObjectURL(tu); thumbURLs.delete(a.id); }
    for (let k = 0; k < a.pagine; k++) { sync?.delPage(a.id, k); c?.delete(docKey(a.id, k)); }
  }
  // Documenti rimasti senza prenotazione: app chiusa nei 6 secondi dell'"Annulla" dopo un'eliminazione, o chiusa con
  // una prenotazione nuova mai salvata. Si tolgono quando sono orfani da almeno un minuto con la rete (così un "Annulla"
  // o un "Rimetti" fatto intanto li ritrova). Ogni telefono toglie solo i propri documenti e quelli delle prenotazioni
  // che ha eliminato lui (docGone): mai quelli di una prenotazione che un altro sta ancora creando nella sua scheda.
  const ORPHAN_WAIT = 60e3, BK_KEEP = 30 * 864e5, docOrphan = LS.get("docOrphan", {}), docGone = LS.get("docGone", {}), editingPren = new Set();
  function sweepDocs() {
    if (!sync || syncStatus !== "online" || Date.now() - onlineSince < 10e3) return;   // appena riconnessi le liste potrebbero essere ancora vecchie
    const now = Date.now(), live = new Set(lists.prenotazioni.map(p => p.id)), seen = {};
    for (const a of lists.allegati) {
      // tolti da un ripristino di backup (bk): restano 30 giorni, poi li toglie chiunque
      const bkOld = a.bk && now - a.bk >= BK_KEEP;
      if (isFoglio(a) || live.has(a.pren) || editingPren.has(a.pren) || (a.bk && !bkOld) || (!mineDoc(a) && !(a.by === (me || "?") && now - (+a.t || 0) > 864e5) && !docGone[a.pren] && !bkOld)) continue;   // dello stesso nome ma di un altro telefono (o di prima di reinstallare l'app): solo dopo un giorno, mai mentre l'altro lo sta allegando
      seen[a.id] = docOrphan[a.id] || now;
      if (now - seen[a.id] >= ORPHAN_WAIT) { delDoc(a); delete seen[a.id]; }
    }
    for (const pid of Object.keys(docGone)) if (live.has(pid) || !lists.allegati.some(a => a.pren === pid)) delete docGone[pid];
    for (const k of Object.keys(docOrphan)) delete docOrphan[k];
    Object.assign(docOrphan, seen); LS.set("docOrphan", docOrphan); LS.set("docGone", docGone);
  }
  setInterval(sweepDocs, 30e3);

  // ——— I MIEI FOGLI: gli itinerari fatti in Excel ———
  // Si carica il file .xlsx vero: resta salvato com'è (come i documenti delle prenotazioni: Firestore + copia offline,
  // pren "fogli:<nome>") e l'app lo mostra impaginato come in Excel (colori, bordi, celle unite), un foglio alla volta.
  // «Apri in Excel» passa il file vero all'app Excel. Vanno bene anche PDF e screenshot (diventano immagini).
  // Compaiono solo a chi li usa (FOGLI_DI), in Home e in Utility › I miei fogli.
  const FOGLI_DI = ["Antonella"], SHEET_MAX = 30, XLSX_MAX = 900e3;
  const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const myFogli = () => FOGLI_DI.includes(me);
  const fogliKey = () => "fogli:" + (me || "?");
  const isFoglio = a => String(a.pren).startsWith("fogli:");
  const fogli = () => lists.allegati.filter(a => a.pren === fogliKey()).sort((a, b) => a.t - b.t);
  async function sliceJpegs(src, maxW = 1600, sliceH = 2000) {
    const W = src.width, H = src.height, r = Math.min(1, maxW / W), tw = Math.max(1, Math.round(W * r)), step = Math.max(1, Math.round(sliceH / r)), out = [];
    if (Math.ceil(H / step) > SHEET_MAX) return new Array(SHEET_MAX + 1);   // troppo lungo: non si prepara niente
    for (let y = 0; y < H; y += step) {
      const h = Math.min(step, H - y), cv = document.createElement("canvas");
      cv.width = tw; cv.height = Math.max(1, Math.round(h * r));
      const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(src, 0, y, W, h, 0, 0, cv.width, cv.height);
      out.push(await toJpeg(cv, 2800)); cv.width = cv.height = 0;
    }
    return out;
  }

  // — lettura del file Excel (.xlsx = uno zip di file XML), senza librerie —
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(), files = {};
    let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("zip");
    let p = dv.getUint32(e + 16, true);
    for (let i = 0, n = dv.getUint16(e + 10, true); i < n; i++) {
      const nl = dv.getUint16(p + 28, true), name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      files[name] = { meth: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return async name => {
      const f = files[name]; if (!f) return null;
      const s = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), raw = u8.subarray(s, s + f.size);
      if (f.meth === 0) return td.decode(raw);
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    };
  }
  const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const DAY_RX = new RegExp(`(\\d{1,2})\\s+(${MESI.join("|")})`, "i");
  // { sheets: [{ name, cols, rows: Map(r → { ht, cells: Map(c → [testo, stile]) }), merges, covered, maxc, maxr, days: {data → riga}, colors }] }
  async function readXlsx(buf) {
    const read = await unzip(buf), P = new DOMParser();
    const X = async n => { const t = await read(n); return t ? P.parseFromString(t, "application/xml") : null; };
    const all = (el, n) => el ? [...el.getElementsByTagNameNS("*", n)] : [];
    const kids = (el, n) => el ? [...el.children].filter(c => c.localName === n) : [];
    const kid = (el, n) => kids(el, n)[0] || null;
    const wb = await X("xl/workbook.xml"); if (!wb) throw new Error("xlsx");
    const rels = Object.fromEntries(all(await X("xl/_rels/workbook.xml.rels"), "Relationship").map(r => [r.getAttribute("Id"), r.getAttribute("Target")]));
    // testo di una cella: i pezzi <t> (anche quelli in grassetto, dentro <r>) ma non la lettura fonetica giapponese (<rPh>)
    // che Excel aggiunge sopra i kanji; gli a capo di Windows scritti come _x000D_ tornano caratteri
    const xtext = el => [...kids(el, "t"), ...kids(el, "r").map(r => kid(r, "t"))].filter(Boolean).map(t => t.textContent).join("")
      .replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, "\n");
    const sst = all(await X("xl/sharedStrings.xml"), "si").map(xtext);
    const th = {}; for (const el of all(await X("xl/theme/theme1.xml"), "clrScheme")[0]?.children || []) { const c = el.firstElementChild; th[el.localName] = c && (c.getAttribute("lastClr") || c.getAttribute("val")); }
    const THEME = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"].map((k, i) => th[k] || (i % 2 ? "000000" : "FFFFFF"));
    const IDX = { 8: "000000", 9: "FFFFFF", 10: "FF0000", 11: "00FF00", 12: "0000FF", 13: "FFFF00", 22: "C0C0C0", 23: "808080" };
    const hex = n => Math.round(Math.min(255, Math.max(0, n * 255))).toString(16).padStart(2, "0");
    const color = el => {
      if (!el) return null;
      let rgb = el.getAttribute("rgb")?.slice(-6) || (el.hasAttribute("theme") ? THEME[+el.getAttribute("theme")] : el.hasAttribute("indexed") ? IDX[+el.getAttribute("indexed")] : null);
      if (!rgb) return null;
      const t = +(el.getAttribute("tint") || 0);
      if (t) {   // la sfumatura di Excel: più chiaro (tint > 0) o più scuro (tint < 0) in HSL
        const [r, g, b] = [0, 2, 4].map(i => parseInt(rgb.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        let h = 0, s = 0, l = (mx + mn) / 2; const d = mx - mn;
        if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
        l = t < 0 ? l * (1 + t) : l * (1 - t) + t;
        const q = l < .5 ? l * (1 + s) : l + s - l * s, pp = 2 * l - q;
        const f = k => { k = (k + 1) % 1; return k < 1 / 6 ? pp + (q - pp) * 6 * k : k < .5 ? q : k < 2 / 3 ? pp + (q - pp) * (2 / 3 - k) * 6 : pp; };
        rgb = s ? hex(f(h + 1 / 3)) + hex(f(h)) + hex(f(h - 1 / 3)) : hex(l) + hex(l) + hex(l);
      }
      return "#" + rgb.toLowerCase();
    };
    const st = (await X("xl/styles.xml"))?.documentElement;
    const on = el => !!el && !["0", "false"].includes(el.getAttribute("val"));
    const fonts = kids(kid(st, "fonts"), "font").map(f => ({ b: on(kid(f, "b")), i: on(kid(f, "i")), sz: +(kid(f, "sz")?.getAttribute("val") || 11), c: color(kid(f, "color")) }));
    const fills = kids(kid(st, "fills"), "fill").map(f => { const p = kid(f, "patternFill"); return p && p.getAttribute("patternType") === "solid" ? color(kid(p, "fgColor")) : null; });
    const W = { thin: 1, hair: 1, dotted: 1, dashed: 1, medium: 2, mediumDashed: 2, thick: 3, double: 3 };
    const borders = kids(kid(st, "borders"), "border").map(b => Object.fromEntries(["left", "right", "top", "bottom"].map(s => [s, kid(b, s)]).filter(([, e]) => e?.getAttribute("style")).map(([s, e]) => [s, `${W[e.getAttribute("style")] || 1}px solid ${color(kid(e, "color")) || "#000"}`])));
    const xfs = kids(kid(st, "cellXfs"), "xf").map(x => { const al = kid(x, "alignment"); return { f: fonts[+x.getAttribute("fontId") || 0] || {}, fill: fills[+x.getAttribute("fillId") || 0], bd: borders[+x.getAttribute("borderId") || 0] || {}, nf: +x.getAttribute("numFmtId") || 0, h: al?.getAttribute("horizontal"), v: al?.getAttribute("vertical"), wrap: al?.getAttribute("wrapText") === "1" }; });
    const ref = r => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(r || ""); if (!m) return [0, 0]; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return [n, +m[2]]; };
    // formati dei numeri: orari, date, percentuali, valute (quelli di Excel per numero, quelli scritti a mano dal testo)
    const codes = Object.assign({ 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00" }, Object.fromEntries(all(kid(st, "numFmts"), "numFmt").map(n => [+n.getAttribute("numFmtId"), n.getAttribute("formatCode") || ""])));
    const kind = nf => {
      if ([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58].includes(nf)) return "date";
      if ([18, 19, 20, 21, 32, 33, 45, 46, 47].includes(nf)) return "time";
      if (nf === 9 || nf === 10) return "pct";
      if (/\[[hms]+\]/i.test(codes[nf] || "")) return "time";   // durate come [h]:mm
      const c = (codes[nf] || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "").toLowerCase();
      return /[dy]/.test(c) ? "date" : /[hs]/.test(c) ? "time" : /%/.test(c) ? "pct" : "num";
    };
    const GG = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
    const hhmm = (f, tot) => { const m = Math.round(f * 1440); return String(tot ? Math.floor(m / 60) : Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
    const fmtNum = (f, nf) => {
      const k = kind(nf), fc = codes[nf] || "";
      if (k === "time") return hhmm(f, /\[h/i.test(fc));
      if (k === "date" && f > 0 && f < 2958466) {   // fino al 31/12/9999; fuori, il numero com'è
        const d = new Date(Date.UTC(1899, 11, 30) + Math.round(f * 864e5)), iso = d.toISOString().slice(0, 10), [y, mo, dd] = iso.split("-");
        const c = fc.replace(/"[^"]*"|\[[^\]]*\]/g, "").toLowerCase(), long = /mmmm/.test(c) || nf === 15 || nf === 16;
        let t = long ? `${/dddd/.test(c) ? GG[d.getUTCDay()] + " " : ""}${+dd} ${MESI[+mo - 1]}${/y/.test(c) || nf === 15 ? " " + y : ""}` : `${dd}/${mo}${nf === 16 || (c && !/y/.test(c)) ? "" : "/" + y}`;
        if (nf === 22 || (/h/.test(c) && f % 1)) t += " " + hhmm(f % 1);
        return { t, iso };
      }
      if (k === "pct") return Math.round(f * 100) + "%";
      const dec = /0[.,](0+)/.exec(fc)?.[1].length, n = dec != null || /#,##/.test(fc) ? f.toFixed(dec || 0).replace(".", ",").replace(/^-?\d+/, w => /#,##/.test(fc) ? w.replace(/\B(?=(\d{3})+$)/g, ".") : w) : String(Math.round(f * 100) / 100).replace(".", ",");
      return /€/.test(fc) ? n + " €" : /[¥円]/.test(fc) ? "¥" + n : /\$/.test(fc.replace(/\[\$[^\]]*\]/g, "")) ? "$" + n : n;
    };
    const year = +T.inizio.slice(0, 4), sheets = [];
    for (const s of all(wb, "sheet")) {
      const rid = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || s.getAttribute("r:id"), tgt = rels[rid];
      if (!tgt || (s.getAttribute("state") || "visible") !== "visible") continue;   // nascosto o «molto nascosto»
      const sh = (await X(tgt.startsWith("/") ? tgt.slice(1) : "xl/" + tgt.replace(/^\.\//, "")))?.documentElement; if (!sh) continue;
      const cols = {}; for (const c of all(kid(sh, "cols"), "col")) for (let i = +c.getAttribute("min"); i <= +c.getAttribute("max") && i < 60; i++) cols[i] = c.getAttribute("hidden") === "1" ? 0 : +c.getAttribute("width");
      const merges = new Map(), covered = new Set();
      for (const m of all(sh, "mergeCell")) {
        const [a, b] = (m.getAttribute("ref") || "").split(":"); if (!b) continue; const [c1, r1] = ref(a), [c2, r2] = ref(b);
        if (!c1 || !c2 || c2 < c1 || r2 < r1 || (r2 - r1 + 1) * (c2 - c1 + 1) > 1e5) continue;
        merges.set(r1 + ":" + c1, [r2 - r1 + 1, c2 - c1 + 1]);
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(r + ":" + c);
      }
      const defh = +(kid(sh, "sheetFormatPr")?.getAttribute("defaultRowHeight") || 15), rows = new Map(), days = {}, colors = [];
      let maxc = Math.max(0, ...Object.keys(cols).map(Number)), maxr = 0, rn = 0;
      // giorni del viaggio scritti nel foglio: vince l'intestazione (testo corto come «LUNEDÌ 22 FEBBRAIO» o una cella data)
      // su una nota che nomina la data («prenotare entro il 23 febbraio»); a pari merito la prima riga
      const dayPri = {}, addDay = (d, p) => { if (isoDay(d) && d >= T.inizio && d <= T.fine && (!(d in days) || p < dayPri[d])) { days[d] = rn; dayPri[d] = p; } };
      for (const r of all(kid(sh, "sheetData"), "row")) {
        rn = +r.getAttribute("r") || rn + 1;   // senza numero (alcuni programmi lo omettono): quella dopo
        const cells = new Map(); if (r.getAttribute("hidden") === "1" || rn > 5000) continue;
        let cn = 0;
        for (const c of kids(r, "c")) {
          cn = ref(c.getAttribute("r"))[0] || cn + 1;
          const xf = xfs[+c.getAttribute("s") || 0] || {}, v = kid(c, "v"), t = c.getAttribute("t");
          let txt = "", iso = "";
          if (t === "inlineStr") txt = xtext(kid(c, "is"));
          else if (v) {
            if (t === "s") txt = sst[+v.textContent] ?? "";
            else if (t === "str" || t === "b" || t === "e") txt = v.textContent;
            else if (t === "d") { iso = v.textContent.slice(0, 10); txt = isoDay(iso) ? iso.split("-").reverse().join("/") : v.textContent; }
            else {
              const f = +v.textContent, n = Number.isFinite(f) ? fmtNum(f, xf.nf) : v.textContent;
              if (typeof n === "object") { txt = n.t; iso = n.iso; } else txt = n;
            }
          }
          if (!txt && !xf.fill && !Object.keys(xf.bd || {}).length) continue;
          cells.set(cn, [txt, xf]); maxc = Math.max(maxc, cn);
          if (xf.fill && colors.length < 3 && !colors.includes(xf.fill) && !/^#f{6}$/i.test(xf.fill)) colors.push(xf.fill);
          if (iso) addDay(iso, 0);
          const dm = txt && DAY_RX.exec(txt);
          if (dm) addDay(`${year}-${String(MESI.indexOf(dm[2].toLowerCase()) + 1).padStart(2, "0")}-${dm[1].padStart(2, "0")}`, txt.trim().length > 32 ? 1 : 0);
        }
        rows.set(rn, { ht: r.getAttribute("ht") ? +r.getAttribute("ht") : defh, cells }); if (cells.size) maxr = Math.max(maxr, rn);
      }
      for (const k of merges.keys()) { const [r, c] = k.split(":").map(Number); maxr = Math.max(maxr, r); maxc = Math.max(maxc, c + merges.get(k)[1] - 1); }
      maxc = Math.min(maxc, 40); maxr = Math.min(maxr, 5000);
      sheets.push({ name: s.getAttribute("name") || "Foglio", cols, rows, merges, covered, maxc, maxr, defh, days, colors });
    }
    if (!sheets.length) throw new Error("vuoto");
    return sheets;
  }
  // un foglio come tabella HTML con le misure di Excel (larghezze in caratteri, altezze in punti).
  // Le misure qui sono quelle a zoom 1 (data-w, data-h): il visore le moltiplica per lo zoom in pixel interi, e testo e
  // margini seguono --z. Così il foglio si disegna alla sua misura vera e non rimpicciolito con transform (vedi applyZ)
  function sheetHtml(sh) {
    const cw = []; for (let c = 1; c <= sh.maxc; c++) cw.push(sh.cols[c] === 0 ? 0 : Math.round((sh.cols[c] ?? 8.43) * 7 + 5));
    let h = `<table class="xl"><colgroup>${cw.map(w => `<col data-w="${w}" style="width:${w}px">`).join("")}</colgroup>`;
    for (let r = 1; r <= sh.maxr; r++) {
      const row = sh.rows.get(r) || { ht: sh.defh, cells: new Map() }, day = Object.keys(sh.days).find(d => sh.days[d] === r), ht = (row.ht * 4 / 3).toFixed(1);
      h += `<tr data-h="${ht}" style="height:${ht}px"${day ? ` data-day="${day}"` : ""}>`;
      for (let c = 1; c <= sh.maxc; c++) {
        if (sh.covered.has(r + ":" + c)) continue;
        const [txt, xf] = row.cells.get(c) || ["", null], css = [];
        let mg = sh.merges.get(r + ":" + c); if (mg) mg = [mg[0], Math.min(mg[1], sh.maxc - c + 1)];   // unita oltre l'ultima colonna mostrata
        if (xf) {
          const f = xf.f || {};
          if (f.b) css.push("font-weight:700"); if (f.i) css.push("font-style:italic");
          if (f.sz && f.sz !== 11) css.push(`font-size:calc(var(--z)*${f.sz}pt)`);
          if (f.c && f.c !== "#000000") css.push(`color:${f.c}`);
          if (xf.fill) css.push(`background:${xf.fill}`);
          for (const [s, b] of Object.entries(xf.bd || {})) css.push(`border-${s}:${b}`);
          const al = xf.h || (/^\d\d:\d\d$/.test(txt) ? "right" : "");
          if (al === "center" || al === "centerContinuous") css.push("text-align:center"); else if (al === "right") css.push("text-align:right");
          if (xf.v === "center") css.push("vertical-align:middle"); else if (xf.v === "top") css.push("vertical-align:top");
          if (xf.wrap) css.push("white-space:normal");
        }
        // titolo largo quanto tutto il foglio (es. «LUNEDÌ 22 FEBBRAIO»): a sinistra, se no sul telefono resta fuori dallo schermo
        if (mg && mg[1] >= sh.maxc && txt) css.push("text-align:left;padding-left:calc(var(--z)*10px)");
        h += `<td${mg ? ` rowspan="${mg[0]}" colspan="${mg[1]}"` : ""}${css.length ? ` style="${css.join(";")}"` : ""}>${esc(txt).replace(/\n/g, "<br>")}</td>`;
      }
      h += "</tr>";
    }
    return h + "</table>";
  }
  // nome del foglio da mostrare: «Nara_Osaka» → «Nara · Osaka», «TOKYO» → «Tokyo»
  const sheetLabel = n => String(n).replace(/_/g, " · ").replace(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu, w => w[0] + w.slice(1).toLowerCase()).trim().slice(0, 40) || "Foglio";

  // — Home e scelta del foglio di oggi —
  // una voce per foglio: { a, sh (indice del foglio nel file Excel, -1 per un'immagine), nome, d (date), c (colori) }
  // (un file Excel senza l'elenco dei fogli, arrivato rovinato: un pulsante solo, col nome del file)
  const fogliVoci = () => fogli().flatMap(a => a.xlsx && a.fogli?.length ? a.fogli.map((f, sh) => ({ a, sh, nome: sheetLabel(f.n), d: f.d || [], c: f.c || [] })) : [{ a, sh: a.xlsx ? 0 : -1, nome: a.nome, d: [], c: [] }]);
  const fmtShort = d => fmtDay(d, { day: "numeric", month: "short" });
  const vGiorni = v => { const d = [...v.d].sort(); return d.length ? (d.length === 1 ? fmtShort(d[0]) : `${fmtShort(d[0])} – ${fmtShort(d[d.length - 1])}`) : v.a.dal && v.a.al ? (v.a.dal === v.a.al ? fmtShort(v.a.dal) : `${fmtShort(v.a.dal)} – ${fmtShort(v.a.al)}`) : ""; };
  // foglio di oggi (solo in viaggio): quello con la data di oggi scritta dentro, se no quello con il nome della zona di oggi
  function voceOggi(vs) {
    const today = todayJP(); if (today < T.inizio || today > T.fine) return null;
    const z = dayZone(today), words = z && z !== "altre" ? zona[z].nome.toLowerCase().split(/[^a-zà-ÿ]+/).filter(w => w.length >= 4 && w !== "vicino") : [];
    return vs.find(v => v.d.includes(today)) || vs.find(v => v.a.dal && v.a.al && v.a.dal <= today && today <= v.a.al)
      || vs.find(v => words.some(w => v.nome.toLowerCase().includes(w))) || null;
  }
  const xlThumb = c => `<span class="fth xlth" style="--c1:${c[0] || "#c00000"};--c2:${c[1] || c[0] || "#ff0000"};--c3:${c[2] || "#fbe2d6"}"></span>`;
  function fogliRow() {
    if (!myFogli()) return "";
    const vs = fogliVoci();
    if (!vs.length) return `<a class="card row fogli-new" href="#utility/fogli"><span class="ic">${icon("FileText")}</span><div class="grow"><b>I tuoi fogli Excel</b><div class="muted small">Carica il file e lo apri con un tocco, anche offline</div></div>${icon("ChevronRight")}</a>`;
    const oggi = voceOggi(vs), list = oggi ? [oggi, ...vs.filter(v => v !== oggi)] : vs;
    return `<div class="fogli-h"><div class="section-h"><h3>I miei fogli</h3><a class="small" href="#utility/fogli">Gestisci</a></div>
      <div class="hscroll">${list.map(v => `<button class="foglio${v === oggi ? " on" : ""}" data-foglio="${v.a.id}" data-sh="${v.sh}">${v.sh >= 0 ? xlThumb(v.c) : `<span class="fth" data-dth="${v.a.id}">${icon("FileText")}</span>`}<b>${esc(v.nome)}</b><small>${v === oggi ? "Oggi" : esc(vGiorni(v)) || "&nbsp;"}</small></button>`).join("")}</div></div>`;
  }

  // — visore: il foglio a schermo intero, zoom con due dita o doppio tocco, linguette dei fogli come in Excel —
  const xlCache = new Map();   // id → fogli già letti (il file si legge una volta sola finché l'app è aperta)
  const fogliPos = LS.get("fogliPos", {});
  let closeFoglio = null;   // il visore aperto: si chiude anche se cambia la pagina (indietro di Safari, un link)
  async function openFoglio(a, shIdx = 0) {
    if (docOpening || $(".fviewer, .viewer")) return;
    docOpening = true; let waitShown = false;
    const wait = setTimeout(() => { waitShown = true; toast("Scarico il foglio…"); }, 500), urls = [];
    let sheets = null, bytes = null;
    const missing = () => toast(navigator.onLine ? "Foglio non ancora caricato: arriva da solo appena il telefono dove l'hai aggiunto apre l'app con la rete" : "Foglio non ancora scaricato su questo telefono: serve la rete una volta");
    try {
      if (a.xlsx) {
        const b = await docBlob(a, 0).catch(() => null); if (!b) return missing();
        bytes = await b.arrayBuffer();
        sheets = xlCache.get(a.id) || await readXlsx(bytes).catch(err => { console.warn("Excel:", err); return null; });
        if (!sheets) return toast("Non riesco a leggere questo file Excel");
        xlCache.set(a.id, sheets);
      } else for (let k = 0; k < a.pagine; k++) {
        const u = await docURL(a, k);
        if (!u) { urls.forEach(URL.revokeObjectURL); return missing(); }
        urls.push(u);
      }
    } finally { clearTimeout(wait); docOpening = false; if (waitShown) $("#toast").hidden = true; }
    buzz();
    const share = a.xlsx && navigator.canShare?.({ files: [new File([new Uint8Array(1)], "x.xlsx", { type: XLSX_TYPE })] });
    const v = document.createElement("div"); v.className = "fviewer";
    v.innerHTML = `<div class="fv-bar"><button class="fv-btn fv-x" aria-label="Chiudi">${icon("X")}</button><b>${esc(a.nome)}</b>
      ${a.xlsx ? `<button class="btn small primary fv-xl">${share ? "Apri in Excel" : `${icon("Download")} Scarica`}</button>` : ""}</div>
      <div class="fv-sc"><div class="fv-in${a.xlsx ? " xlin" : ""}"></div></div>
      ${sheets && sheets.length > 1 ? `<div class="fv-tabs">${sheets.map((s, i) => `<button data-tab-sh="${i}">${esc(sheetLabel(s.name))}</button>`).join("")}</div>` : ""}`;
    document.body.appendChild(v);
    const sc = $(".fv-sc", v), inn = $(".fv-in", v);
    let z = 1, zMin = 1, zMax = 4, cur = 0, posKey = a.id;
    // foglio Excel: la tabella si disegna alla misura dello zoom, con colonne e righe in pixel interi e testo e margini
    // che seguono --z. Prima restava alla misura di Excel rimpicciolita con transform: scale(0,72): sul telefono,
    // scorrendo, tra i riquadri del disegno comparivano righe bianche, e ogni pezzo nuovo era più lento da disegnare.
    // Non con la proprietà CSS zoom: Safari, cambiandola, la applicava due volte (tabella e testo 2,5 volte più grandi
    // del dovuto) e lo zoom saltava
    const applyZ = () => {
      if (!a.xlsx) { inn.style.width = z * 100 + "%"; return; }
      const t = $("table", inn); t.style.setProperty("--z", z);
      for (const c of t.querySelectorAll("col")) c.style.width = Math.round(c.dataset.w * z) + "px";
      for (const r of t.rows) r.style.height = Math.round(r.dataset.h * z) + "px";
    };
    // Zoom. Durante il gesto il foglio si ingrandisce con una trasformazione (fluida: la tabella non si ricalcola a ogni
    // movimento) e lo scorrimento è fermo; alla fine si applica lo zoom vero una volta sola, con lo scorrimento che lascia
    // tutto dov'era. Prima lo zoom vero cambiava a ogni movimento: lento, e vicino ai bordi il punto scivolava via.
    // gest: z0 = zoom all'inizio, (px, py) = punto del foglio sotto le dita, (fx, fy) = dove stava nel riquadro,
    // s = ingrandimento del gesto, (mx, my) = dove sta adesso quel punto (tenuto in modo che il foglio non esca dai bordi)
    let gest = null;
    const clampZ = n => Math.min(zMax, Math.max(zMin, n));
    const startGest = (fx, fy) => {
      gest = { z0: z, sl: sc.scrollLeft, st: sc.scrollTop, px: sc.scrollLeft + fx, py: sc.scrollTop + fy, fx, fy, s: 1, mx: fx, my: fy, W: sc.scrollWidth, H: sc.scrollHeight, iw: inn.offsetWidth || 1 };
      inn.style.transformOrigin = `${gest.px}px ${gest.py}px`; inn.style.willChange = "transform";
      // will-change solo durante il gesto: se restasse, iOS terrebbe il disegno fatto durante il gesto (rimpicciolito il
      // foglio, il testo restava sfocato anche dopo)
      // foglio Excel: la riga sotto le dita e il punto dentro di lei (a zoom basso l'altezza delle righe la decide il
      // testo, e il foglio non cresce in modo uniforme: si tiene ferma la riga, non la proporzione di tutto il foglio)
      if (a.xlsx) {
        const rows = $("table", inn).rows; let lo = 0, hi = rows.length - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rows[m].offsetTop <= gest.py) lo = m; else hi = m - 1; }
        const r = rows[lo]; if (r) { gest.ri = lo; gest.rf = (gest.py - r.offsetTop) / (r.offsetHeight || 1); }
      }
    };
    const moveGest = (s, mx, my) => {
      const g = gest; g.s = clampZ(g.z0 * s) / g.z0;
      const vw = sc.clientWidth, vh = sc.clientHeight, W = g.W * g.s, H = g.H * g.s;
      const ox = Math.min(0, Math.max(Math.min(0, vw - W), mx - g.px * g.s)), oy = Math.min(0, Math.max(Math.min(0, vh - H), my - g.py * g.s));
      g.mx = ox + g.px * g.s; g.my = oy + g.py * g.s;
      inn.style.transform = `translate(${g.mx - g.fx}px, ${g.my - g.fy}px) scale(${g.s})`;
    };
    const endGest = () => {
      const g = gest; if (!g) return; gest = null;
      inn.style.transition = inn.style.transform = inn.style.willChange = "";
      z = g.z0 * g.s; applyZ();
      // foglio Excel: la misura nuova non è esattamente s volte quella di prima (pixel interi, bordi sottili che restano
      // sottili): il punto sotto le dita si tiene con la misura vera
      const kx = a.xlsx ? inn.offsetWidth / g.iw : g.s, r = g.ri != null && $("table", inn)?.rows[g.ri];
      sc.scrollLeft = g.px * kx - g.mx;
      sc.scrollTop = (r ? r.offsetTop + g.rf * r.offsetHeight : g.py * g.s) - g.my;
    };
    // finché ci sono due dita lo scorrimento resta fermo (anche quello per inerzia). Non con overflow: hidden: Safari,
    // rimettendolo, ignorava la posizione nuova e il foglio tornava al bordo sinistro
    // Lo stesso subito dopo il cambio di foglio: l'inerzia del foglio di prima, su iPhone, continuava a far scorrere quello
    // nuovo (si apriva più in basso del dovuto). hold: la posizione da tenere finché lo scorrimento non si ferma
    let hold = null;
    sc.addEventListener("scroll", () => {
      const now = Date.now();
      if (hold && now > hold.until) hold = null;
      const h = gest ? { l: gest.sl, t: gest.st } : hold;
      if (h && (sc.scrollLeft !== h.l || sc.scrollTop !== h.t)) { sc.scrollLeft = h.l; sc.scrollTop = h.t; if (hold) hold.until = Math.min(hold.max, now + 150); }
    }, { passive: true });
    // doppio tocco: stesso meccanismo, animato
    const zoomTo = (nz, fx, fy) => {
      if (gest) return;
      startGest(fx, fy); inn.style.transition = "transform .22s cubic-bezier(.32, .72, 0, 1)";
      moveGest(clampZ(nz) / z, fx, fy); setTimeout(endGest, 230);
    };
    const savePos = () => { if (sc.scrollHeight) fogliPos[posKey] = Math.round(sc.scrollTop / sc.scrollHeight * 1e4) / 1e4; };
    // un foglio Excel: si apre largo quanto lo schermo, sul giorno di oggi se c'è (se no dove l'avevi lasciato)
    const showSheet = i => {
      if (cur !== i || !inn.firstChild) savePos();
      cur = i; posKey = a.id + ":" + i;
      const s = sheets[i]; inn.innerHTML = sheetHtml(s);
      // a zoom 1 (misure di Excel): bordi a parte, la larghezza cresce con lo zoom; rimpicciolito al massimo sta nello schermo
      const t = $("table", inn), natW = t.offsetWidth || 1, colW = [...t.querySelectorAll("col")].reduce((n, c) => n + +c.dataset.w, 0) || natW;
      zMin = Math.min(1, Math.max(.05, (sc.clientWidth - 2 - (natW - colW)) / colW)); zMax = Math.max(2.5, zMin * 6); z = Math.max(zMin, Math.min(.72, zMax)); applyZ();   // leggibile come Excel sul telefono; con due dita si vede tutto
      $$("[data-tab-sh]", v).forEach(b => b.classList.toggle("on", +b.dataset.tabSh === i));
      $(`[data-tab-sh="${i}"]`, v)?.scrollIntoView({ inline: "nearest", block: "nearest" });
      const today = todayJP(), row = today in s.days && $(`tr[data-day="${today}"]`, inn);
      sc.scrollLeft = 0;
      sc.scrollTop = row ? row.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop : (fogliPos[posKey] || 0) * sc.scrollHeight;
      const now = Date.now(); hold = { l: sc.scrollLeft, t: sc.scrollTop, until: now + 150, max: now + 1200 };
      LS.set("fogliPos", fogliPos);
    };
    if (a.xlsx) showSheet(Math.min(Math.max(0, shIdx), sheets.length - 1));
    else {
      inn.innerHTML = urls.map(u => `<img src="${u}" alt="" draggable="false">`).join("");
      const pos = fogliPos[posKey];
      if (pos > 0) Promise.all($$("img", inn).map(i => i.decode().catch(() => {}))).then(() => { sc.scrollTop = pos * sc.scrollHeight; });
    }
    $$("[data-tab-sh]", v).forEach(b => b.onclick = () => { buzz(); showSheet(+b.dataset.tabSh); });
    const rel = (x, y) => { const r = sc.getBoundingClientRect(); return [x - r.left, y - r.top]; };
    let pinchD = 0, lastTap = 0, tap0 = null;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    const mid = t => rel((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    // Il movimento delle dita si ascolta senza bloccare lo scorrimento (passive). Quello che blocca serve solo durante
    // le due dita e si aggiunge solo allora: prima c'era sempre, e iOS a ogni scorrimento aspettava il codice prima di
    // muovere il foglio (poco pronto, soprattutto mentre disegnava)
    const pinchMove = e => {
      if (!pinchD) return;
      if (e.cancelable) e.preventDefault();
      if (e.touches.length === 2) moveGest(dist(e.touches) / pinchD, ...mid(e.touches));
    };
    sc.addEventListener("touchstart", e => {
      const t = e.touches; hold = null;   // il dito ha di nuovo il foglio
      if (t.length === 2 && !gest) { pinchD = dist(t); startGest(...mid(t)); tap0 = null; sc.addEventListener("touchmove", pinchMove, { passive: false }); return; }
      tap0 = t.length === 1 && !gest ? { x: t[0].clientX, y: t[0].clientY, t: Date.now() } : null;
    }, { passive: true });
    sc.addEventListener("touchmove", e => {
      const t = e.touches;
      if (tap0 && t.length === 1 && Math.hypot(t[0].clientX - tap0.x, t[0].clientY - tap0.y) > 8) tap0 = null;
    }, { passive: true });
    const dbl = (x, y) => zoomTo(z > zMin * 1.2 ? zMin : a.xlsx ? Math.max(zMin, Math.min(.72, zMax)) : 2.5, ...rel(x, y));
    const pinchEnd = e => { if (pinchD && e.touches.length < 2) { pinchD = 0; sc.removeEventListener("touchmove", pinchMove); endGest(); } };
    sc.addEventListener("touchcancel", pinchEnd);
    sc.addEventListener("touchend", e => {
      if (pinchD) return pinchEnd(e);
      if (e.touches.length || !tap0 || Date.now() - tap0.t > 300) return;
      const now = Date.now();
      if (now - lastTap < 300) { dbl(tap0.x, tap0.y); lastTap = 0; } else lastTap = now;
      tap0 = null;
    });
    sc.addEventListener("dblclick", e => dbl(e.clientX, e.clientY));   // sul computer
    // «Apri in Excel»: il file vero, dal foglio di condivisione di iPhone (lì si sceglie Excel o Numbers); sul computer si scarica
    $(".fv-xl", v)?.addEventListener("click", async () => {
      const file = new File([bytes], (a.nome || "Itinerario").replace(/[\\/:*?"<>|]+/g, " ").trim() + ".xlsx", { type: XLSX_TYPE });
      if (share) { try { await navigator.share({ files: [file] }); } catch {} return; }
      const u = URL.createObjectURL(file), l = document.createElement("a"); l.href = u; l.download = file.name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1e4);
    });
    // indietro dal bordo sinistro (nell'app dalla schermata Home non c'è quello di Safari): il foglio segue il dito e si chiude.
    // Prima lo scorrimento dal bordo cambiava la pagina sotto e il foglio restava aperto sopra
    let edge = null;
    v.addEventListener("touchstart", e => {
      const t = e.touches[0];
      if (edge?.on) v.style.transform = "";
      edge = e.touches.length === 1 && t.clientX < 24 && !gest ? { x: t.clientX, y: t.clientY, dx: 0, on: null, t: performance.now() } : null;
      if (edge) v.addEventListener("touchmove", edgeMove, { passive: false });   // solo per questo gesto, come le due dita
    }, { passive: true });
    function edgeMove(e) {
      if (!edge) return;
      if (e.touches.length !== 1) { if (edge.on) v.style.transform = ""; edge = null; return; }
      const t = e.touches[0], mx = t.clientX - edge.x, my = t.clientY - edge.y;
      if (edge.on === null && (Math.abs(mx) > 6 || Math.abs(my) > 6)) { edge.on = mx > Math.abs(my); if (!edge.on) { edge = null; return; } }
      if (!edge.on) return;
      if (e.cancelable) e.preventDefault();
      edge.dx = Math.max(0, mx); v.style.transition = "none"; v.style.transform = `translateX(${edge.dx}px)`;
    }
    const edgeEnd = () => {
      v.removeEventListener("touchmove", edgeMove);
      const g = edge; edge = null; if (!g?.on) return;
      const fast = g.dx > 30 && g.dx / (performance.now() - g.t) > .5;
      v.style.transition = "transform .2s cubic-bezier(.32, .72, 0, 1), opacity .2s";
      if (g.dx > innerWidth * .35 || fast) { v.style.transform = `translateX(${innerWidth}px)`; buzz(); close(); } else v.style.transform = "";
    };
    v.addEventListener("touchend", edgeEnd); v.addEventListener("touchcancel", edgeEnd);
    // la posizione si salva anche quando l'app va in secondo piano: chiusa da iOS col foglio aperto, riapre lì
    const persist = () => { savePos(); LS.set("fogliPos", fogliPos); };
    const onHide = () => { if (document.hidden) persist(); };
    document.addEventListener("visibilitychange", onHide);
    const close = () => {
      if (v.classList.contains("out")) return;
      endGest(); savePos();
      for (const k of Object.keys(fogliPos)) if (!lists.allegati.some(x => x.id === k.split(":")[0])) delete fogliPos[k];
      LS.set("fogliPos", fogliPos);
      v.classList.add("out"); document.removeEventListener("keydown", key); document.removeEventListener("visibilitychange", onHide); dropLayer(layer);
      if (closeFoglio === close) closeFoglio = null;
      setTimeout(() => { v.remove(); urls.forEach(URL.revokeObjectURL); }, 200);
    };
    const layer = () => close();
    pushLayer(layer); closeFoglio = close;
    const key = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    $(".fv-x", v).onclick = close;
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-foglio]"); if (!b) return;
    e.preventDefault();
    const a = lists.allegati.find(x => x.id === b.dataset.foglio);
    if (!a) return toast("Foglio eliminato intanto");
    openFoglio(a, +b.dataset.sh || 0);
  });

  // — aggiungere un file: Excel (.xlsx) com'è, PDF e foto come immagini —
  async function addFoglio(file, step) {
    const isX = /\.xlsx$/i.test(file.name) || file.type === XLSX_TYPE;
    if (!isX) {
      if (/\.(xls|numbers|ods|csv)$/i.test(file.name)) return { err: "si legge solo il formato .xlsx: in Excel «Salva con nome» → .xlsx" };
      if (!/\.(pdf|jpe?g|png|heic|heif|webp|gif)$/i.test(file.name) && file.type !== "application/pdf" && !file.type.startsWith("image/")) return { err: "si caricano file Excel (.xlsx), PDF o foto" };
      return addDoc(fogliKey(), file, step, () => true, true);
    }
    if (file.size > XLSX_MAX) return { err: "il file è troppo grande (massimo 900 KB)" };
    step("Leggo il file Excel…");
    const buf = await file.arrayBuffer();
    let sheets; try { sheets = await readXlsx(buf); } catch (err) { console.warn("Excel:", err); return { err: "non riesco a leggere questo file Excel" }; }
    const id = uid(), c = await caches.open(DOCS);
    docPrep.add(id);
    try { await c.put(docKey(id, 0), new Response(new Blob([buf], { type: XLSX_TYPE }), { headers: { "Content-Type": XLSX_TYPE } })); } finally { docPrep.delete(id); }
    xlCache.set(id, sheets);
    const a = putItem("allegati", { id, pren: fogliKey(), nome: docName(file.name), pagine: 1, xlsx: 1, t: Date.now(),
      fogli: sheets.slice(0, 20).map(s => ({ n: s.name.slice(0, 40), d: Object.keys(s.days).slice(0, 40), c: s.colors })) });
    docUp[a.id] = 1; LS.set("docUp", docUp); uploadDocs();
    keepData();
    return { a };
  }

  // Utility › I miei fogli: aggiungere, rinominare, sostituire, eliminare
  function renderFogli(back) {
    // primo avvio da un link a I miei fogli: si aspetta di sapere chi sei (dopo «Chi sei?» la pagina si ridisegna)
    if (!myFogli()) { if (me) return go("#utility"); view.innerHTML = `${back}<h2>I miei fogli</h2><p class="lead">Scegli chi sei per vedere i tuoi fogli.</p>`; return; }
    const fs = fogli(), dayOpt = (sel, empty) => `<option value="">${empty}</option>` + DAYS.map(d => `<option value="${d}"${d === sel ? " selected" : ""}>${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}</option>`).join("");
    view.innerHTML = `${back}<h2>I miei fogli</h2><p class="lead">I tuoi itinerari fatti in Excel, sempre a un tocco dalla Home, anche senza rete. Li vedi solo tu.</p>
      <div class="card">
        <button class="btn primary" id="f-add" style="width:100%">${icon("Plus")} Carica un file Excel</button>
        <input type="file" id="f-file" accept=".xlsx,${XLSX_TYPE},application/pdf" hidden>
        <p class="muted small" style="margin:10px 0 0">Scegli il file <b>.xlsx</b> da File (iCloud, OneDrive o un allegato salvato in File). Ogni foglio del file diventa un pulsante in Home e si apre sul giorno di oggi. Quando cambi il file, caricalo di nuovo con «Sostituisci».</p>
      </div>
      ${fs.map(a => `<div class="card fedit" data-fid="${a.id}">
        <div class="row"><button class="foglio mini" data-foglio="${a.id}" data-sh="0" aria-label="Apri ${esc(a.nome)}">${a.xlsx ? xlThumb(a.fogli?.[0]?.c || []) : `<span class="fth" data-dth="${a.id}">${icon("FileText")}</span>`}</button>
          <div class="grow"><label class="small muted" for="fn-${a.id}">Nome</label><input id="fn-${a.id}" data-f="nome" value="${esc(a.nome)}" maxlength="60" autocomplete="off"></div></div>
        ${a.xlsx ? `<p class="small muted fsheets">${!a.fogli?.length ? "File Excel" : `${a.fogli.length === 1 ? "1 foglio" : a.fogli.length + " fogli"}: ${a.fogli.map(f => esc(sheetLabel(f.n))).join(", ")}`}</p>`
          : `<div class="fdays"><div><label class="small muted">Dal</label><select data-f="dal">${dayOpt(a.dal, "—")}</select></div><div><label class="small muted">Al</label><select data-f="al">${dayOpt(a.al, "—")}</select></div></div>`}
        <div class="row fbtns"><button class="btn small" data-fopen="${a.id}">${icon("FileText")} Apri</button><button class="btn small" data-frep="${a.id}">${icon("RotateCcw")} Sostituisci</button><button class="btn small ghost fdel" data-fdel="${a.id}" aria-label="Elimina">${icon("Trash2")}</button></div>
      </div>`).join("")}`;
    const file = $("#f-file"); let replacing = null;
    const add = async files => {
      const btn = $("#f-add"), errs = []; let ok = 0;
      btn.disabled = true;
      for (const f of files) {
        const r = await addFoglio(f, t => { btn.textContent = t; });
        if (r.err) { errs.push(`${f.name}: ${r.err}`); continue; }
        if (!r.a) continue;
        ok++;
        if (replacing) {   // stesso nome e stesso posto del file vecchio, che poi si toglie
          const old = lists.allegati.find(x => x.id === replacing);
          if (old) {
            putItem("allegati", { ...r.a, nome: old.nome, t: old.t, ...(old.dal && !r.a.xlsx ? { dal: old.dal, al: old.al } : {}) });
            for (const k of Object.keys(fogliPos)) if (k.split(":")[0] === old.id) { fogliPos[r.a.id + k.slice(old.id.length)] = fogliPos[k]; delete fogliPos[k]; }
            LS.set("fogliPos", fogliPos); xlCache.delete(old.id); delDoc(old);
          }
          replacing = null;
        }
      }
      toast(errs.length ? (ok ? `${ok === 1 ? "1 file caricato" : ok + " file caricati"} · ` : "") + errs.join(" · ") : ok > 1 ? `${ok} file caricati ✓` : "Foglio pronto ✓");
      rerender();
    };
    $("#f-add").onclick = () => { replacing = null; file.click(); };   // un file alla volta: su iPhone basta toccarlo, senza «Apri»
    file.onchange = () => { const fl = [...file.files]; file.value = ""; if (fl.length) add(replacing ? fl.slice(0, 1) : fl); };
    $$(".fedit", view).forEach(card => {
      const id = card.dataset.fid;
      const save = () => {
        const a = lists.allegati.find(x => x.id === id); if (!a) return;
        const val = k => $(`[data-f="${k}"]`, card)?.value.trim() || "";
        let dal = val("dal"), al = val("al");
        if (dal && !al) al = dal; if (al && !dal) dal = al; if (dal > al) [dal, al] = [al, dal];
        const { dal: _d, al: _a, ...rest } = a;
        const next = { ...rest, nome: cut60(val("nome")) || a.nome, ...(dal ? { dal, al } : {}) };   // vuoto: resta il nome di prima
        $(`[data-f="nome"]`, card).value = next.nome;
        if (sig(next) === sig({ ...a, w: next.w, by: next.by })) return;
        putItem("allegati", next);
        if (!a.xlsx) { $(`[data-f="dal"]`, card).value = dal; $(`[data-f="al"]`, card).value = al; }
      };
      $$("[data-f]", card).forEach(i => i.onchange = save);
      $("[data-fopen]", card).onclick = () => { const a = lists.allegati.find(x => x.id === id); if (a) openFoglio(a, 0); };
      $("[data-frep]", card).onclick = () => { replacing = id; file.click(); };
      $("[data-fdel]", card).onclick = async () => {
        const a = lists.allegati.find(x => x.id === id); if (!a) return;
        if (!(await ask({ title: "Eliminare il foglio?", text: `«${a.nome}» sparisce dall'app. Il file originale resta com'è.`, ok: "Elimina", danger: true }))) return;
        xlCache.delete(a.id); delDoc(a); rerender();
      };
    });
  }

  // ——— PRENOTAZIONI (hotel, voli, treni, biglietti) ———
  const PTYPE = {
    hotel: ["BedDouble", "#2e6fb0", "Hotel"], volo: ["Plane", "#7b4fa0", "Volo"], treno: ["TrainFront", "#1f9488", "Treno"],
    biglietto: ["Ticket", "#d4442f", "Biglietto"], altro: ["Bookmark", "#6b5a45", "Altro"],
  };
  // notti da coprire con un hotel: tutte tranne l'ultima, e tranne quelle passate in aereo
  // (un volo che parte un giorno e arriva il giorno dopo, es. Roma → Tokyo)
  const inFlight = d => lists.prenotazioni.some(p => p.tipo === "volo" && p.dal && p.al && p.dal <= d && d < p.al);
  const nights = () => DAYS.slice(0, -1).filter(d => !inFlight(d));
  const flightOn = d => lists.prenotazioni.find(p => p.tipo === "volo" && (p.dal === d || p.al === d));
  const landsOn = d => lists.prenotazioni.find(p => p.tipo === "volo" && p.al === d && p.dal !== d);   // si arriva oggi (partiti ieri)
  // per le prenotazioni (voli soprattutto) si possono scegliere anche 3 giorni prima e dopo il viaggio
  const BOOK_DAYS = (() => { const out = [], a = new Date(T.inizio + "T00:00:00Z"), b = new Date(T.fine + "T00:00:00Z"); a.setUTCDate(a.getUTCDate() - 3); b.setUTCDate(b.getUTCDate() + 3); for (const d = a; d <= b; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; })();   // l'ultimo giorno si parte
  // hotel della notte: con due hotel sovrapposti vale quello in cui si è entrati per ultimo (check-in più recente),
  // così Oggi, Giorni, meteo e i pallini mostrano lo stesso su tutti i telefoni, qualunque sia l'ordine della lista
  const okHotel = p => p.tipo === "hotel" && p.dal && p.al > p.dal;
  const hotelsFor = d => lists.prenotazioni.filter(p => okHotel(p) && p.dal <= d && d < p.al).sort((a, b) => b.dal.localeCompare(a.dal) || (a.id < b.id ? -1 : 1));
  const hotelFor = d => hotelsFor(d)[0];
  const checkoutsOn = d => lists.prenotazioni.filter(p => okHotel(p) && p.al === d);
  const bookingsOn = d => lists.prenotazioni.filter(p => p.dal === d && p.tipo !== "hotel").sort((a, b) => (a.ora || "99").localeCompare(b.ora || "99"));
  const nightsOf = p => p.dal && p.al > p.dal ? Math.round((new Date(p.al + "T00:00:00Z") - new Date(p.dal + "T00:00:00Z")) / 864e5) : 0;   // date invertite (versione vecchia): 0, come le notti coperte
  // link della prenotazione: solo pagine web ("www.booking.com/…" scritto senza https diventa https://…); niente javascript: o altro
  const webLink = s => { s = String(s || "").trim(); return /^https?:\/\/\S+$/i.test(s) ? s : /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(s) ? "https://" + s : ""; };
  const addrQ = p => p.jp || p.indirizzo || p.titolo;
  const gmTo = s => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s)}&travelmode=transit`;
  const showTaxi = p => showBig(p.jp || p.indirizzo || p.titolo, `${esc(p.titolo)}<br><span class="jp" style="font-size:1.2rem;color:var(--ink)">ここに行ってください</span><br><small>"Mi porti qui, per favore"</small>`);
  // costo di una prenotazione: vive in una spesa collegata (pren: id), così entra da sola nel "chi deve a chi"
  const PCAT = { hotel: "alloggio", volo: "trasporti", treno: "trasporti", biglietto: "attivita", altro: "altro" };
  const PAGAM = { saldato: ["Saldato", "Saldato", "ok"], acconto: ["Acconto", "Solo acconto", "warn"], loco: ["Sul posto", "Da pagare sul posto", "ghost"] };   // [pulsante, etichetta, stile]
  const spesaOf = id => lists.spese.find(s => s.pren === id && !s.del);
  // la spesa collegata va nel cestino (prenotazione eliminata o costo tolto); torna indietro con l'"Annulla"
  // tutti i costi collegati, anche se per sbaglio sono più d'uno (due telefoni offline nello stesso momento)
  function trashPrenSpesa(id) {
    const all = lists.spese.filter(s => s.pren === id && !s.del); if (!all.length) return null;
    const out = { gone: [], n: [] };
    for (const cur of all) {
      const gone = putItem("spese", { ...cur, da: cur.da || cur.by || "?", del: { by: me || "?", t: Date.now() }, storia: conStoria(cur, "del") });
      out.gone.push(gone); if (hurtsOthers(cur, gone)) out.n.push(notifyOthers("spesa-del", gone, { wait: 5500 }));
    }
    return out;
  }
  // "Annulla": si toglie solo l'eliminazione, partendo da com'è adesso (una modifica fatta intanto nel cestino resta)
  function untrashPrenSpesa(out) {
    out.n.forEach(unNotify);
    for (const g of out.gone) {
      const now = lists.spese.find(x => x.id === g.id), d = g.storia.at(-1);
      if (now?.del?.t !== g.del.t) continue;   // intanto ripristinata (o eliminata di nuovo) da un altro
      const { del, ...rest } = now; putItem("spese", { ...rest, storia: (now.storia || []).filter(x => !(x.a === "del" && x.t === d.t && x.by === d.by)) });
    }
  }
  const needCodeBox = what =>`<div class="card"><b>${icon("KeyRound")} Serve il codice del viaggio</b><p class="small muted">${what} sono condivise tra voi quattro e protette dal codice.</p><button class="btn primary small" id="needcode">Inserisci il codice</button></div>`;

  function pcard(p) {
    const [ic, col, tn] = PTYPE[p.tipo] || PTYPE.altro;
    const when = p.tipo === "hotel"
      ? (nightsOf(p) ? `${short(p.dal)} → ${short(p.al)} · ${nightsOf(p)} ${nightsOf(p) === 1 ? "notte" : "notti"}` : p.dal && p.al ? `${short(p.dal)} → ${short(p.al)} · controlla le date` : "date da definire") + (p.ora ? ` · check-in ${esc(p.ora)}` : "")
      : `${p.dal ? fmtDay(p.dal, { weekday: "short", day: "numeric", month: "short" }) : "data da definire"}${p.ora ? " · " + esc(p.ora) : ""}`
        + (p.tipo === "volo" && (p.al || p.oraA) ? ` → arrivo ${p.al && p.al !== p.dal ? fmtDay(p.al, { weekday: "short", day: "numeric", month: "short" }) + " " : ""}${p.oraA ? esc(p.oraA) : ""}` : "");
    const route = p.da || p.a ? `<div class="small">${esc(p.da || "?")} → ${esc(p.a || "?")}</div>` : "";
    const sp = spesaOf(p.id), per = sp?.perChi?.length ? sp.perChi : T.viaggiatori, pg = PAGAM[p.pagam];
    const stato = pg ? `<span class="pill ${pg[2]} pstato">${pg[1]}</span>` : "";
    const cost = sp ? `<div class="pcost"><b>${spImp(sp)}</b><span class="small muted">${esc(sp.pagatoDa)} ha pagato${per.length > 1 ? ` · <b>${eurF(sp.eur / per.length)}</b> a testa${per.length < T.viaggiatori.length ? ` (${esc(splitLabel(per))})` : ""}` : ` per ${esc(per[0])}`}</span></div>` : "";
    return `<div class="card pcard${p.id === freshId ? " fresh" : ""}" data-pren="${p.id}">
      <div class="row"><span class="pic" style="--c:${col}">${icon(ic)}</span>
        <div class="grow"><b>${esc(p.titolo || tn)}</b><div class="muted small">${when}</div>${stato}${route}${p.indirizzo || p.jp ? `<div class="small muted">${esc(p.indirizzo || p.jp)}</div>` : ""}</div></div>
      ${p.codice ? `<div class="small" style="margin-top:8px">${icon("KeyRound")} Codice: <b class="copiabile">${esc(p.codice)}</b></div>` : ""}
      ${cost}
      ${docsOf(p.id).length ? `<div class="docs">${docsOf(p.id).map(docBtn).join("")}</div>` : ""}
      ${p.note ? `<div class="small muted" style="margin-top:4px">${esc(p.note)}</div>` : ""}
      <div class="btns">
        ${p.tipo === "hotel" ? `<a class="btn small primary" href="${gmTo(addrQ(p))}" target="_blank" rel="noopener">${icon("Navigation")} Portami</a><button class="btn small" data-taxi="${p.id}">${icon("CarTaxiFront")} Al tassista</button>` : ""}
        ${webLink(p.link) ? `<a class="btn small" href="${esc(webLink(p.link))}" target="_blank" rel="noopener">${icon("Link")} Apri</a>` : ""}
      </div>
    </div>`;
  }
  function bindPcards(root = view) {
    $$("[data-taxi]", root).forEach(b => b.onclick = e => { e.stopPropagation(); showTaxi(lists.prenotazioni.find(x => x.id === b.dataset.taxi)); });
    $$("[data-pren]", root).forEach(c => c.onclick = e => { if (!e.target.closest("a, button")) editPren(lists.prenotazioni.find(x => x.id === c.dataset.pren)); });
    $("#needcode", root)?.addEventListener("click", () => askWho(true));
  }

  // filtro per tipo: dall'indirizzo (#utility/prenotazioni/volo, es. "Voli" in Oggi) oppure dai chip in cima;
  // il chip scelto resta finché si è su quell'indirizzo (anche quando la pagina si ridisegna per dati nuovi)
  const PPLUR = { hotel: "Hotel", volo: "Voli", treno: "Treni", biglietto: "Biglietti", altro: "Altro" };
  const ptipoOf = p => PTYPE[p.tipo] ? p.tipo : "altro";
  let prenSel = { key: "", tipo: "all" };
  function renderPren(back, fromUrl) {
    if (!code) { view.innerHTML = `${back}<h2>Prenotazioni</h2><p class="lead">Hotel, voli, treni e biglietti, condivisi tra voi quattro.</p>${needCodeBox("Le prenotazioni")}`; bindPcards(); return; }
    const key = location.hash;
    if (prenSel.key !== key) prenSel = { key, tipo: PTYPE[fromUrl] ? fromUrl : "all" };
    const all = [...lists.prenotazioni].sort((a, b) => (a.dal || "9").localeCompare(b.dal || "9") || (a.ora || "").localeCompare(b.ora || ""));
    const count = t => all.filter(p => ptipoOf(p) === t).length;
    const chips = () => [["all", "Tutte", all.length], ...Object.keys(PTYPE).map(k => [k, PPLUR[k], count(k)])]
      .map(([k, n, c]) => `<button class="chip${prenSel.tipo === k ? " on" : ""}" data-pt="${k}" aria-pressed="${prenSel.tipo === k}">${k !== "all" ? `<span style="color:${PTYPE[k][1]};display:contents">${icon(PTYPE[k][0])}</span> ` : ""}${n}${c ? ` <small>${c}</small>` : ""}</button>`).join("");
    const NIGHTS = nights(), covered = NIGHTS.filter(hotelFor).length, dupNights = DAYS.slice(0, -1).filter(d => hotelsFor(d).length > 1);
    const nightsCard = `<div class="card">
        <div class="between"><b>${icon("BedDouble")} Notti con hotel</b><b>${covered}/${NIGHTS.length}</b></div>
        <div class="nights">${NIGHTS.map(d => { const hs = hotelsFor(d); return `<i title="${short(d)}${hs.length ? " · " + hs.map(h => esc(h.titolo)).join(" + ") : ""}" class="${hs.length > 1 ? "ok dup" : hs.length ? "ok" : ""}"></i>`; }).join("")}</div>
        ${covered < NIGHTS.length ? `<p class="small muted" style="margin:8px 0 0">Mancano: ${NIGHTS.filter(d => !hotelFor(d)).map(short).join(", ")}</p>` : `<p class="small" style="margin:8px 0 0;color:var(--ok)">Tutte le notti sono coperte ✓</p>`}
        ${dupNights.length ? `<p class="small" style="margin:6px 0 0;color:var(--warn-fg)">Due hotel ${dupNights.length === 1 ? "la notte del" : "le notti del"} ${dupNights.map(short).join(", ")}: ${[...new Set(dupNights.flatMap(d => hotelsFor(d).map(h => h.titolo)))].map(esc).join(" e ")}</p>` : ""}
      </div>`;
    const addGrid = `<div class="section-h"><h3>Aggiungi</h3></div><div class="addgrid">${Object.entries(PTYPE).map(([k, [ic, col, tn]]) => `<button data-addp="${k}"><span class="pic" style="--c:${col}">${icon(ic)}</span>${tn}</button>`).join("")}</div>`;
    const list = () => {
      const t = prenSel.tipo, sel = t === "all" ? all : all.filter(p => ptipoOf(p) === t);
      const head = t === "all" || t === "hotel" ? nightsCard : "";
      if (!all.length) return head + addGrid + (notArrived() ? `<p class="empty">Le prenotazioni non sono ancora arrivate su questo telefono: serve la rete una volta. Poi ci sono anche offline.</p>` : `<p class="empty">Ancora nessuna prenotazione. Comincia dagli hotel e dai voli.</p>`);
      if (!sel.length) {
        const [ic, , tn] = PTYPE[t], nome = t === "altro" ? "prenotazione" : tn.toLowerCase();
        return head + `<p class="empty">${t === "altro" ? "Nessuna prenotazione in Altro" : `Nessun ${nome} inserito`}.</p><div class="btns" style="justify-content:center"><button class="btn primary" data-addp="${t}">${icon(ic)} Aggiungi ${nome}</button></div>`;
      }
      return head + addGrid + sel.map((p, k) => (k === 0 || p.dal !== sel[k - 1].dal ? `<h3>${p.dal ? cap1(fmtDay(p.dal)) : "Senza data"}</h3>` : "") + pcard(p)).join("");
    };
    view.innerHTML = `${back}<h2>Prenotazioni</h2><p class="lead">Hotel, voli, treni e biglietti, condivisi tra voi quattro.</p>
      <div class="chips" id="ptf">${chips()}</div><div id="plist">${list()}</div>`;
    const bindList = () => { $$("[data-addp]", view).forEach(b => b.onclick = () => editPren({ tipo: b.dataset.addp })); bindPcards(); };
    // chip scelto fuori vista (es. Biglietti aperto da un indirizzo): la fila scorre fino a lui
    { const ptf = $("#ptf"), on = $(".on", ptf); if (on && on.offsetLeft + on.offsetWidth > ptf.clientWidth) ptf.scrollLeft = on.offsetLeft - 16; }
    $("#ptf").onclick = e => {
      const b = e.target.closest("[data-pt]"); if (!b || b.dataset.pt === prenSel.tipo) return;
      buzz(); prenSel.tipo = b.dataset.pt;
      $$("[data-pt]", view).forEach(c => { const on = c.dataset.pt === prenSel.tipo; c.classList.toggle("on", on); c.setAttribute("aria-pressed", on); });
      $("#plist").innerHTML = list(); bindList();
    };
    bindList();
  }

  function editPren(p) {
    const isNew = !p.id, t = p.tipo || "altro", pid = p.id || uid();   // l'id serve già per allegare documenti a una prenotazione nuova
    let saved = false, docsChanged = false, closed = false;
    editingPren.add(pid); const hadDocs = docsOf(pid).length;   // con la scheda aperta i suoi documenti non contano come orfani
    const [ic, col, tn] = PTYPE[t] || PTYPE.altro;
    const sp0 = isNew ? null : spesaOf(pid);
    const cs = { valuta: sp0?.valuta || "EUR", pagatoDa: sp0?.pagatoDa || me || T.viaggiatori[0], perChi: sp0?.perChi?.length ? [...sp0.perChi] : [...T.viaggiatori], pagam: p.pagam || "" };
    const dayOpts = sel => `<option value="">Scegli il giorno</option>` + BOOK_DAYS.map(d => `<option value="${d}" ${d === sel ? "selected" : ""}>${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}${d < T.inizio ? " · prima del viaggio" : d > T.fine ? " · dopo il viaggio" : ""}</option>`).join("");
    const f = (id, label, val, attrs = "", ph = "") => /type="time"/.test(attrs) ? `<label class="fl"><span>${label}</span>${timeIn(`id="${id}" value="${esc(val || "")}"`)}</label>`
      : `<label class="fl"><span>${label}</span><input id="${id}" value="${esc(val || "")}" ${attrs}${ph ? ` placeholder="${esc(ph)}"` : ""}></label>`;
    const titolo = t === "hotel" ? "Nuovo hotel" : t === "volo" ? "Nuovo volo" : t === "treno" ? "Nuovo treno" : t === "biglietto" ? "Nuovo biglietto" : "Nuova prenotazione";
    openSheet(`
      <div class="ttl"><span class="pic" style="--c:${col}">${icon(ic)}</span><h2>${isNew ? titolo : "Modifica " + tn.toLowerCase()}</h2></div>
      ${f("p-tit", t === "hotel" ? "Nome dell'hotel" : t === "volo" ? "Volo" : t === "treno" ? "Treno" : "Cosa", p.titolo, 'autocomplete="off"', t === "hotel" ? "es. Hotel Gracery Shinjuku" : t === "volo" ? "es. AZ 784" : t === "treno" ? "es. Nozomi 21, Tokyo → Kyoto" : t === "biglietto" ? "es. teamLab Planets" : "es. Cena kaiseki")}
      <div class="grid2">
        <label class="fl"><span>${t === "hotel" ? "Check-in" : "Giorno"}</span><select id="p-dal">${dayOpts(p.dal)}</select></label>
        ${t === "hotel" ? `<label class="fl"><span>Check-out</span><select id="p-al">${dayOpts(p.al)}</select></label>` : f("p-ora", "Ora", p.ora, 'type="time"')}
      </div>
      ${t === "hotel" ? f("p-ora", "Orario check-in", p.ora, 'type="time"') : ""}
      ${t === "volo" ? `<div class="grid2"><label class="fl"><span>Arrivo</span><select id="p-al">${dayOpts(p.al || p.dal)}</select></label>${f("p-oraA", "Ora d'arrivo", p.oraA, 'type="time"')}</div>` : ""}
      ${t === "volo" || t === "treno" ? `<div class="grid2">${f("p-da", "Da", p.da, "", t === "volo" ? "es. Roma FCO" : "es. Tokyo")}${f("p-a", "A", p.a, "", t === "volo" ? "es. Tokyo HND" : "es. Kyoto")}</div>` : ""}
      ${t === "hotel" ? f("p-ind", "Indirizzo", p.indirizzo, "", "es. 1-19-1 Kabukicho, Shinjuku") + f("p-jp", "Indirizzo in giapponese (per il taxi)", p.jp, "", "Dalla conferma o da Google Maps") : ""}
      ${t === "biglietto" ? `<label class="fl"><span>Luogo collegato</span><select id="p-luogo"><option value="">Nessuno</option>${LUOGHI.filter(x => !x.out).map(x => `<option value="${x.id}" ${x.id === p.luogo ? "selected" : ""}>${esc(x.n)}</option>`).join("")}</select></label>` : ""}
      ${f("p-cod", "Codice di prenotazione", p.codice, 'autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"', "es. ABC12345")}
      ${f("p-link", "Link (conferma, biglietto, app)", p.link, 'type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"', "https://…")}
      <label class="fl"><span>Note</span><textarea id="p-note" rows="2" placeholder="${t === "hotel" ? "Colazione inclusa, deposito bagagli…" : "Cosa portare, dove ci si trova…"}">${esc(p.note || "")}</textarea></label>
      ${code ? `<div class="grid2" style="grid-template-columns:1fr auto;align-items:end">
        <label class="fl"><span>Costo già pagato</span><input id="p-imp" inputmode="decimal" value="${sp0 ? String(sp0.importo).replace(".", ",") : ""}" placeholder="Vuoto se non avete ancora pagato"></label>
        <div class="seg" style="margin-bottom:12px"><button type="button" data-val="JPY">¥</button><button type="button" data-val="EUR">€</button></div>
      </div>
      <p class="small muted" id="p-conv" style="margin:-4px 0 10px"></p><i id="p-st" hidden></i>
      <div id="p-chi">
        <div class="fl"><span>Ha pagato</span><div class="whos">${T.viaggiatori.map(n => `<button type="button" data-paid="${n}">${avatar(n, 30)}${n}</button>`).join("")}</div></div>
        <div class="fl"><span>Diviso tra</span>
          <div class="seg wide"><button type="button" data-grp="all">Tutti e 4</button><button type="button" data-grp="0">${COPPIE[0].map(n => n[0]).join(" & ")}</button><button type="button" data-grp="1">${COPPIE[1].map(n => n[0]).join(" & ")}</button></div>
          <div class="whos multi">${T.viaggiatori.map(n => `<button type="button" data-per="${n}">${avatar(n, 30)}${n}</button>`).join("")}</div></div>
        <p class="small muted" style="margin:-4px 0 10px">Finisce anche in Spese: lì vedete chi deve quanto e segnate i rimborsi.</p>
      </div>
      <div class="fl"><span>Pagamento ${t === "hotel" ? "all'hotel" : ""}</span><div class="seg wide">${Object.entries(PAGAM).map(([k, [n]]) => `<button type="button" data-pagam="${k}">${n}</button>`).join("")}</div></div>` : ""}
      ${code ? `<div class="fl"><span>Documenti</span><div class="doclist" id="p-docs"></div>
        <button type="button" class="btn" id="p-adddoc">${icon("Paperclip")} ${t === "volo" ? "Allega la carta d'imbarco" : t === "hotel" ? "Allega il voucher" : t === "biglietto" ? "Allega il biglietto" : "Allega foto o PDF"}</button>
        <input type="file" id="p-file" accept="image/*,application/pdf" multiple hidden>
        <small class="muted doc-hint">Foto o PDF: si vedono su tutti e quattro i telefoni, anche senza rete.</small></div>` : ""}
      <div class="btns">${isNew ? `<button class="btn" data-close>Annulla</button>` : `<button class="btn" id="p-del" style="color:var(--shu)">${icon("Trash2")} Elimina</button>`}<button class="btn primary" id="p-save">Salva</button></div>
    `, el => {
      const v = id => $("#" + id, el)?.value.trim() || "";
      const readForm = () => {
        const o = { titolo: v("p-tit"), dal: v("p-dal"), ora: v("p-ora"), codice: v("p-cod"), link: v("p-link"), note: v("p-note") };
        if (t === "hotel") Object.assign(o, { al: v("p-al"), indirizzo: v("p-ind"), jp: v("p-jp") });
        if (t === "volo" || t === "treno") Object.assign(o, { da: v("p-da"), a: v("p-a") });
        if (t === "volo") Object.assign(o, { al: v("p-al") && v("p-al") > o.dal ? v("p-al") : "", oraA: v("p-oraA") });
        if (t === "biglietto") o.luogo = v("p-luogo");
        return o;
      };
      const form0 = readForm();   // com'era la scheda all'apertura (vedi Salva)
      const impOf =() => $("#p-imp", el) ? parseNum($("#p-imp", el).value, cs.valuta === "JPY") || 0 : 0;
      const drawCost = () => {
        if (!$("#p-imp", el)) return;
        $$("[data-val]", el).forEach(b => b.classList.toggle("on", b.dataset.val === cs.valuta));
        $$("[data-paid]", el).forEach(b => b.classList.toggle("sel", b.dataset.paid === cs.pagatoDa));
        $$("[data-per]", el).forEach(b => b.classList.toggle("sel", cs.perChi.includes(b.dataset.per)));
        $$("[data-grp]", el).forEach(b => { const g = b.dataset.grp === "all" ? T.viaggiatori : COPPIE[+b.dataset.grp]; b.classList.toggle("on", g.length === cs.perChi.length && g.every(n => cs.perChi.includes(n))); });
        $$("[data-pagam]", el).forEach(b => b.classList.toggle("on", b.dataset.pagam === cs.pagam));
        $("#p-st", el).dataset.unsaved = JSON.stringify(cs);   // anche i pulsanti contano come modifiche da non perdere
        const imp = impOf(), eur = cs.valuta === "JPY" ? (sp0?.valuta === "JPY" && sp0.importo === imp && sp0.eur ? sp0.eur : imp / rate()) : imp;
        $("#p-chi", el).hidden = !imp;
        $("#p-conv", el).textContent = imp ? (cs.valuta === "JPY" ? `≈ ${eurF(eur)}` : `≈ ${fmtInt(imp * rate())} ¥`) + (cs.perChi.length > 1 ? ` · ${eurF(eur / cs.perChi.length)} a testa` : "") : "";
      };
      drawCost();
      $("#p-imp", el)?.addEventListener("input", drawCost);
      $$("[data-val]", el).forEach(b => b.onclick = () => { cs.valuta = b.dataset.val; drawCost(); });
      $$("[data-paid]", el).forEach(b => b.onclick = () => { cs.pagatoDa = b.dataset.paid; drawCost(); });
      $$("[data-per]", el).forEach(b => b.onclick = () => { const n = b.dataset.per; cs.perChi = cs.perChi.includes(n) ? cs.perChi.filter(x => x !== n) : [...cs.perChi, n]; drawCost(); });
      $$("[data-grp]", el).forEach(b => b.onclick = () => { cs.perChi = [...(b.dataset.grp === "all" ? T.viaggiatori : COPPIE[+b.dataset.grp])]; drawCost(); });
      $$("[data-pagam]", el).forEach(b => b.onclick = () => { cs.pagam = cs.pagam === b.dataset.pagam ? "" : b.dataset.pagam; drawCost(); });
      // com'era il costo all'apertura della scheda: salvando si cambia solo quello che si è toccato qui
      const cs0 = { ...cs, perChi: [...cs.perChi] }, imp0 = impOf();
      // salva il costo nella spesa collegata (nuova, aggiornata, o nel cestino se il costo è stato tolto)
      const saveCost = (item, titNow) => {
        if (!$("#p-imp", el)) return;
        const imp = impOf(), cur = spesaOf(pid);
        const tImp = imp !== imp0 || cs.valuta !== cs0.valuta, tPaid = cs.pagatoDa !== cs0.pagatoDa;
        const tPer = cs.perChi.length !== cs0.perChi.length || cs.perChi.some(n => !cs0.perChi.includes(n));
        // costo non toccato: resta com'è adesso, anche se intanto un altro l'ha cambiato o eliminato
        // (con la scheda aperta non si riporta indietro la sua modifica); la descrizione segue solo il nome
        // la descrizione segue il nome solo se il nome cambia e la descrizione non è stata cambiata a mano in Spese
        const follows = c => !c?.desc || c.desc === p.titolo || c.desc === titNow;   // titNow: il nome com'era prima di salvare (magari cambiato intanto da un altro)
        if (!tImp && !tPaid && !tPer) {
          if (cur && item.titolo !== p.titolo && item.titolo !== cur.desc && follows(cur)) {
            const next = { ...cur, desc: item.titolo }, c = spDiff(cur, next);
            putItem("spese", { ...next, storia: conStoria(cur, "mod", c) });
          }
          return;
        }
        if (!imp) { trashPrenSpesa(pid); return; }
        // si parte dalla spesa com'è adesso: dei campi del costo cambia solo quello toccato in questa scheda
        const valuta = tImp || !cur ? cs.valuta : cur.valuta, importo = tImp || !cur ? imp : cur.importo;
        const eur = !tImp && cur ? cur.eur : valuta === "JPY" ? (cur?.valuta === "JPY" && cur.importo === importo && cur.eur ? cur.eur : importo / rate()) : importo;
        // costo nuovo: sempre lo stesso id per la stessa prenotazione, così due telefoni che lo aggiungono insieme
        // (offline) scrivono la stessa spesa invece di due che contano doppio; un vecchio costo nel cestino si sovrascrive
        const was = cur ? null : lists.spese.find(x => x.id === "c" + pid);
        const base = cur || { id: "c" + pid, ts: Date.now(), da: me || "?", data: todayJP(), pren: pid, ...(was?.storia ? { storia: was.storia } : {}) };
        // descrizione e categoria cambiate da Spese restano; la descrizione segue il nome solo se il nome cambia
        const desc = cur?.desc && (item.titolo === p.titolo || !follows(cur)) ? cur.desc : item.titolo;
        const next = { ...base, valuta, pagatoDa: tPaid || !cur ? cs.pagatoDa : cur.pagatoDa, perChi: tPer || !cur ? [...cs.perChi] : [...cur.perChi], cat: cur?.cat || PCAT[t] || "altro", desc, importo, eur: Math.round(eur * 100) / 100 };
        const c = cur ? spDiff(cur, next) : [];
        if (cur && !c.length) return;
        if (c.length) next.storia = conStoria(cur, "mod", c);
        // costo rimesso dopo averlo tolto: la storia non deve finire con "l'ha eliminata"
        if (was?.del) { const r = { storia: conStoria(was, "rip") }, cw = spDiff(was, next); next.storia = cw.length ? conStoria(r, "mod", cw) : r.storia; }
        const sp = putItem("spese", next);
        if (!cur) notifyOthers("spesa", sp);
        else if (hurtsOthers(cur, sp)) notifyOthers("spesa-mod", sp, { c });
      };
      const drawDocs =() => { const box = $("#p-docs", el); if (box) box.innerHTML = docsOf(pid).map(a => `<div class="docrow"${isNew ? ` data-unsaved="${a.id}"` : ""}>${docBtn(a)}<button type="button" class="iconbtn danger" data-deldoc="${a.id}" aria-label="Elimina il documento">${icon("Trash2")}</button></div>`).join(""); };
      drawDocs();
      $("#p-docs", el)?.addEventListener("click", e => {
        const b = e.target.closest("[data-deldoc]"); if (!b) return;
        const a = lists.allegati.find(x => x.id === b.dataset.deldoc); if (!a) return;
        ask({ title: `Eliminare "${a.nome}"?`, text: "Sparirà dal telefono di tutti e quattro.", ok: "Elimina", danger: true }).then(ok => { if (!ok) return; delDoc(a); docsChanged = true; drawDocs(); buzz(); });
      });
      if ($("#p-file", el)) warmPdf();
      $("#p-adddoc", el)?.addEventListener("click", () => $("#p-file", el).click());
      $("#p-file", el)?.addEventListener("change", async e => {
        const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
        const btn = $("#p-adddoc", el), label = btn.innerHTML; btn.disabled = true;
        // prenotazione nuova: mentre si prepara un documento, chiudere la scheda chiede prima (il documento andrebbe perso)
        if (isNew) btn.dataset.unsaved = "busy";
        // chiusa senza salvare mentre si preparava: quello che resta non si allega (sarebbe di una prenotazione che non esiste)
        const alive = () => !isNew || saved || !closed;
        let ok = 0; const errs = [], cuts = [];
        for (const f of files) {
          if (!alive()) break;
          const r = await addDoc(pid, f, msg => { btn.textContent = msg; }, alive);
          if (r.a) { ok++; docsChanged = true; if (r.cut) cuts.push(`${r.a.nome}: allegate le prime ${PDF_MAX} pagine di ${r.cut}`); }
          else if (r.err) errs.push(files.length > 1 ? `${docName(f.name)}: ${r.err}` : r.err[0].toUpperCase() + r.err.slice(1));
          if (!closed) drawDocs();
        }
        btn.disabled = false; btn.innerHTML = label; delete btn.dataset.unsaved;
        if (!alive()) return;
        if (closed && ok && !sheetOpen()) rerender();   // scheda chiusa (o salvata) intanto: la card mostra il documento appena allegato
        // un messaggio solo alla fine, così un errore non viene coperto da "allegato" (e si dice quale file non è andato)
        const done = ok ? (ok > 1 ? `${ok} documenti allegati` : "Documento allegato") + (navigator.onLine ? "" : `: si condivid${ok > 1 ? "ono" : "e"} appena torna la rete`) : "";
        if (ok) buzz();
        if (errs.length || cuts.length) toast([...errs, ...cuts, ...(done && errs.length ? [ok > 1 ? `gli altri ${ok} sono allegati` : "l'altro è allegato"] : [done])].filter(Boolean).join(" · "));
        else if (ok) toast(done + (navigator.onLine ? " ✓" : ""));
      });
      $("#p-save", el).onclick = async () => {
        const form = readForm();
        const badArr = t === "volo" && v("p-al") && form.dal && v("p-al") < form.dal;   // arrivo prima della partenza: si toglie, il resto si salva
        // si parte dalla prenotazione com'è adesso e si scrivono solo i campi cambiati in questa scheda: quelli cambiati
        // intanto dagli altri (es. l'ora mentre qui si scrivevano le note) restano. Le date vanno in coppia (check-out dopo il check-in)
        const ch = new Set(Object.keys(form).filter(k => isNew || form[k] !== form0[k]));
        if (ch.has("dal") || ch.has("al")) { ch.add("dal"); if ("al" in form) ch.add("al"); }
        const item = { ...(lists.prenotazioni.find(x => x.id === pid) || p), id: pid, tipo: t };
        for (const k of ch) item[k] = form[k];
        if (!item.titolo) return toast("Scrivi almeno il nome");
        if (t === "hotel" && (!item.dal || !item.al || item.al <= item.dal)) return toast("Controlla check-in e check-out");
        { const ct = $("#p-imp", el)?.value || ""; if (ct.trim() && !(parseNum(ct, cs.valuta === "JPY") >= 0)) { const h = numHint(ct, cs.valuta === "JPY"); return toast("Costo: " + h[0].toLowerCase() + h.slice(1)); } }   // "0" o vuoto = niente costo
        if (impOf() && !cs.perChi.length) return toast("Scegli tra chi dividere il costo");
        if ($("#p-imp", el) && (isNew || cs.pagam !== cs0.pagam)) { if (cs.pagam) item.pagam = cs.pagam; else delete item.pagam; }
        // intanto un altro l'ha eliminata: si chiede prima di rimetterla (con il suo costo, se era nel cestino)
        if (!isNew && !lists.prenotazioni.some(x => x.id === pid)) {
          const lost = lists.spese.filter(x => x.pren === pid && x.del).sort((a, b) => b.del.t - a.del.t)[0];
          if (!(await ask({ title: "Intanto è stata eliminata", text: `${lost ? lost.del.by : "Qualcun altro"} ha eliminato "${p.titolo || "questa prenotazione"}" mentre la modificavi. Vuoi rimetterla${lost ? " insieme al suo costo" : ""}?${hadDocs && !docsOf(pid).length ? " I documenti allegati invece sono già stati eliminati." : ""}`, ok: "Rimetti", icon: "RotateCcw" }))) { saved = true; closeSheet(); rerender(); return; }
          if (lost && !spesaOf(pid)) { const { del, ...rest } = lost; putItem("spese", { ...rest, storia: conStoria(lost, "rip") }); }
          if (lists.prenotazioni.some(x => x.id === pid)) return toast("Nel frattempo è tornata: riaprila per modificarla");
        }
        const prev = lists.prenotazioni.find(x => x.id === pid), titNow = prev?.titolo;
        // indirizzo cambiato: la puntina vecchia si toglie subito (senza rete o se non si trova resta senza, non nel posto sbagliato)
        const moved = t === "hotel" && (ch.has("jp") || ch.has("indirizzo") || (!item.jp && !item.indirizzo && ch.has("titolo")));
        if (moved) { delete item.lat; delete item.lng; delete item.geo; }
        const stored = putItem("prenotazioni", item);
        saveCost(item, titNow);
        if (isNew) notifyOthers("pren", stored);
        if (t === "hotel" && (moved || !stored.lat)) geocodeHotel(stored);
        // biglietto preso = "prenotato" spuntato; luogo tolto o cambiato: il vecchio non è più prenotato,
        // a meno che un'altra prenotazione non sia ancora collegata a lui
        const oldL = prev?.luogo || p.luogo;
        let planCh = false;
        if (t === "biglietto" && oldL && oldL !== item.luogo && booked.has(oldL) && !lists.prenotazioni.some(x => x.id !== pid && x.luogo === oldL)) { booked.delete(oldL); planCh = true; }
        if (item.luogo && !booked.has(item.luogo)) { booked.add(item.luogo); planCh = true; }
        if (planCh) savePlan();
        const clash = t === "hotel" && lists.prenotazioni.find(o => okHotel(o) && o.id !== pid && o.dal < item.al && item.dal < o.al);
        saved = true; closeSheet(); toast(clash ? `Salvato · attenzione, si sovrappone a ${clash.titolo}` : badArr ? "Salvato · l'arrivo era prima della partenza, l'ho tolto" : "Salvato ✓"); rerender();
      };
      $("#p-del", el)?.addEventListener("click", async () => {
        if (!(await ask({ title: `Eliminare "${p.titolo || "prenotazione"}"?`, text: spesaOf(p.id) ? "Anche il suo costo finirà nel cestino delle Spese." : "Sparirà per tutti e quattro.", ok: "Elimina", danger: true }))) return;
        const old = { ...(lists.prenotazioni.find(x => x.id === p.id) || p) }; let back = false; saved = true;   // com'è adesso: "Annulla" non riporta indietro le modifiche fatte intanto dagli altri
        docGone[p.id] = Date.now(); LS.set("docGone", docGone);   // se l'app si chiude prima dei 6 secondi li toglie sweepDocs
        delItem("prenotazioni", p.id); const gone = trashPrenSpesa(p.id); closeSheet(); rerender();
        toast(gone ? "Prenotazione eliminata (il costo è nel cestino delle Spese)" : "Prenotazione eliminata", () => {
          back = true; putItem("prenotazioni", old); delete docGone[p.id]; LS.set("docGone", docGone);
          if (gone) untrashPrenSpesa(gone);
          rerender();
        });
        // i documenti se ne vanno solo se non si annulla e se intanto un altro non l'ha rimessa ("Rimetti")
        setTimeout(() => { if (!back && !lists.prenotazioni.some(x => x.id === p.id)) docsOf(p.id).forEach(delDoc); }, 6000);
      });
    }, () => {
      closed = true; editingPren.delete(pid);
      if (isNew && !saved) docsOf(pid).forEach(delDoc);   // prenotazione nuova non salvata: niente documenti orfani
      else if (docsChanged && !saved) rerender();
    });
  }

  // posizione dell'hotel dall'indirizzo (OpenStreetMap), per la puntina sulla mappa
  // dove deve stare l'hotel: vicino ai luoghi in programma nelle sue notti, della zona che compare di più
  // (le gite di un giorno non contano). Senza programma per quelle notti non si può dire: va bene ovunque
  const HOTEL_KM = 25;
  function hotelFits(h, pt) {
    if (!h.dal || !h.al) return true;
    const ps = Object.entries(plan).filter(([d]) => d >= h.dal && d < h.al).flatMap(([, g]) => g?.i || []).map(id => byId[id]).filter(p => p && isFinite(p.lat) && p.z !== "altre");
    if (!ps.length) return true;
    const c = {}; for (const p of ps) c[p.z] = (c[p.z] || 0) + 1;
    const z = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
    return ps.some(p => p.z === z && kmBetween(p, pt) < HOTEL_KM);
  }
  // indirizzo copiato da Google Maps ("1 Chome-15-8 Hyakunincho, Shinjuku City, Tokyo 169-0073, Giappone"): OpenStreetMap
  // non lo trova con il paese, il codice postale, "Chome" e "City"; si prova anche con le parti in ordine inverso
  function cleanAddr(a) {
    const parts = String(a || "").replace(/〒?\s*\d{3}-?\d{4}/g, "").replace(/(\d+)\s*Chome-/gi, "$1-").replace(/\s+(City|Ward|Prefecture)\b/gi, "")
      .split(",").map(x => x.trim()).filter(x => x && !/^(Giappone|Japan|Japon|Japón|日本)$/i.test(x));
    return [parts.join(", "), parts.slice().reverse().join(", ")].filter((x, i, l) => x && l.indexOf(x) === i);
  }
  const geoTried = new Set(), geoKey = h => h.id + "|" + h.jp + "|" + h.indirizzo + "|" + h.titolo + "|" + h.dal + "|" + h.al;
  // prima Google (nome + indirizzo: trova l'hotel vero e proprio); se Google non c'è o non lo trova, OpenStreetMap.
  // Errore = Google non disponibile (chiave, rete, servizio spento); null = ha risposto ma niente vicino alle tappe
  async function googleHotel(h) {
    await Promise.race([loadMaps(), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 4000))]);
    const { Place } = await google.maps.importLibrary("places");
    const qs = [[h.titolo, h.indirizzo].filter(Boolean).join(", "), h.jp, h.indirizzo].filter((x, i, l) => x && l.indexOf(x) === i);
    for (const q of qs) {
      const { places } = await Place.searchByText({ textQuery: q, fields: ["location"], region: "jp", maxResultCount: 5, locationBias: { lat: 35.4, lng: 137.5 } });
      const pt = (places || []).map(x => ({ lat: x.location?.lat(), lng: x.location?.lng() })).find(pt => isFinite(pt.lat) && isFinite(pt.lng) && hotelFits(h, pt));
      if (pt) return pt;
    }
    return null;
  }
  // hotel già con la puntina di OpenStreetMap (di solito il centro del quartiere): si riprova con Google una volta per indirizzo
  const geoUp = new Set(lsList("geoUp"));
  const markUp = h => { geoUp.add(geoKey(h)); LS.set("geoUp", [...geoUp].slice(-50), true); };
  async function geocodeHotel(h) {
    if (!navigator.onLine) return;
    geoTried.add(geoKey(h));
    let found = null, failed = false, src = "osm";
    try { found = await googleHotel(h); markUp(h); if (found) src = "g"; }
    catch (err) { console.info("Posizione hotel: Google non disponibile, uso OpenStreetMap:", err?.message || err); }
    // c'era già una puntina buona di OpenStreetMap e Google non ha trovato di meglio: resta quella
    if (!found && h.lat && hotelFits(h, h)) return;
    // col solo nome si trova spesso un hotel della stessa catena in un'altra città: si tiene il primo risultato vicino alle tappe
    const qs = found ? [] : [h.jp, h.indirizzo && h.indirizzo + ", Japan", ...cleanAddr(h.indirizzo), h.titolo + ", Japan"].filter((x, i, l) => x && l.indexOf(x) === i);
    for (const [i, q] of qs.entries()) {
      if (i) await new Promise(r => setTimeout(r, 1100));   // OpenStreetMap chiede al massimo una ricerca al secondo
      try {
        const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=jp&q=${encodeURIComponent(q)}`)).json();
        found = r.map(x => ({ lat: +x.lat, lng: +x.lon })).find(pt => isFinite(pt.lat) && isFinite(pt.lng) && hotelFits(h, pt));
        if (found) break;
      } catch { failed = true; }
    }
    // intanto cambiato o eliminato (anche da un altro): la posizione vale solo se l'indirizzo è ancora quello
    const cur = lists.prenotazioni.find(x => x.id === h.id);
    if (!cur || geoKey(cur) !== geoKey(h)) return;
    if (found) putItem("prenotazioni", { ...cur, lat: found.lat, lng: found.lng, geo: src });
    else if (cur.lat && !failed) { const { lat, lng, geo, ...rest } = cur; putItem("prenotazioni", rest); }   // meglio nessuna puntina che una nel posto sbagliato
    refreshMap();   // con la mappa aperta la puntina compare (o sparisce) subito
  }
  // hotel senza puntina (indirizzo cambiato senza rete) o con la puntina lontana dalle sue tappe (trovata prima di questo
  // controllo, o programma cambiato): si riprova, una volta per indirizzo e date, uno alla volta
  let fixing = false;
  async function fixHotels() {
    if (fixing || !navigator.onLine) return; fixing = true;
    const todo = h => h.tipo === "hotel" && !geoTried.has(geoKey(h)) && (!h.lat || !hotelFits(h, h) || (h.geo !== "g" && !geoUp.has(geoKey(h))));
    try { let h; while ((h = lists.prenotazioni.find(todo))) await geocodeHotel(h); }
    finally { fixing = false; }
  }
  addEventListener("online", () => setTimeout(fixHotels, 2000));

  // ——— LUOGHI aggiunti da voi ———
  // la zona si deduce dal luogo Wanderlog più vicino (entro ~40 km), altrimenti "Altre località"
  function guessZone(lat, lng) {
    let best = null, bd = Infinity;
    for (const p of LUOGHI) { if (p.mine) continue; const d = (p.lat - lat) ** 2 + ((p.lng - lng) * Math.cos(lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; best = p; } }
    return best && Math.sqrt(bd) * 111 < 40 ? best.z : "altre";
  }
  // coordinate da un link di Google Maps (quello lungo) o scritte a mano "35.68, 139.76"
  // scritte a mano anche con la virgola decimale ("35,6586; 139,7454") o al contrario (prima la longitudine); fuori scala → niente
  function parseCoords(t) {
    t = str(t);
    const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/.exec(t)
      || /^\s*(-?\d{1,3}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)\s*$/.exec(t);
    if (!m) return null;
    let lat = +m[1].replace(",", "."), lng = +m[2].replace(",", ".");
    if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lat, lng] = [lng, lat];
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng) ? { lat, lng } : null;
  }
  // ricerca: prima Google (se attivo il servizio Places), altrimenti OpenStreetMap
  async function searchPlaces(text) {
    try {
      await Promise.race([loadMaps(), new Promise((_, r) => setTimeout(r, 4000))]);
      const { Place } = await google.maps.importLibrary("places");
      const { places } = await Place.searchByText({ textQuery: text, fields: ["displayName", "formattedAddress", "location"], language: "it", region: "jp", maxResultCount: 6, locationBias: { lat: 35.4, lng: 137.5 } });
      if (places?.length) return places.map(x => ({ n: x.displayName, addr: x.formattedAddress, lat: x.location.lat(), lng: x.location.lng(), gid: x.id }));
    } catch (err) { console.info("Ricerca Google non disponibile, uso OpenStreetMap:", err?.message || err); }
    const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=jp&namedetails=1&accept-language=it&q=${encodeURIComponent(text)}`)).json();
    return r.map(x => ({ n: x.namedetails?.["name:it"] || x.namedetails?.["name:en"] || x.name || x.display_name.split(",")[0], jp: x.namedetails?.["name:ja"] || x.namedetails?.name || "", addr: x.display_name.split(",").slice(1, 4).join(",").trim(), lat: +x.lat, lng: +x.lon }));
  }
  // ——— foto per i luoghi aggiunti da voi: prima quelle del locale su Google, poi Wikipedia, poi le foto scattate lì vicino ———
  async function googlePhotos({ gid, name, lat, lng }) {
    try {
      await Promise.race([loadMaps(), new Promise((_, r) => setTimeout(r, 4000))]);
      const { Place } = await google.maps.importLibrary("places");
      let pl;
      if (gid) { pl = new Place({ id: gid }); await pl.fetchFields({ fields: ["photos"] }); }
      else if (name && lat != null) {
        const { places } = await Place.searchByText({ textQuery: name, fields: ["location", "photos"], locationBias: { center: { lat, lng }, radius: 500 }, maxResultCount: 1 });
        pl = places?.[0]; if (!pl?.location || kmBetween({ lat: pl.location.lat(), lng: pl.location.lng() }, { lat, lng }) > .5) return [];   // trovato un altro posto con lo stesso nome
      }
      return (pl?.photos || []).slice(0, 6).map(ph => ({ src: "g", ph, gid: pl.id, thumb: ph.getURI({ maxWidth: 330 }), a: ph.authorAttributions?.[0]?.displayName || "" }));
    } catch { return []; }
  }
  async function wikiPhotos(name, lat, lng) {
    const api = (host, q) => fetch(`https://${host}/w/api.php?` + new URLSearchParams({ format: "json", origin: "*", action: "query", ...q })).then(r => r.json()).catch(() => ({}));
    const pages = j => Object.values(j.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    const clean = u => u?.split("?")[0];
    const [arts, geo] = await Promise.all([
      Promise.all((name ? ["it", "en", "ja"] : []).map(l => api(`${l}.wikipedia.org`, { generator: "search", gsrsearch: name, gsrlimit: 3, prop: "pageimages|coordinates", piprop: "thumbnail|name", pithumbsize: 960 }).then(j => ({ l, j })))),
      lat != null ? api("commons.wikimedia.org", { generator: "geosearch", ggscoord: `${lat}|${lng}`, ggsradius: 200, ggslimit: 12, ggsnamespace: 6, prop: "imageinfo", iiprop: "url", iiurlwidth: 960 }) : {},
    ]);
    const out = [];
    // articolo di Wikipedia con quel nome e nello stesso posto (entro 3 km): la sua foto principale
    for (const { l, j } of arts) for (const p of pages(j)) {
      const c = p.coordinates?.[0], u = clean(p.thumbnail?.source);
      if (isPhotoUrl(u) && u.includes("/wikipedia/commons/") && c && lat != null && kmBetween({ lat: c.lat, lng: c.lon }, { lat, lng }) < 3) out.push({ src: "w", u, f: p.pageimage, h: l });
    }
    // foto scattate a meno di 200 m (utili per i posti piccoli, ma da scegliere a mano)
    for (const p of pages(geo)) { const u = clean(p.imageinfo?.[0]?.thumburl); if (isPhotoUrl(u) && /\.(jpe?g|png)$/i.test(p.title)) out.push({ src: "w", u, f: p.title.replace(/^File:/, ""), h: "commons", near: true }); }
    const seen = new Set(); return out.filter(x => !seen.has(x.u) && seen.add(x.u));
  }
  // nome giapponese (per il tassista) di un risultato Google
  async function jpName(gid) {
    try { const { Place } = await google.maps.importLibrary("places"); const pl = new Place({ id: gid, requestedLanguage: "ja" }); await pl.fetchFields({ fields: ["displayName"] }); return pl.displayName || ""; } catch { return ""; }
  }

  // luogo della lista Wanderlog: si cambiano i testi (la posizione resta quella originale)
  function editBase(p) {
    const ed = lists.luoghi.find(x => x.edit === p.id), o = BASE_ORIG.get(p.id) || {};
    openSheet(`
      <div class="ttl"><span class="pic" style="--c:var(--shu)">${icon("Pencil")}</span><h2>Modifica luogo</h2></div>
      <p class="lead">Le modifiche si vedono per tutti e quattro. Posizione e foto restano quelle di Wanderlog.</p>
      <label class="fl"><span>Nome</span><input id="b-n" value="${esc(p.n || "")}" autocomplete="off"></label>
      <label class="fl"><span>Nome in giapponese (per il tassista)</span><input id="b-jp" value="${esc(p.jp || "")}" placeholder="Facoltativo" autocomplete="off"></label>
      <label class="fl"><span>Descrizione</span><textarea id="b-d" rows="4" placeholder="Perché andarci, cosa vedere, orari…">${esc(p.d || "")}</textarea></label>
      <div class="grid2">
        <label class="fl"><span>Durata</span><input id="b-dur" value="${esc(p.dur || "")}" placeholder="es. 1 ora" autocomplete="off"></label>
        <label class="fl"><span>Costo a persona (€)</span><input id="b-eur" inputmode="decimal" value="${p.eur ? String(p.eur).replace(".", ",") : ""}" placeholder="Facoltativo"></label>
      </div>
      <label class="check" style="border:none;padding:0 0 12px"><input type="checkbox" id="b-pren" ${p.pren ? "checked" : ""}><span>Da prenotare in anticipo</span></label>
      ${ed ? `<button class="btn" id="b-orig" style="width:100%;margin-bottom:10px">${icon("Undo2")} Ripristina com'era su Wanderlog</button>` : ""}
      <div class="btns"><button class="btn" id="b-cancel">Annulla</button><button class="btn primary" id="b-save">Salva</button></div>
    `, el => {
      const v = id => $("#" + id, el).value.trim();
      const read = () => ({ n: v("b-n"), jp: v("b-jp"), d: v("b-d"), dur: v("b-dur"), eur: v("b-eur"), pren: $("#b-pren", el).checked });
      const f0 = read();   // com'era aprendo la scheda
      $("#b-save", el).onclick = () => {
        const fm = read(); if (!fm.n) return toast("Scrivi il nome del luogo");
        const eur = fm.eur ? parseNum(fm.eur) : 0;
        if (!(eur >= 0)) return toast("Costo non valido: solo cifre, es. 12 o 8,50 (vuoto = nessun costo)");   // "abc" non cancella il costo in silenzio
        // si scrivono solo i campi cambiati in questa scheda; gli altri restano come sono adesso, anche se intanto
        // li ha cambiati un altro (es. la durata mentre qui si scriveva la descrizione). pl: il luogo com'è adesso
        const pl = byId[p.id] || p, cur = k => k === "eur" ? (+pl.eur || 0) : k === "pren" ? !!pl.pren : (pl[k] || "");
        const now = {}; for (const k of EDIT_F) now[k] = fm[k] !== f0[k] ? (k === "eur" ? eur : fm[k]) : cur(k);
        // si salvano solo i campi diversi dall'originale di Wanderlog
        const diff = {}; for (const f of EDIT_F) { const a = now[f], b = f === "eur" ? (+o.eur || 0) : f === "pren" ? !!o.pren : (o[f] || ""); if (a !== b) diff[f] = a; }
        if (!now.pren) booked.delete(p.id), savePlan();
        if (Object.keys(diff).length) putItem("luoghi", { id: "e" + p.id, edit: p.id, ...diff });
        else if (lists.luoghi.some(x => x.id === "e" + p.id)) delItem("luoghi", "e" + p.id);
        mergeCustom(); rerender(); toast("Salvato ✓"); inSheet("pop", () => openPlace(p.id));
      };
      $("#b-cancel", el).onclick = async () => { if (await canLeave()) inSheet("pop", () => openPlace(p.id)); };
      $("#b-orig", el)?.addEventListener("click", () => {
        // non più "da prenotare" su Wanderlog: va via anche la spunta prenotato (per tutti), Annulla la rimette
        const old = { ...ed }, unbook = !o.pren && booked.delete(p.id);
        delItem("luoghi", ed.id); if (unbook) savePlan(); mergeCustom(); rerender(); inSheet("pop", () => openPlace(p.id));
        toast("Ripristinato com'era su Wanderlog", () => { putItem("luoghi", old, true); if (unbook) { booked.add(p.id); savePlan(); } mergeCustom(); rerender(); if (sheetOpen() && $("#sheet-body .cover")?.dataset.pid === p.id) openPlace(p.id); });
      });
    });
  }
  function editLuogo(p, day, fromPlace) {
    const isNew = !p.id;
    let st = { c: p.c || "cibo", z: p.z || "", lat: p.lat, lng: p.lng, where: p.lat ? (p.addr || `${(+p.lat).toFixed(5)}, ${(+p.lng).toFixed(5)}`) : "", pren: !!p.pren,
      gid: "", sel: isPhotoUrl(p.img?.u) ? "cur" : -1, picked: isPhotoUrl(p.img?.u),
      zManual: !isNew && !!p.z && p.lat != null && p.z !== guessZone(+p.lat, +p.lng) };   // zona scelta a mano in una modifica di prima: resta anche cambiando posizione   // sel: "cur" = foto già salvata, numero = proposta, -1 = nessuna
    const st0 = { ...st }, p0 = { ...p };   // com'era aprendo la scheda: al salvataggio si scrive solo quello cambiato qui
    let cands = [], phTok = 0, phT, sTok = 0, jpTok = 0, live = null;
    const thumbOf = c => c.src === "g" ? c.thumb : c.u.replace(/\/\d+px-/, "/330px-");
    // risposte che arrivano tardi (ricerca, foto, posizione, nome giapponese) valgono solo per questa scheda ancora aperta,
    // non per un'altra scheda "Nuovo luogo" aperta dopo
    const alive = () => !!live?.isConnected && sheetOpen();
    // posizione, categoria, zona e foto scelta a mano contano come modifiche da non perdere chiudendo (quella proposta in automatico no)
    const mark = el => { const m = $("#l-st", el); if (m) m.dataset.unsaved = JSON.stringify([st.c, st.z, st.lat, st.lng, st.picked ? st.sel : null]); };
    const drawPh = el => {
      const box = $("#l-ph", el); if (!box) return;
      mark(el);
      const btn = (k, src) => `<button type="button" class="lphb${st.sel === k ? " on" : ""}" data-ph="${k}"><img src="${esc(src)}" alt="" decoding="async"></button>`;
      box.innerHTML = (isPhotoUrl(p.img?.u) ? btn("cur", photoUrl(p.id, 330) || p.img.u) : "")
        + cands.map((c, k) => btn(k, thumbOf(c))).join("")
        + `<button type="button" class="lphb none${st.sel === -1 && (st.picked || !st.loading) ? " on" : ""}" data-ph="-1">Nessuna</button>`;
      $("#l-phn", el).textContent = st.loading ? "Cerco le foto…" : cands.length ? (cands[0].src === "g" ? "Foto da Google Maps e Wikimedia: tocca quella che preferisci." : "Foto da Wikimedia: tocca quella che preferisci.")
        : st.lat ? "Nessuna foto trovata: resta il colore della categoria." : "Scegli dove si trova e cerco una foto.";
    };
    const findPh = el => {
      clearTimeout(phT);
      if (st.lat == null && !st.gid) return;
      const my = ++phTok;
      // le foto del posto di prima spariscono subito (non si salva per sbaglio la foto di un altro posto);
      // una scelta a mano resta solo se la stessa foto c'è anche tra le nuove
      if (typeof st.sel === "number" && st.sel >= 0) { if (st.picked) { st.was = thumbOf(cands[st.sel]); st.picked = false; } st.sel = -1; }
      cands = []; st.loading = true; drawPh(el);
      phT = setTimeout(async () => {
        const name = $("#l-n", el)?.value.trim() || "";
        const [g, w] = await Promise.all([googlePhotos({ gid: st.gid, name, lat: +st.lat, lng: +st.lng }), wikiPhotos(name, +st.lat, +st.lng)]);
        if (my !== phTok || !alive()) return;
        cands = [...g, ...w.filter(x => !x.near), ...w.filter(x => x.near)].slice(0, 10);
        st.loading = false;
        if (st.was) { const k = cands.findIndex(c => thumbOf(c) === st.was); if (k >= 0) { st.sel = k; st.picked = true; } st.was = null; }
        // scelta automatica: la prima foto sicura (del locale o della sua pagina Wikipedia), non quelle "dei dintorni"
        if (!st.picked) { const k = cands.findIndex(c => !c.near); st.sel = k; }
        drawPh(el);
      }, 500);
    };
    const draw = el => {
      mark(el);
      $$("[data-lc]", el).forEach(b => b.classList.toggle("on", b.dataset.lc === st.c));
      $$("[data-lz]", el).forEach(b => b.classList.toggle("on", b.dataset.lz === st.z));
      const pos = $("#l-pos", el);
      pos.className = "lpos" + (st.lat ? " ok" : "");
      pos.innerHTML = st.lat
        ? `${icon("MapPin")}<span class="grow">${esc(st.where)}</span><a href="https://www.google.com/maps/search/?api=1&query=${st.lat},${st.lng}" target="_blank" rel="noopener">Controlla</a>`
        : `${icon("MapPin")}<span class="grow">Posizione non ancora scelta</span>`;
    };
    const setPos = (el, lat, lng, where, gid = "") => {
      Object.assign(st, { lat, lng, where, gid });
      if (!st.zManual) st.z = guessZone(lat, lng);
      draw(el); findPh(el);
    };
    openSheet(`
      <div class="ttl"><span class="pic" style="--c:var(--shu)">${icon("MapPin")}</span><h2>${isNew ? "Nuovo luogo" : "Modifica luogo"}</h2></div>
      ${isNew ? `<p class="lead">Cercalo per nome, oppure usa la tua posizione: sarà visibile a tutti e quattro.</p>` : ""}
      <div class="fl"><span>Dove si trova</span>
        <div class="searchbox">${icon("Search")}<input type="search" id="l-q" placeholder="es. Ichiran Shibuya, Nishiki Market…" value="${esc(isNew ? p.n || "" : "")}" autocomplete="off" enterkeyhint="search"></div>
        <div id="l-res" class="lres"></div>
        <div class="row" style="gap:8px;margin-top:8px"><button class="btn small" id="l-gps">${icon("LocateFixed")} Sono qui</button><button class="btn small" id="l-link">${icon("Link")} Incolla link Maps</button></div>
        <div id="l-pos" class="lpos"></div><i id="l-st" hidden></i>
      </div>
      <div class="fl"><span>Foto</span><div id="l-ph" class="lph"></div><small id="l-phn" class="muted small"></small></div>
      <label class="fl"><span>Nome</span><input id="l-n" value="${esc(p.n || "")}" placeholder="Come lo chiamate voi" autocomplete="off"></label>
      <label class="fl"><span>Nome in giapponese (per il tassista)</span><input id="l-jp" value="${esc(p.jp || "")}" placeholder="Facoltativo" autocomplete="off"></label>
      <div class="fl"><span>Categoria</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${Object.entries(CAT).map(([k, [ic, col, n]]) => `<button class="chip" data-lc="${k}"><span style="color:${col};display:contents">${icon(ic)}</span> ${n}</button>`).join("")}</div></div>
      <div class="fl"><span>Zona</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${ZONE.map(z => `<button class="chip" data-lz="${z.id}"><span class="dot" style="background:${z.colore}"></span>${esc(z.nome)}</button>`).join("")}</div></div>
      <label class="fl"><span>Descrizione / note</span><textarea id="l-d" rows="2" placeholder="Perché andarci, cosa ordinare, orari…">${esc(p.d || "")}</textarea></label>
      <div class="grid2">
        <label class="fl"><span>Durata</span><input id="l-dur" value="${esc(p.dur || "")}" placeholder="es. 1 ora" autocomplete="off"></label>
        <label class="fl"><span>Costo a persona (€)</span><input id="l-eur" inputmode="decimal" value="${p.eur ? String(p.eur).replace(".", ",") : ""}" placeholder="Facoltativo"></label>
      </div>
      ${day ? `<label class="fl"><span>Ora in programma · giorno ${dayIndex(day) + 1}</span>${timeIn(`id="l-ora" value="${esc(plan[day]?.t?.[p.id] || "")}"`)}</label>` : ""}
      <label class="check" style="border:none;padding:0 0 12px"><input type="checkbox" id="l-pren" ${st.pren ? "checked" : ""}><span>Da prenotare in anticipo</span></label>
      ${isNew ? "" : `<button class="btn" id="l-del" style="width:100%;margin-bottom:10px;color:var(--shu)">${icon("Trash2")} Elimina luogo</button>`}
      <div class="btns"><button class="btn" ${fromPlace ? 'id="l-cancel"' : "data-close"}>Annulla</button><button class="btn primary" id="l-save">Salva</button></div>
    `, el => {
      live = $("#l-st", el);
      draw(el); drawPh(el);
      if (!isNew && !st.picked && st.lat != null) findPh(el);   // luogo già salvato senza foto: propone qualcosa
      $("#l-ph", el).onclick = e => { const b = e.target.closest("[data-ph]"); if (!b) return; st.sel = b.dataset.ph === "cur" ? "cur" : +b.dataset.ph; st.picked = true; st.was = null; buzz(); drawPh(el); };
      $("#l-n", el).addEventListener("change", () => { if (!st.gid) findPh(el); });
      const res = $("#l-res", el), qi = $("#l-q", el);
      let found = [];
      const doSearch = async () => {
        const text = qi.value.trim(); if (!text) return;
        const my = ++sTok;   // una ricerca lenta finita dopo una più nuova non ne sovrascrive i risultati
        const c = parseCoords(text); if (c) { res.innerHTML = ""; return setPos(el, c.lat, c.lng, `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`); }
        if (/goo\.gl|maps\.app/.test(text)) {
          // condiviso da Google Maps: col link corto arrivano spesso anche nome e indirizzo, e si cerca quelli
          const words = text.replace(/https?:\/\/\S+/g, " ").split(/\n+/).map(x => x.trim()).filter(Boolean).join(", ");
          if (words.length < 3) { res.innerHTML = `<p class="small muted">Link corto: aprilo e copia l'indirizzo completo dalla barra.</p>`; return; }
          qi.value = words; return doSearch();
        }
        if (!navigator.onLine) { res.innerHTML = `<p class="small muted">Senza rete non posso cercare: usa «Sono qui» quando sei sul posto.</p>`; return; }
        res.innerHTML = `<p class="small muted">Cerco…</p>`;
        let got = [], fail = false;
        try { got = await searchPlaces(text); if (!got.length && /,/.test(text)) got = await searchPlaces(text.split(",")[0]); } catch { fail = true; }   // nome + indirizzo intero (condiviso da Google Maps): se non trova, solo il nome
        if (my !== sTok || !alive()) return;
        found = got;
        res.innerHTML = found.length ? found.map((r, k) => `<button data-lr="${k}">${icon("MapPin")}<span><b>${esc(r.n)}</b><small>${esc(r.addr || "")}</small></span></button>`).join("")
          : fail ? `<p class="small muted">Non riesco a cercare: la rete non risponde. Usa «Sono qui» quando sei sul posto, o «Incolla link Maps».</p>`
          : `<p class="small muted">Nessun risultato: prova con un altro nome o in inglese.</p>`;
      };
      let qt; qi.oninput = () => { clearTimeout(qt); qt = setTimeout(doSearch, 600); };
      qi.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(qt); doSearch(); qi.blur(); } };
      res.onclick = async e => {
        const b = e.target.closest("[data-lr]"); if (!b) return;
        const r = found[+b.dataset.lr]; res.innerHTML = ""; qi.value = ""; sTok++;
        // nome e nome giapponese si compilano se vuoti, o se li aveva compilati il risultato scelto prima
        const nI = $("#l-n", el), jI = $("#l-jp", el);
        if (!nI.value.trim() || nI.value === st.autoN) nI.value = st.autoN = r.n;
        if (jI.value && jI.value === st.autoJp) jI.value = "";
        setPos(el, r.lat, r.lng, [r.n, r.addr].filter(Boolean).join(" · "), r.gid || "");
        const my = ++jpTok, jp = r.jp || (r.gid ? await jpName(r.gid) : "");
        if (my !== jpTok || !alive()) return;
        if (jp && !jI.value.trim()) jI.value = st.autoJp = jp;
      };
      $("#l-gps", el).onclick = () => {
        if (!navigator.geolocation) return toast("Posizione non disponibile");
        toast("Leggo la posizione…");
        navigator.geolocation.getCurrentPosition(pos => alive() && setPos(el, pos.coords.latitude, pos.coords.longitude, "La tua posizione attuale"),
          geoFail, { enableHighAccuracy: true, timeout: 15000 });
      };
      $("#l-link", el).onclick = async () => {
        let t = ""; try { t = await navigator.clipboard.readText(); } catch {}
        if (!alive()) return;
        const c = parseCoords(t || "");
        if (c) return setPos(el, c.lat, c.lng, "Dal link di Google Maps");
        if (/goo\.gl|maps\.app/.test(t) && t.replace(/https?:\/\/\S+/g, "").trim().length >= 3) { qi.value = t.replace(/https?:\/\/\S+/g, " ").split(/\n+/).map(x => x.trim()).filter(Boolean).join(", "); return doSearch(); }   // con nome e indirizzo: si cercano
        toast(/goo\.gl|maps\.app/.test(t) ? "Link corto: aprilo e copia l'indirizzo completo dalla barra" : "Copia prima un link di Google Maps");
      };
      $$("[data-lc]", el).forEach(b => b.onclick = () => { st.c = b.dataset.lc; draw(el); });
      $$("[data-lz]", el).forEach(b => b.onclick = () => { st.z = b.dataset.lz; st.zManual = true; draw(el); });
      $("#l-save", el).onclick = async e => {
        const v = id => $("#" + id, el).value.trim();
        const n = v("l-n");
        if (!n) return toast("Scrivi il nome del luogo");
        if (!st.lat) return toast("Scegli dove si trova");
        const b = e.currentTarget; if (b.disabled) return;
        const busy = () => { b.disabled = true; b.textContent = "Salvo…"; };
        // foto proposta ancora in arrivo: si aspetta un attimo, così il luogo non resta senza foto
        if (st.loading && !st.picked) { busy(); for (let t = 0; st.loading && t < 60; t++) await new Promise(r => setTimeout(r, 100)); if (!alive()) return; }
        const eur = v("l-eur") ? parseNum(v("l-eur")) : 0;
        if (!(eur >= 0)) return toast("Costo non valido: solo cifre, es. 12 o 8,50 (vuoto = nessun costo)");
        const item = { id: p.id || "u" + uid(), n, jp: v("l-jp"), d: v("l-d"), c: st.c, z: st.z || guessZone(st.lat, st.lng), lat: +(+st.lat).toFixed(6), lng: +(+st.lng).toFixed(6), addr: st.where, chi: p.chi || me || "", dur: v("l-dur"), pren: $("#l-pren", el).checked, eur: eur > 0 ? eur : null, ts: p.ts || Date.now() };
        // foto scelta: quelle di Google si salvano come indirizzo diretto dell'immagine (così funzionano anche offline)
        let img = null, noPh = false;
        if (st.sel === "cur") img = p.img;
        else if (st.sel >= 0 && cands[st.sel]) {
          const c = cands[st.sel];
          if (c.src === "w") img = { u: c.u, f: c.f || "", h: c.h };
          else {
            busy();
            try { const u = (await (await fetch(c.ph.getURI({ maxWidth: 960 }) + "&skipHttpRedirect=true", AbortSignal.timeout ? { signal: AbortSignal.timeout(10000) } : {})).json()).photoUri; if (isPhotoUrl(u)) img = { u, g: c.gid, a: c.a }; } catch {}
            if (!alive()) return;   // scheda chiusa nel frattempo: niente salvataggio
            if (!img) noPh = true;
          }
        }
        item.img = img;
        if (!isNew) {
          const cur = lists.luoghi.find(x => x.id === p.id);
          // intanto un altro l'ha eliminato: si chiede prima di rimetterlo
          if (!cur) {
            if (!(await ask({ title: "Intanto è stato eliminato", text: `Qualcun altro ha eliminato "${p.n}" mentre lo modificavi. Vuoi rimetterlo, con le tue modifiche?`, ok: "Rimetti", icon: "RotateCcw" }))) { closeSheet(); rerender(); return; }
            if (!alive()) return;
          } else {
            // si parte dal luogo com'è adesso: i campi non toccati in questa scheda restano come li ha lasciati un altro
            // (es. la descrizione mentre qui si cambiava la durata). Posizione e indirizzo vanno insieme
            const take = k => { if (k in cur) item[k] = cur[k]; else delete item[k]; };
            for (const k of ["n", "jp", "d", "dur"]) if (item[k] === str(p0[k]).trim()) take(k);
            if (st.c === st0.c) take("c");
            if (st.lat === st0.lat && st.lng === st0.lng && st.where === st0.where) { take("lat"); take("lng"); take("addr"); if (st.z === st0.z) take("z"); }
            if (item.pren === !!p0.pren) take("pren");
            if (item.eur === (p0.eur ?? null)) take("eur");
            if (same(item.img, p0.img)) take("img");
            take("chi"); take("ts");
          }
        }
        if (!item.pren && booked.delete(item.id)) savePlan();   // tolto "da prenotare": anche la spunta prenotato, per tutti
        const saved = putItem("luoghi", item);
        toast((isNew ? "Luogo aggiunto ✓" : "Salvato ✓") + (noPh ? " (la foto non è arrivata: riprova da Modifica)" : ""));
        if (day) {
          const dd = getDay(day), ora = $("#l-ora", el)?.value; if (!dd.i.includes(saved.id)) dd.i.push(saved.id);
          if (ora) (dd.t ||= {})[saved.id] = ora;
          savePlan(); openPicker(day, true);
        }
        else if (isNew || fromPlace) { rerender(); inSheet("pop", () => openPlace(saved.id)); }
        else { closeSheet(); rerender(); }
      };
      $("#l-cancel", el)?.addEventListener("click", async () => { if (await canLeave()) inSheet("pop", () => openPlace(p.id)); });
      $("#l-del", el)?.addEventListener("click", () => deletePlace(byId[p.id] || { ...p, mine: true }));
    });
  }
  // elimina un luogo per tutti: i vostri spariscono, quelli di Wanderlog finiscono tra gli eliminati (ripristinabili).
  // Viene tolto anche dai giorni in cui era in programma; "Annulla" rimette tutto com'era
  function deletePlace(p) {
    const id = p.id, wasBooked = booked.has(id), pos = dayOf(id).map(d => takeStop(d, id)).filter(Boolean);
    const old = p.mine ? lists.luoghi.find(x => x.id === id) : null;
    booked.delete(id); savePlan();
    // per "Ripristina il luogo" (anche giorni dopo, da un altro telefono) l'eliminazione ricorda giorni e prenotato
    if (p.mine) delItem("luoghi", id); else putItem("luoghi", { id: "h" + id, hide: id, bk: wasBooked, pos: pos.map(s => ({ d: s.d, k: s.k, prev: s.prev || "", next: s.next || "", tm: s.tm || "", done: s.done })) });   // niente undefined: Firestore li rifiuta
    closeSheet(); rerender(); buzz();
    toast(pos.length ? `Luogo eliminato e tolto da ${pos.length === 1 ? "1 giorno" : pos.length + " giorni"}` : "Luogo eliminato", () => {
      if (old) putItem("luoghi", old, true); else delItem("luoghi", "h" + id);
      pos.forEach(putStop);
      if (wasBooked) booked.add(id);
      savePlan(); rerender();
    });
  }

  // "Ripristina il luogo" dagli eliminati: torna nei giorni in cui era (al suo posto, con orario e spunta) e prenotato
  function restorePlace(id) {
    const h = lists.luoghi.find(x => x.id === "h" + id), all = (Array.isArray(h?.pos) ? h.pos : []).filter(s => s && DAYS.includes(s.d));
    const pos = all.filter(s => !(plan[s.d]?.i || []).includes(id));   // giorni dove torna (dove è già stato rimesso a mano non si raddoppia)
    delItem("luoghi", "h" + id);
    // dove è già stato rimesso a mano tornano almeno l'orario (se non ne ha uno) e la spunta
    all.forEach(s => putStop({ d: s.d, id, k: +s.k || 0, prev: str(s.prev), next: str(s.next), tm: okTime(s.tm), done: s.done === true }));
    if (h?.bk === true && byId[id]?.pren) booked.add(id);
    if (all.length || h?.bk === true) savePlan();
    toast(pos.length ? `Luogo ripristinato e rimesso in ${pos.length === 1 ? "1 giorno" : pos.length + " giorni"}` : "Luogo ripristinato");
    closeSheet(); rerender();
  }

  // ——— SPESE condivise tra le due coppie ———
  const COPPIE = [["Niccolò", "Antonella"], ["Miriam", "Paolo"]];
  const coupleName = c => c.join(" & ");
  const SCAT = { cibo: ["Utensils", "Cibo", "#d9822b"], trasporti: ["TrainFront", "Trasporti", "#1f9488"], alloggio: ["BedDouble", "Alloggio", "#2e6fb0"], attivita: ["Ticket", "Attività", "#d4442f"], shopping: ["ShoppingBag", "Shopping", "#a64d8f"], altro: ["Receipt", "Altro", "#6b5a45"], rimborso: ["HandCoins", "Rimborso", "var(--ok)"] };
  // categoria di una spesa: quelle fisse con icona, quelle create da voi con emoji; sconosciuta → Altro
  const CCOL = ["#db2777", "#65a30d", "#4f46e5", "#0891b2", "#ca8a04", "#e11d48", "#059669", "#c026d3", "#475569", "#0d9488"];   // diversi dai colori delle categorie fisse
  function catOf(k) {
    if (Object.hasOwn(SCAT, k)) { const [ic, n, col] = SCAT[k]; return { k, n, col, html: icon(ic) }; }   // hasOwn: una categoria "constructor" non è una fissa
    const c = lists.categorie.find(x => x.id === k);
    return c ? { k, n: c.n, col: c.col, html: `<i class="emo">${esc(c.e)}</i>`, mine: true } : { ...catOf("altro"), k: "altro" };
  }
  let spFilter = null, spMine = false;   // grafico: categoria scelta e "la mia parte"
  // aperto/chiuso a mano resta così quando la pagina si ridisegna (arriva una spesa da un altro, un ripristino…);
  // il cestino chiuso si riapre da solo solo se intanto un altro elimina qualcosa di nuovo
  const spOpen = { pers: false, trash: null, trashT: 0 };
  // grafico a ciambella: totale per categoria (del gruppo o solo la mia parte); tocca una riga per filtrare
  function catCard() {
    const sp = speseVive().filter(s => s.cat !== "rimborso");
    if (!sp.length) return "";
    const share = s => { const per = s.perChi?.length ? s.perChi : T.viaggiatori; return spMine ? (per.includes(me) ? s.eur / per.length : 0) : s.eur; };
    const tot = {}; for (const s of sp) { const k = catOf(s.cat).k; tot[k] = (tot[k] || 0) + share(s); }
    const rows = Object.entries(tot).filter(([, v]) => v > .004).sort((a, b) => b[1] - a[1]);
    const sum = rows.reduce((a, [, v]) => a + v, 0), R = 52, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = rows.map(([k, v]) => { const len = v / sum * C, a = `<circle r="${R}" cx="66" cy="66" stroke="${catOf(k).col}" stroke-dasharray="${Math.max(.5, len - (rows.length > 1 ? 2 : 0))} ${C}" stroke-dashoffset="${-off}" opacity="${spFilter && spFilter !== k ? .25 : 1}"/>`; off += len; return a; }).join("");
    return `<div class="card"><div class="between" style="gap:8px"><h3 style="margin:0">Per categoria</h3>${me ? `<div class="seg"><button data-spmine="0" class="${spMine ? "" : "on"}">Gruppo</button><button data-spmine="1" class="${spMine ? "on" : ""}">La mia parte</button></div>` : ""}</div>
      ${sum ? `<div class="catchart"><div class="donut"><svg viewBox="0 0 132 132" aria-hidden="true"><circle r="${R}" cx="66" cy="66" stroke="var(--card-2)"/>${arcs}</svg><div class="mid"><small class="muted">${spMine ? "la tua parte" : "totale"}</small><b${eurF(sum).length > 11 ? ' style="font-size:.85rem"' : ""}>${eurF(sum)}</b></div></div>
        <div class="catrows">${rows.map(([k, v]) => { const c = catOf(k); return `<button class="catrow${spFilter === k ? " on" : ""}" data-fcat="${esc(k)}"><span class="sw" style="background:${c.col}">${c.html}</span><span class="nm">${esc(c.n)}</span><span><b>${eurF(v)}</b><span class="pc">${Math.round(v / sum * 100)}%</span></span></button>`; }).join("")}</div></div>
        <p class="small muted" style="margin:8px 0 0">Tocca una categoria per vedere solo quelle spese. I rimborsi non contano.</p>` : `<p class="small muted" style="margin:10px 0 0">Nessuna spesa a tuo carico per ora.</p>`}</div>`;
  }
  const eurF = v => fmtEur(v) + " €";
  // al centesimo, uguale per + e −: toFixed(6) toglie l'errore dei decimali (34,275 a volte è 34,27499…, a volte 34,27500…)
  const cent = v => Math.sign(v) * Math.round(+(Math.abs(v) * 100).toFixed(6)) / 100 || 0;
  const eurPM = v => { const r = Math.abs(v) < .0051 ? 0 : cent(v); return (r > 0 ? "+" : "") + eurF(r); };   // saldo: niente "+0,00" o "-0,00"; arrotonda allo stesso modo + e − (16,915 → +16,92 e −16,92); mezzo centesimo avanzato dopo un rimborso = in pari
  const avatar = (n, s = 26) => `<span class="avatar" style="width:${s}px;height:${s}px;font-size:${s * .42}px;background:${AVATAR[n] || "#888"}">${n[0]}</span>`;
  function balances() {
    const net = Object.fromEntries(T.viaggiatori.map(n => [n, 0]));
    let total = 0;
    for (const s of lists.spese) {
      if (s.del) continue;   // nel cestino: non conta
      const per = s.perChi?.length ? s.perChi : T.viaggiatori;
      net[s.pagatoDa] = (net[s.pagatoDa] || 0) + s.eur;
      for (const n of per) net[n] = (net[n] || 0) - s.eur / per.length;
      if (s.cat !== "rimborso") total += s.eur;
    }
    const cn = COPPIE.map(c => c.reduce((a, n) => a + (net[n] || 0), 0));
    return { net, total, cn };
  }
  function splitLabel(per) {
    if (!per?.length || per.length === 4) return "tutti e 4";
    const c = COPPIE.find(c => c.length === per.length && c.every(n => per.includes(n)));
    return c ? coupleName(c) : per.join(", ");
  }
  // ——— cestino e storia: una spesa eliminata non sparisce (del: { by, t }) e ogni modifica resta scritta (storia) ———
  const speseVive = () => lists.spese.filter(s => !s.del);
  const spImp = s => s.valuta === "JPY" ? fmtInt(s.importo) + " ¥" : eurF(s.importo);
  const quando = t => new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const conStoria = (s, a, c) => [...storiaDi(s), { a, by: me || "?", t: Date.now(), ...(c ? { c } : {}) }].slice(-20);
  // cosa è cambiato, già scritto come si legge (Firestore non accetta liste dentro liste: una voce per campo)
  function spDiff(a, b) {
    const rb = b.cat === "rimborso";   // per un rimborso le voci si chiamano come nella scheda
    const f = { Importo: spImp, [rb ? "Chi restituisce" : "Ha pagato"]: s => s.pagatoDa, [rb ? "A chi" : "Diviso tra"]: s => splitLabel(s.perChi), Descrizione: s => s.desc || "—", Categoria: s => catOf(s.cat).n, Giorno: s => s.data ? short(s.data) : "—" };
    return Object.entries(f).map(([k, fn]) => ({ k, da: fn(a), a: fn(b) })).filter(x => x.da !== x.a);
  }
  // quanto ci guadagna ognuno con una spesa (pagato − sua parte); eliminata = niente
  function spNet(s) {
    const out = {}; if (!s || s.del) return out;
    const per = s.perChi?.length ? s.perChi : T.viaggiatori;
    out[s.pagatoDa] = (out[s.pagatoDa] || 0) + s.eur;
    for (const n of per) out[n] = (out[n] || 0) - s.eur / per.length;
    return out;
  }
  // il cambio fa perdere soldi a qualcuno che non è chi lo fa → gli altri ricevono l'avviso
  const hurtsOthers = (a, b) => { const x = spNet(a), y = spNet(b); return T.viaggiatori.some(n => n !== me && (y[n] || 0) < (x[n] || 0) - .005); };
  // nel cestino senza la riga dell'eliminazione: l'ha tolta una modifica fatta offline da un altro (che scrive la sua storia)
  // o un ripristino di backup. Si rimette, dal campo "del", al suo posto nel tempo
  function storiaDi(s) {
    const st = s.storia || [], d = s.del;
    if (!d || st.some(x => x.a === "del" && x.by === d.by && Math.abs((x.t || 0) - d.t) < 6e4)) return st;
    const i = st.findIndex(x => (x.t || 0) > d.t), row = { a: "del", by: d.by, t: d.t, ...(d.backup && { bk: true }) };
    return i < 0 ? [...st, row] : [...st.slice(0, i), row, ...st.slice(i)];
  }
  function storiaHtml(s) {
    const o = s.cat === "rimborso" ? "o" : "a", verbo = { mod: "l'ha modificat" + o, del: "l'ha eliminat" + o, rip: "l'ha ripristinat" + o };
    const rows = [`<li><b>${esc(s.da || s.by || "?")}</b> l'ha aggiunt${o}${s.ts ? " · " + quando(s.ts) : ""}</li>`,
      ...storiaDi(s).map(x => `<li><b>${esc(x.by)}</b> ${verbo[x.a] || "l'ha cambiata"}${x.bk ? " (ripristino di un backup)" : ""}${x.t ? " · " + quando(x.t) : ""}${x.c?.length ? x.c.map(c => `<br><span class="muted">${esc(c.k)}: ${esc(c.da)} → <b>${esc(c.a)}</b></span>`).join("") : ""}</li>`)];
    return `<details class="perperson"${s.storia?.some(x => x.a === "mod") ? " open" : ""}><summary>Storia ${o === "o" ? "del rimborso" : "della spesa"}</summary><ul class="spstoria small">${rows.join("")}</ul></details>`;
  }
  async function restoreSpesa(s) {
    // costo di una prenotazione che intanto ne ha già un altro: uno solo per prenotazione, se no conta due volte
    const other = s.pren && spesaOf(s.pren), pr = other && lists.prenotazioni.find(x => x.id === s.pren);
    if (other && other.id !== s.id) {
      if (!(await ask({ title: "Sostituire il costo attuale?", text: `${pr ? `"${pr.titolo}"` : "Questa prenotazione"} ha già un costo (${spImp(other)}). Ripristinando questo (${spImp(s)}), quello attuale finisce nel cestino.`, ok: "Sostituisci", icon: "RotateCcw" }))) return;
      // mentre si decideva un altro l'ha già ripristinata: non si rimette di nuovo (e non si butta il costo giusto)
      const now = lists.spese.find(x => x.id === s.id);
      if (!now?.del) { rerender(); return toast(now ? `L'ha già ripristinata ${now.storia?.findLast(x => x.a === "rip")?.by || "qualcun altro"}` : "Intanto è stata tolta"); }
      s = now; trashPrenSpesa(s.pren);
    }
    const { del, ...rest } = s, back = putItem("spese", { ...rest, storia: conStoria(s, "rip") });
    if (hurtsOthers(s, back)) notifyOthers("spesa-rip", back);
    toast(s.cat === "rimborso" ? "Rimborso ripristinato ✓" : "Spesa ripristinata ✓"); rerender();
  }

  function renderSpese(back) {
    if (!code) { view.innerHTML = `${back}<h2>Spese</h2><p class="lead">Chi ha pagato cosa, e alla fine chi deve quanto a chi.</p>${needCodeBox("Le spese")}`; bindPcards(); return; }
    // codice appena inserito, offline: "0 € · siete in pari" sembrerebbe vero. Una spesa si può aggiungere lo stesso (+)
    if (!lists.spese.length && notArrived()) {
      view.innerHTML = `${back}<h2>Spese</h2><button id="adds" hidden aria-hidden="true"></button><p class="lead">Chi ha pagato cosa, e alla fine chi deve quanto a chi.</p><p class="empty">Le spese non sono ancora arrivate su questo telefono: serve la rete una volta. Poi ci sono anche offline.</p>`;
      $("#adds").onclick = () => editSpesa({}); return;
    }
    const { net, total, cn } = balances();   // cn: saldo di ogni coppia
    const debt = Math.abs(cn[0]) < .5 ? null : cn[0] > 0 ? [COPPIE[1], COPPIE[0], cn[0]] : [COPPIE[0], COPPIE[1], -cn[0]];
    const trash = lists.spese.filter(s => s.del).sort((a, b) => b.del.t - a.del.t);
    const othersT = Math.max(0, ...trash.filter(s => s.del.by !== me && Date.now() - s.del.t < 3 * 864e5).map(s => s.del.t));   // tolte dagli altri negli ultimi giorni: il cestino si apre da solo
    const trashOpen = spOpen.trash === null || othersT > spOpen.trashT ? othersT > 0 : spOpen.trash;
    // filtro su una categoria che intanto è sparita (eliminata da un altro, ultime spese nel cestino): si torna a tutte
    if (spFilter && (catOf(spFilter).k !== spFilter || !speseVive().some(s => s.cat !== "rimborso" && catOf(s.cat).k === spFilter))) spFilter = null;
    const items = speseVive().filter(s => !spFilter || catOf(s.cat).k === spFilter).sort((a, b) => (b.data || "").localeCompare(a.data || "") || (b.ts || 0) - (a.ts || 0));
    let lastD = null;
    // prenotazioni con più di un costo (aggiunto da due telefoni offline con una versione vecchia): contano doppio
    const byPren = {}; for (const s of speseVive()) if (s.pren) (byPren[s.pren] ||= []).push(s);
    const dups = Object.entries(byPren).filter(([, l]) => l.length > 1).map(([id, l]) => `<b>${esc(lists.prenotazioni.find(x => x.id === id)?.titolo || l[0].desc || "Una prenotazione")}</b> ha ${l.length} costi (${l.map(spImp).join(" e ")})`);
    view.innerHTML = `${back}<h2>Spese</h2><button id="adds" hidden aria-hidden="true"></button><p class="lead">Chi ha pagato cosa, e alla fine chi deve quanto a chi.</p>
      <div class="hero solid" style="min-height:0"><span class="kanji" aria-hidden="true">会計</span><div class="hero-in" style="min-height:190px">
        <span class="kicker">Spesa totale del gruppo</span><div class="big-n" style="font-size:${eurF(total).length > 11 ? "2.1rem" : "2.6rem"};white-space:nowrap" data-count="${total}" data-fmt="eur">${eurF(total)}</div>
        <p>${debt ? `<b>${coupleName(debt[0])}</b> devono <b>${eurF(cent(debt[2]))}</b> a ${coupleName(debt[1])}` : "Siete in pari 🤝"}</p>
      </div></div>
      <div class="card"><div class="between" style="margin-bottom:12px"><h3 style="margin:0">Saldo tra le coppie</h3>${debt ? `<button class="btn small" id="settle">${icon("HandCoins")} Segna rimborso</button>` : ""}</div>
        ${COPPIE.map((c, k) => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line)"><span class="avpair">${c.map(n => avatar(n, 28)).join("")}</span><span class="grow"><b>${coupleName(c)}</b></span><b style="font-size:1.05rem;color:${cn[k] > .5 ? "var(--ok)" : cn[k] < -.5 ? "var(--shu)" : "var(--muted)"}" data-count="${cn[k]}" data-fmt="eur±">${eurPM(cn[k])}</b></div>`).join("")}
        <p class="small muted" style="margin:8px 0 0">+ deve ricevere · − deve dare. Gli importi in yen sono convertiti al cambio del giorno in cui li inserite.</p>
        <details class="perperson" id="sp-pers"${spOpen.pers ? " open" : ""}><summary>Dettaglio per persona</summary>
          ${T.viaggiatori.map(n => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)">${avatar(n)}<span class="grow">${n}</span><span class="small" style="color:${net[n] > .5 ? "var(--ok)" : net[n] < -.5 ? "var(--shu)" : "var(--muted)"}">${eurPM(net[n])}</span></div>`).join("")}
          <p class="small muted" style="margin:6px 0 0">Conta chi ha anticipato dentro la coppia: tra voi due fate come preferite.</p>
        </details>
      </div>
      ${dups.length ? `<div class="card" style="border-left:4px solid var(--shu)"><b>${icon("Receipt")} Costo inserito due volte?</b><p class="small" style="margin:6px 0 0">${dups.join("<br>")}: contano tutti nei conti. Se è lo stesso pagamento, elimina quello in più.</p></div>` : ""}
      ${catCard()}
      ${spFilter ? `<div class="row" style="margin-top:14px"><span class="grow small muted">Solo le spese <b>${esc(catOf(spFilter).n)}</b></span><button class="chip on" id="spclr">Mostra tutte ✕</button></div>` : ""}
      ${items.length ? items.map(s => {
        const c = catOf(s.cat), cl = c.n;
        const head = (s.data || "") !== lastD ? `<h3>${s.data ? cap1(fmtDay(s.data, { weekday: "long", day: "numeric", month: "long" })) : "Senza data"}</h3>` : ""; lastD = s.data || "";
        return `${head}<div class="card spesa${s.id === freshId ? " fresh" : ""}" data-spesa="${s.id}"><div class="row">
          <span class="pic" style="--c:${c.col}">${c.html}</span>
          <div class="grow"><b>${esc(s.desc || cl)}</b><div class="small muted">${s.cat === "rimborso" ? `${esc(s.pagatoDa)} → ${esc(splitLabel(s.perChi))}` : `pagato da ${esc(s.pagatoDa)} · per ${esc(splitLabel(s.perChi))}`}${s.storia?.some(x => x.a === "mod") ? ` · <span class="spmod">${s.cat === "rimborso" ? "modificato" : "modificata"}</span>` : ""}</div></div>
          <div style="text-align:right"><b>${s.valuta === "JPY" ? fmtInt(s.importo) + " ¥" : eurF(s.importo)}</b>${s.valuta === "JPY" ? `<div class="small muted">${eurF(s.eur)}</div>` : ""}</div>
        </div></div>`;
      }).join("") : `<p class="empty">Nessuna spesa ancora. La prima cena a Shinjuku? 🍜</p>`}
      ${trash.length ? `<details class="perperson cestino" id="sp-trash"${trashOpen ? " open" : ""}><summary>${icon("Trash2")} Eliminate (${trash.length})</summary>
        <p class="small muted" style="margin:0 0 10px">Non contano nei conti. Se una è stata tolta per sbaglio, ripristinala: torna per tutti e quattro.</p>
        ${trash.map(s => { const c = catOf(s.cat); return `<div class="card spdel"><div class="row">
          <span class="pic" style="--c:${c.col}">${c.html}</span>
          <div class="grow"><b>${esc(s.desc || c.n)}</b><div class="small muted">${s.cat === "rimborso" ? `${esc(s.pagatoDa)} → ${esc(splitLabel(s.perChi))}` : `pagata da ${esc(s.pagatoDa)}`}${s.data ? " · " + short(s.data) : ""}</div><div class="small spmod">${s.cat === "rimborso" ? "eliminato" : "eliminata"} da ${esc(s.del.by)}${s.del.t ? " · " + quando(s.del.t) : ""}${s.del.backup ? " (ripristino di un backup)" : ""}</div></div>
          <div style="text-align:right"><b>${spImp(s)}</b><div><button class="btn small" data-sprip="${s.id}" style="margin-top:6px">${icon("RotateCcw")} Ripristina</button></div></div>
        </div></div>`; }).join("")}
      </details>` : ""}`;
    $("#sp-pers").ontoggle = e => { spOpen.pers = e.target.open; };
    const tr = $("#sp-trash"); if (tr) { spOpen.trash = trashOpen; spOpen.trashT = othersT; tr.ontoggle = () => { spOpen.trash = tr.open; }; }
    $$("[data-sprip]").forEach(b => b.onclick = () => { const s = lists.spese.find(x => x.id === b.dataset.sprip); if (s) restoreSpesa(s); });
    $("#adds").onclick = () => editSpesa({});
    $$("[data-fcat]").forEach(b => b.onclick = () => { spFilter = spFilter === b.dataset.fcat ? null : b.dataset.fcat; buzz(); keepScroll(render); });
    $("#spclr")?.addEventListener("click", () => { spFilter = null; keepScroll(render); });
    $$("[data-spmine]").forEach(b => b.onclick = () => { spMine = b.dataset.spmine === "1"; keepScroll(render); });
    $("#settle")?.addEventListener("click", () => editSpesa({ cat: "rimborso", desc: "Rimborso", valuta: "EUR", importo: cent(debt[2]), pagatoDa: me && debt[0].includes(me) ? me : debt[0][0], perChi: debt[1] }));
    $$("[data-spesa]").forEach(c => c.onclick = () => editSpesa(lists.spese.find(x => x.id === c.dataset.spesa)));
  }

  function editSpesa(s, quick) {
    const isNew = !s.id, today = todayJP();
    let st = { valuta: s.valuta || "JPY", pagatoDa: s.pagatoDa || me || T.viaggiatori[0], perChi: s.perChi?.length ? [...s.perChi] : [...T.viaggiatori], cat: s.cat ? catOf(s.cat).k : "cibo" };   // categoria eliminata intanto da un altro: si accende Altro
    const st0 = { ...st, desc: s.desc || "", data: s.data || (isNew ? today : "") };   // com'era all'apertura: si salvano solo i campi cambiati qui
    // chip delle categorie: fisse + create da voi + "Nuova"; tieni premuto su una vostra per eliminarla
    const drawCats = el => {
      const box = $("#s-cats", el); if (!box) return;
      box.innerHTML = Object.keys(SCAT).filter(k => k !== "rimborso").concat(lists.categorie.map(c => c.id)).map(k => { const c = catOf(k); return `<button class="chip" data-cat="${esc(k)}">${c.html} ${esc(c.n)}</button>`; }).join("")
        + `<button class="chip" id="nc-open">${icon("Plus")} Nuova</button>`;
      $$("[data-cat]", el).forEach(b => {
        b.onclick = () => { if (Date.now() - longT < 1500) return; st.cat = b.dataset.cat; draw(el); };   // il tocco che chiude una pressione lunga non sceglie la categoria
        if (!SCAT[b.dataset.cat]) { let t; b.addEventListener("pointerdown", () => { t = setTimeout(() => { longT = Date.now(); delCat(b.dataset.cat, el); }, 600); }); ["pointerup", "pointerleave", "pointercancel"].forEach(ev => b.addEventListener(ev, () => clearTimeout(t))); }
      });
      $("#nc-open", el).onclick = () => { const n = $("#s-newcat", el); n.hidden = !n.hidden; if (!n.hidden) $("#nc-n", el).focus(); };
      draw(el);
    };
    let longT = 0;
    // le spese nel cestino non si contano né si toccano: se tornano, una categoria che non c'è più vale Altro
    const delCat = async (k, el) => {
      buzz(); const c = catOf(k), used = speseVive().filter(x => x.cat === k).length;
      if (!(await ask({ title: `Eliminare "${c.n}"?`, text: used ? `${used === 1 ? "1 spesa passa" : used + " spese passano"} in "Altro".` : "Nessuna spesa la usa.", ok: "Elimina", danger: true }))) return;
      for (const x of speseVive().filter(x => x.cat === k)) putItem("spese", { ...x, cat: "altro" });
      delItem("categorie", k); if (st.cat === k) st.cat = "altro"; drawCats(el); pendingRemote = true;   // la pagina sotto si aggiorna alla chiusura
    };
    const draw = el => {
      $$("[data-val]", el).forEach(b => b.classList.toggle("on", b.dataset.val === st.valuta));
      $$("[data-paid]", el).forEach(b => b.classList.toggle("sel", b.dataset.paid === st.pagatoDa));
      $$("[data-per]", el).forEach(b => b.classList.toggle("sel", st.perChi.includes(b.dataset.per)));
      $$("[data-grp]", el).forEach(b => { const g = b.dataset.grp === "all" ? T.viaggiatori : COPPIE[+b.dataset.grp]; b.classList.toggle("on", g.length === st.perChi.length && g.every(n => st.perChi.includes(n))); });
      $$("[data-cat]", el).forEach(b => b.classList.toggle("on", b.dataset.cat === st.cat));
      $("#s-st", el).dataset.unsaved = JSON.stringify(st);   // anche i pulsanti contano come modifiche da non perdere chiudendo
      const imp = parseNum($("#s-imp", el).value, st.valuta === "JPY") || 0;
      // stesso importo in yen: vale l'euro salvato (cambio del giorno in cui è stata inserita), come nei conti
      const eur = st.valuta === "JPY" ? (s.valuta === "JPY" && s.importo === imp && s.eur ? s.eur : imp / rate()) : imp;
      $("#s-conv", el).textContent = imp ? (st.valuta === "JPY" ? `≈ ${eurF(eur)}` : `≈ ${fmtInt(imp * rate())} ¥`) + (st.perChi.length ? ` · ${eurF(eur / st.perChi.length)} a testa` : "") : "";
    };
    openSheet(`<div class="ttl"><span class="pic" style="--c:${s.cat === "rimborso" ? "var(--ok)" : "#7b4fa0"}">${icon(s.cat === "rimborso" ? "HandCoins" : "Receipt")}</span><h2>${s.cat === "rimborso" ? (isNew ? "Rimborso" : "Modifica rimborso") : isNew ? "Nuova spesa" : "Modifica spesa"}</h2></div>
      ${s.pren && lists.prenotazioni.some(x => x.id === s.pren) ? `<p class="small muted" style="margin:-4px 0 10px">${icon("BedDouble")} È il costo della prenotazione <b>${esc(lists.prenotazioni.find(x => x.id === s.pren).titolo)}</b>: cambiarlo qui lo cambia anche lì. <a href="#" id="s-pren" style="white-space:nowrap">Apri la prenotazione ›</a></p>` : ""}
      <label class="fl"><span>Descrizione</span><input id="s-desc" value="${esc(s.desc || "")}" placeholder="es. Cena izakaya" autocomplete="off" maxlength="80"></label>
      <div class="grid2" style="grid-template-columns:1fr auto;align-items:end">
        <label class="fl"><span>Importo</span><input id="s-imp" inputmode="decimal" value="${s.importo == null ? "" : String(s.importo).replace(".", ",")}" placeholder="0" style="font-size:1.3rem;font-weight:800"></label>
        <div class="seg" style="margin-bottom:12px"><button data-val="JPY">¥</button><button data-val="EUR">€</button></div>
      </div>
      <p class="small muted" id="s-conv" style="margin:-4px 0 10px"></p><i id="s-st" hidden></i>
      <div class="fl"><span>${s.cat === "rimborso" ? "Chi restituisce" : "Ha pagato"}</span><div class="whos">${T.viaggiatori.map(n => `<button data-paid="${n}">${avatar(n, 30)}${n}</button>`).join("")}</div></div>
      <div class="fl"><span>${s.cat === "rimborso" ? "A chi" : "Diviso tra"}</span>
        <div class="seg wide">${s.cat === "rimborso" ? "" : `<button data-grp="all">Tutti e 4</button>`}<button data-grp="0">${COPPIE[0].map(n => n[0]).join(" & ")}</button><button data-grp="1">${COPPIE[1].map(n => n[0]).join(" & ")}</button></div>
        <div class="whos multi">${T.viaggiatori.map(n => `<button data-per="${n}">${avatar(n, 30)}${n}</button>`).join("")}</div></div>
      ${s.cat === "rimborso" ? "" : `<div class="fl"><span>Categoria</span><div class="chips" id="s-cats" style="margin:0;padding:0;flex-wrap:wrap"></div>
        <div class="newcat" id="s-newcat" hidden><input id="nc-e" placeholder="🍡" maxlength="16" autocomplete="off" aria-label="Emoji"><input id="nc-n" placeholder="Nome, es. Onsen" maxlength="24" autocomplete="off"><button class="btn small primary" id="nc-ok">Crea</button></div></div>`}
      <label class="fl"><span>Giorno</span><input type="date" id="s-data" value="${s.data || (isNew ? today : "")}"></label>
      <div class="btns">${isNew ? `<button class="btn" data-close>Annulla</button>` : `<button class="btn" id="s-del" style="color:var(--shu)">${icon("Trash2")} Elimina</button>`}<button class="btn primary" id="s-save">Salva</button></div>
      ${isNew ? "" : storiaHtml(s)}
    `, el => {
      drawCats(el); draw(el);
      $("#s-pren", el)?.addEventListener("click", async e => { e.preventDefault(); const pr = lists.prenotazioni.find(x => x.id === s.pren); if (pr && await canLeave()) inSheet("push", () => editPren(pr)); });
      if (quick) $("#s-imp", el).focus();   // spesa veloce: si scrive subito l'importo
      if ($("#nc-ok", el)) $("#nc-ok", el).onclick = () => {
        const n = $("#nc-n", el).value.trim().slice(0, 24); if (!n) return toast("Scrivi il nome della categoria");
        if ([...Object.values(SCAT).map(x => x[1]), ...lists.categorie.map(c => c.n)].some(x => x.toLowerCase() === n.toLowerCase())) return toast("Esiste già");
        // solo la prima emoji, intera anche se è composta (👨‍👩‍👧, 🇯🇵, 👍🏽)
        const e = oneEmo($("#nc-e", el).value.trim());
        const used = lists.categorie.map(c => c.col), col = CCOL.find(x => !used.includes(x)) || CCOL[lists.categorie.length % CCOL.length];   // un colore non ancora usato
        const c = putItem("categorie", { id: "k" + uid(), n, e, col });
        st.cat = c.id; $("#nc-n", el).value = $("#nc-e", el).value = ""; $("#s-newcat", el).hidden = true; drawCats(el); toast(`Categoria "${n}" creata ✓`);
      };
      $("#s-imp", el).oninput = () => draw(el);
      $$("[data-val]", el).forEach(b => b.onclick = () => { st.valuta = b.dataset.val; draw(el); });
      $$("[data-paid]", el).forEach(b => b.onclick = () => { st.pagatoDa = b.dataset.paid; draw(el); });
      $$("[data-per]", el).forEach(b => b.onclick = () => { const n = b.dataset.per; st.perChi = T.viaggiatori.filter(x => x === n ? !st.perChi.includes(n) : st.perChi.includes(x)); draw(el); });   // sempre nell'ordine del viaggio: togliere e rimettere qualcuno non è una modifica
      $$("[data-grp]", el).forEach(b => b.onclick = () => { st.perChi = [...(b.dataset.grp === "all" ? T.viaggiatori : COPPIE[+b.dataset.grp])]; draw(el); });
      $("#s-save", el).onclick = () => {
        if (!sheetOpen()) return;   // già salvata: la scheda si sta chiudendo
        const importo = parseNum($("#s-imp", el).value, st.valuta === "JPY");
        if (!(importo > 0)) return toast(numHint($("#s-imp", el).value, st.valuta === "JPY"));
        if (!st.perChi.length) return toast(s.cat === "rimborso" ? "Scegli a chi va il rimborso" : "Scegli tra chi dividere");
        if (s.cat === "rimborso" && st.perChi.includes(st.pagatoDa)) return toast(`Chi restituisce non può essere anche in "A chi": togli ${st.pagatoDa}`);
        const eur = st.valuta === "JPY" ? (s.valuta === "JPY" && s.importo === importo && s.eur ? s.eur : importo / rate()) : importo;
        // si parte dalla spesa com'è adesso, non da quando si è aperta la scheda: se intanto un altro l'ha
        // eliminata resta nel cestino, e la storia scritta dagli altri non si perde
        const cur = isNew ? s : lists.spese.find(x => x.id === s.id) || s;
        const next = { ...cur, ts: cur.ts || Date.now(), da: cur.da || (isNew ? me : cur.by) || me || "?" };
        // solo i campi cambiati in questa scheda: quelli cambiati intanto dagli altri restano come li hanno lasciati
        const mine = { desc: $("#s-desc", el).value.trim(), data: $("#s-data", el).value, pagatoDa: st.pagatoDa, perChi: st.perChi, cat: st.cat };
        for (const k in mine) if (isNew || JSON.stringify(mine[k]) !== JSON.stringify(st0[k])) next[k] = mine[k];
        if (isNew || importo !== s.importo || st.valuta !== st0.valuta) Object.assign(next, { importo, valuta: st.valuta, eur: Math.round(eur * 100) / 100 });
        const c = isNew ? [] : spDiff(cur, next);
        if (c.length) next.storia = conStoria(cur, "mod", c);
        const saved = putItem("spese", next);
        if (isNew) notifyOthers("spesa", saved);
        else if (hurtsOthers(cur, saved)) notifyOthers("spesa-mod", saved, { c });
        closeSheet(); toast(cur.del ? `Intanto ${cur.del.by} l'ha eliminata: la modifica è salvata nel cestino` : s.cat === "rimborso" ? "Rimborso salvato ✓" : "Spesa salvata ✓"); rerender();
      };
      $("#s-del", el)?.addEventListener("click", async () => {
        const c0 = lists.spese.find(x => x.id === s.id) || s;
        const amt = c0.importo ? ` (${c0.valuta === "JPY" ? fmtInt(c0.importo) + " ¥" : eurF(c0.importo)})` : "";
        if (!(await ask({ title: `Eliminare "${c0.desc || catOf(c0.cat).n}"${amt}?`, text: "Finirà nel cestino delle Spese: da lì si può ripristinare.", ok: "Elimina", danger: true }))) return;
        const cur = lists.spese.find(x => x.id === s.id) || s;   // com'è adesso (vedi Salva)
        if (cur.del) { closeSheet(); rerender(); return toast(`L'ha già eliminata ${cur.del.by}: è nel cestino`); }
        const old = { ...cur }, gone = putItem("spese", { ...cur, da: cur.da || cur.by || "?", del: { by: me || "?", t: Date.now() }, storia: conStoria(cur, "del") });
        const n = hurtsOthers(old, gone) ? notifyOthers("spesa-del", gone, { wait: 5500 }) : null;
        closeSheet(); rerender();
        // "Annulla": si toglie solo l'eliminazione, partendo da com'è adesso (se intanto un altro l'ha modificata nel cestino, la modifica resta)
        toast(s.cat === "rimborso" ? "Rimborso nel cestino" : "Spesa nel cestino", () => {
          unNotify(n); const now = lists.spese.find(x => x.id === s.id), d = gone.storia.at(-1);
          if (now?.del?.t !== gone.del.t) return;   // intanto ripristinata (o eliminata di nuovo) da un altro
          const { del, ...rest } = now; putItem("spese", { ...rest, storia: (now.storia || []).filter(x => !(x.a === "del" && x.t === d.t && x.by === d.by)) }); rerender();
        });
      });
    });
  }

  // ——— NOTIFICHE ———
  // Le manda il servizio notifiche (Cloudflare, gratuito): l'app registra questo telefono in Firestore (viaggi/{codice}/push)
  // e gli segnala le spese e prenotazioni nuove; i promemoria a orario li decide il servizio da solo.
  const VAPID = "BIRse5R_V9V2eO33I-EUwgiO2zR6uYtwm2c-zn6xTvUBB5Ot5yig1WfJI0A5FYwL_JX55CtfcrzCwvmWLRLNVfM";
  const PREFS = [["spese", "Spese", "quando un altro aggiunge una spesa o un rimborso, o ne elimina o cambia uno e i conti cambiano"], ["pren", "Nuove prenotazioni", "hotel, voli, treni e biglietti aggiunti dagli altri"],
    ["bigl", "Biglietti da prenotare", "prima che aprano le vendite e vicino alla scadenza, finché non è spuntato"], ["part", "Prima di partire", "una settimana e il giorno prima, check-in del volo"],
    ["matt", "Ogni mattina in viaggio", "alle 8: tappe del giorno, meteo e hotel"], ["trasf", "Sera prima di un trasferimento", "alle 20: treno, orario e valigie"]];
  const pushOK = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
  const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
  async function whenSync() { for (let i = 0; i < 40 && !sync; i++) await new Promise(r => setTimeout(r, 250)); return sync; }
  async function savePush(sub, st) { const s = await whenSync(); s?.put("push", { id: st.sid, sub: JSON.stringify(sub), who: me || "", prefs: st.prefs }); }
  // cambio di chi usa il telefono: anche l'iscrizione alle notifiche passa al nome nuovo (prima solo al riavvio dell'app,
  // e intanto arrivavano a lui gli avvisi delle sue spese e non quelli per la persona di prima)
  function setMe(n) { if (n === me) return; me = n; LS.set("me", me); const st = LS.get("push", null); if (st && T.notifyUrl && pushOK() && code) currentSub().then(sub => sub && savePush(sub, st)); }
  async function currentSub() { try { return await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { return null; } }
  // ——— backup: file Excel da leggere + file .json per ripristinare tutto (modulo backup.js, caricato solo qui) ———
  const backupInfo = () => ({
    days: DAYS, viaggiatori: T.viaggiatori, coppie: COPPIE, zone: Object.fromEntries(ZONE.map(z => [z.id, z.nome])), catLuoghi: Object.fromEntries(Object.entries(CAT).map(([k, c]) => [k, c[2]])),
    prenota: window.PRENOTA || {}, daPrenotare: window.DA_PRENOTARE || [],
    // luoghi di Wanderlog com'erano all'origine: le modifiche fatte da voi sono nel backup e le applica backup.js
    luoghi: Object.fromEntries(LUOGHI.slice(0, BASE_N).map(p => [p.id, { ...BASE_ORIG.get(p.id), z: p.z, c: p.c, lat: p.lat, lng: p.lng, chiuso: p.chiuso, note: p.note, out: BASE_OUT.has(p.id) }])),
  });
  // rimette programma, spese, prenotazioni e luoghi come nel backup, per tutti: si scrive solo quello che è diverso.
  // I documenti allegati restano come sono (le immagini non sono nel backup)
  function applyBackup(B, b) {
    const pren0 = new Set(lists.prenotazioni.map(p => p.id));
    plan = cleanPlan(b.plan); booked = new Set(Array.isArray(b.booked) ? b.booked : []);
    savePlan();
    for (const name of B.RESTORE_LISTS) {
      if (name === "frasi" && !Array.isArray(b.lists.frasi)) continue;   // backup di prima della v228: le frasi restano
      const next = cleanList(name, b.lists[name] || []), ids = new Set(next.map(x => x.id)), now = new Map(lists[name].map(x => [x.id, x]));
      if (name === "spese") {   // le spese che il backup non ha finiscono nel cestino, non spariscono
        const t = Date.now(), del = { by: me || "?", t, backup: true };
        for (const x of now.values()) if (!ids.has(x.id)) next.push(x.del ? x : { ...x, del });
        // spese che il backup cambia: la storia resta quella di adesso, con una riga per il ripristino
        // (cosa cambia, chi e quando), così gli altri vedono perché la loro modifica non c'è più
        next.forEach((x, j) => {
          const old = now.get(x.id); if (!old || sig(old) === sig(x)) return;
          if (old.del && x.del) { next[j] = { ...x, del: old.del, storia: old.storia }; if (!old.storia) delete next[j].storia; return; }
          if (x.del) { next[j] = { ...x, del, storia: old.storia }; if (!old.storia) delete next[j].storia; return; }   // la riga dell'eliminazione la mostra storiaDi
          const c = spDiff(old, x), st = old.del ? [...storiaDi(old), { a: "rip", by: me || "?", t, bk: true, ...(c.length && { c }) }] : c.length ? [...storiaDi(old), { a: "mod", by: me || "?", t, bk: true, c }] : storiaDi(old);
          next[j] = { ...x, storia: st.slice(-20) }; if (!st.length) delete next[j].storia;
        });
      } else for (const id of now.keys()) if (!ids.has(id)) queueDel(name, id, now.get(id));
      // voci cambiate: nuovo codice di scrittura · voci uguali: resta quella di qui (con "w" e "at" del server, non quelli del backup)
      next.forEach((x, j) => {
        const old = now.get(x.id);
        if (sig(old) !== sig(x)) { next[j] = { ...x, w: uid() }; queuePut(name, next[j], old); } else next[j] = old;
      });
      lists[name] = next; LS.set(name, next);
    }
    // documenti delle prenotazioni che il backup non ha: non si vedono più ma restano da parte (bk) per 30 giorni,
    // anche sugli altri telefoni, così "Torna a com'era prima del ripristino" li ritrova (prima dopo un minuto si cancellavano)
    const live = new Set(lists.prenotazioni.map(p => p.id)), t = Date.now();
    lists.allegati = lists.allegati.map(a => {
      const keep = pren0.has(a.pren) && !live.has(a.pren), back = live.has(a.pren) && a.bk;
      if (!keep && !back) return a;
      const { bk, ...rest } = a, x = { ...(keep ? { ...a, bk: t } : rest), w: uid() };
      queuePut("allegati", x, a); return x;
    });
    LS.set("allegati", lists.allegati);
    mergeCustom();
  }
  const nOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const backupTxt = k => `${nOf(k.tappe, "tappa", "tappe")} in ${nOf(k.giorni, "giorno", "giorni")} · ${nOf(k.spese, "spesa", "spese")} · ${nOf(k.prenotazioni, "prenotazione", "prenotazioni")} · ${nOf(k.luoghi, "luogo aggiunto", "luoghi aggiunti")}${k.frasi ? " · " + nOf(k.frasi, "frase vostra", "frasi vostre") : ""}`;
  async function openBackup() {
    let B; try { B = await import("./backup.js"); } catch { return toast("Backup non disponibile: riapri l'app con la rete"); }
    const now = () => B.snapshot({ plan, booked, lists, by: me, app: APP_VERSION }), c = B.counts(now());
    const prev = LS.get("preRestore", null);
    openSheet(`<div class="ttl"><span class="pic" style="--c:#2e6fb0">${icon("Download")}</span><h2>Backup</h2></div>
      <p class="lead">Una copia di programma, spese, prenotazioni e luoghi: un file Excel da leggere (si apre anche in Fogli Google) e un file per ripristinare tutto. Salvali su Drive, File o mandateli via mail.</p>
      <div class="card small">${backupTxt(c)}</div>
      <button class="btn primary" id="bk-save" style="width:100%">${icon("Download")} Salva il backup</button>
      <h3>Ripristina</h3>
      <p class="small muted" style="margin-top:0">Riporta tutto com'era in un backup, per tutti e quattro. I documenti allegati non vengono toccati: quelli di prenotazioni che nel backup non ci sono restano da parte e tornano con "Torna a com'era".</p>
      <button class="btn" id="bk-load" style="width:100%">${icon("RotateCcw")} Ripristina da un file…</button><input type="file" id="bk-file" accept=".json,application/json" hidden>
      ${prev ? `<button class="btn" id="bk-undo" style="width:100%;margin-top:10px">${icon("Undo2")} Torna a com'era prima dell'ultimo ripristino</button>
        <p class="small muted">Copia del ${new Date(prev.creato).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>` : ""}`, el => {
      $("#bk-save", el).onclick = async () => {
        const b = now(), day = new Intl.DateTimeFormat("en-CA").format(new Date()), name = `Giappone2027-backup-${day}`;
        const files = [new File([B.xlsx(B.tables(b, backupInfo()))], name + ".xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
          new File([JSON.stringify(b)], name + ".json", { type: "application/json" })];
        try {
          // solo i file: con un titolo, "Salva su File" di iPhone salva anche un Testo.txt col titolo
          if (navigator.canShare?.({ files })) await navigator.share({ files });
          else for (const f of files) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
        } catch (err) { if (err?.name === "AbortError") return; toast("Non sono riuscito a salvare il backup"); return; }
        LS.set("lastBackup", Date.now()); toast("Backup salvato ✓"); buzz();
      };
      $("#bk-load", el).onclick = () => $("#bk-file", el).click();
      $("#bk-file", el).onchange = async e => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        const { b, err } = B.readBackup(await f.text()); if (err) return toast(err);
        const k = B.counts(b), d = new Date(b.creato), when = isNaN(d) ? "senza data" : "del " + d.toLocaleString("it-IT", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
        if (!await ask({ title: "Ripristinare questo backup?", text: `Backup ${when}${b.da ? ` (di ${b.da})` : ""}: ${backupTxt(k)}. Programma, spese, prenotazioni e luoghi tornano com'erano allora, per tutti e quattro.${!k.tappe && B.counts(now()).tappe ? " Attenzione: in questo backup non ci sono tappe, quindi il programma di adesso si svuota." : ""} Quello che c'è adesso resta salvato qui e si può riavere.`, ok: "Ripristina", danger: true, icon: "RotateCcw" })) return;
        LS.set("preRestore", now()); applyBackup(B, b);
        closeSheet(); rerender(); buzz(); toast("Backup ripristinato ✓");
      };
      $("#bk-undo", el)?.addEventListener("click", async () => {
        if (!await ask({ title: "Tornare a prima del ripristino?", text: "Programma, spese, prenotazioni e luoghi tornano com'erano subito prima dell'ultimo ripristino, per tutti e quattro.", ok: "Torna indietro", danger: true, icon: "Undo2" })) return;
        const p = LS.get("preRestore", null); if (!p) return;
        LS.set("preRestore", now()); applyBackup(B, p);
        closeSheet(); rerender(); buzz(); toast("Fatto: tutto com'era prima del ripristino");
      });
    });
  }
  function notifCard() {
    if (!T.notifyUrl) return;
    const st = LS.get("push", null), box = document.createElement("div"); box.className = "card"; box.id = "notif";
    const msg = t => `<div class="row"><span class="pic" style="--c:#d4442f">${icon("Sparkles")}</span><div class="grow"><b>Notifiche</b><div class="muted small">${t}</div></div></div>`;
    if (!pushOK()) box.innerHTML = msg(isIOS && !standalone ? "Per riceverle aggiungi l'app alla schermata Home (Condividi › Aggiungi alla schermata Home) e aprila da lì." : "Questo browser non le supporta.");
    else if (!code) box.innerHTML = msg("Serve prima il codice del viaggio (Accesso, qui sopra).");
    else if (Notification.permission === "denied") box.innerHTML = msg(isIOS ? "Bloccate. Per riattivarle: Impostazioni di iPhone › Notifiche › Giappone 2027." : "Bloccate. Riattivale dalle impostazioni del browser per questo sito.");
    else if (!st || Notification.permission !== "granted") {
      box.innerHTML = `${msg("Spese e prenotazioni degli altri, promemoria per biglietti, partenza, mattine e trasferimenti.")}<button class="btn primary" id="pushon" style="width:100%;margin-top:12px">${icon("Sparkles")} Attiva notifiche</button>`;
    } else {
      box.innerHTML = `<div class="between"><b>Notifiche attive</b><button class="btn small" id="pushtest">Prova</button></div>
        ${PREFS.map(([k, t, d]) => `<label class="check plain" style="margin-top:8px"><input type="checkbox" data-pref="${k}" ${st.prefs?.[k] !== false ? "checked" : ""}><span><b>${t}</b><br><small class="muted">${d}</small></span></label>`).join("")}
        <button class="btn" id="pushoff" style="width:100%;margin-top:12px;color:var(--shu)">Disattiva su questo telefono</button>`;
    }
    view.appendChild(box);
    $("#pushon", box)?.addEventListener("click", enablePush);
    $("#pushtest", box)?.addEventListener("click", async () => {
      try { const r = await fetch(T.notifyUrl + "/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, kind: "test", sid: st.sid }) }); toast(r.ok ? "Inviata: arriva tra pochi secondi" : "Non riuscita, riprova tra poco"); }
      catch { toast("Serve la connessione"); }
    });
    $$("[data-pref]", box).forEach(c => c.onchange = async () => { st.prefs = { ...st.prefs, [c.dataset.pref]: c.checked }; LS.set("push", st); const sub = await currentSub(); if (sub) savePush(sub, st); });
    $("#pushoff", box)?.addEventListener("click", async () => {
      const sub = await currentSub(); try { await sub?.unsubscribe(); } catch {}
      (await whenSync())?.del("push", st.sid); LS.set("push", null); toast("Notifiche disattivate"); rerender();
    });
  }
  async function enablePush() {
    try {
      if (await Notification.requestPermission() !== "granted") { toast("Permesso negato"); return rerender(); }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(VAPID) });
      const st = { sid: await sha(sub.endpoint), prefs: Object.fromEntries(PREFS.map(([k]) => [k, true])) };
      LS.set("push", st); await savePush(sub, st); buzz(); toast("Notifiche attive ✓"); rerender();
    } catch (err) { console.warn(err); toast("Non sono riuscito ad attivarle"); }
  }
  // all'avvio: tiene aggiornata l'iscrizione (il telefono può cambiarla) e il nome di chi la usa
  setTimeout(async () => {
    const st = LS.get("push", null); if (!st || !T.notifyUrl || !pushOK() || !code) return;
    const sub = await currentSub();
    if (!sub || Notification.permission !== "granted") { LS.set("push", null); return; }
    const sid = await sha(sub.endpoint); if (sid !== st.sid) { (await whenSync())?.del("push", st.sid); st.sid = sid; LS.set("push", st); }
    savePush(sub, st);
  }, 4000);
  // spese e prenotazioni nuove → avviso agli altri (in coda se si è offline, riparte appena torna la rete)
  let flushing = null, flushT = null, retryMs = 0;
  // spese eliminate/modificate/ripristinate ("spesa-del", "spesa-mod", "spesa-rip"): c = cosa è cambiato ·
  // wait: parte solo dopo qualche secondo, finché si può ancora annullare (resta in coda anche se si chiude l'app)
  // senza descrizione si manda il nome della categoria, come nella lista
  const notifItem = (it, c) => ({ id: it.id, desc: it.desc || (it.cat === "rimborso" ? "" : catOf(it.cat).n), importo: it.importo, valuta: it.valuta, eur: it.eur, pagatoDa: it.pagatoDa, perChi: it.perChi, cat: it.cat, da: it.da || "", ...(c?.length ? { c } : {}) });
  // spesa nuova: l'avviso aspetta un po' (parte subito se l'app va in sottofondo). Intanto le modifiche lo aggiornano
  // e se la spesa finisce nel cestino non parte niente: gli altri non sentono di una spesa che non c'è più
  const queuedAdd = id => LS.get("notifyQ", []).some(x => x.kind === "spesa" && x.item?.id === id);
  function addNotifyFollows(s) {
    if (!T.notifyUrl || !code) return;
    const q = LS.get("notifyQ", []), i = q.findIndex(x => x.kind === "spesa" && x.item?.id === s.id);
    if (i >= 0 && s.del) { addGone.set(s.id, q[i]); q.splice(i, 1); }
    else if (i >= 0) q[i] = { ...q[i], item: notifItem(s) };
    else if (!s.del && addGone.has(s.id)) { q.push({ ...addGone.get(s.id), item: notifItem(s), due: Date.now() + ADD_WAIT }); addGone.delete(s.id); }   // "Annulla" o ripristino
    else return;
    LS.set("notifyQ", q); flushNotify();
  }
  // le stesse spese cambiate da un altro telefono mentre l'avviso aspetta: eliminata → non parte (gli altri hanno già
  // l'avviso di chi l'ha eliminata), modificata → parte con i dati di adesso. Se poi la ripristina un altro, l'avviso
  // lo manda lui; se la ripristini tu riparte (addNotifyFollows)
  function addNotifyRemote(items) {
    const q = LS.get("notifyQ", []); let ch = false;
    for (let i = q.length - 1; i >= 0; i--) {
      const x = q[i]; if (x.kind !== "spesa") continue;
      const s = items.find(y => y.id === x.item?.id); if (!s) continue;
      if (s.del) { addGone.set(s.id, x); q.splice(i, 1); ch = true; continue; }
      const it = notifItem(s); if (JSON.stringify(it) !== JSON.stringify(x.item)) { q[i] = { ...x, item: it }; ch = true; }
    }
    if (ch) LS.set("notifyQ", q);
  }
  function notifyOthers(kind, it, { c, wait = 0 } = {}) {
    if (!T.notifyUrl || !code) return null;
    if (kind.startsWith("spesa-") && (queuedAdd(it.id) || addGone.has(it.id))) return null;   // gli altri non sanno ancora che c'è (vedi sopra)
    const item = kind.startsWith("spesa") ? notifItem(it, c) : { id: it.id, tipo: it.tipo, titolo: it.titolo, dal: it.dal, ora: it.ora };
    if (kind === "spesa") wait = ADD_WAIT;
    const n = uid();
    LS.set("notifyQ", [...LS.get("notifyQ", []), { n, kind, by: me || "Qualcuno", item, t: Date.now(), ...(wait ? { due: Date.now() + wait } : {}) }].slice(-30));
    flushNotify();
    return n;
  }
  const unNotify = n => { if (n) LS.set("notifyQ", LS.get("notifyQ", []).filter(x => x.n !== n)); };
  // now === true: parte anche quello che si potrebbe ancora annullare (vedi sotto, app in sottofondo)
  async function flushNotify(now) {
    if (flushing) { await flushing; return flushNotify(now); }   // uno alla volta: finito quello in corso si riguarda la coda
    flushing = (async () => {
      clearTimeout(flushT); flushT = null;
      if (!navigator.onLine || !T.notifyUrl || !code) return;   // offline: riparte con l'evento "online"
      const key = x => x.n || x.kind + x.t + x.item?.id, done = new Set(), tried = new Set();
      let fail = false;
      for (const x of LS.get("notifyQ", [])) {
        if (x.due > Date.now() && now !== true) continue;   // si può ancora annullare
        if (Date.now() - x.t > 2 * 864e5) { done.add(key(x)); continue; }   // dopo due giorni non ha più senso
        tried.add(key(x));
        // keepalive: la richiesta arriva anche se iOS ferma l'app subito dopo
        try { const r = await fetch(T.notifyUrl + "/notify", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, kind: x.kind, by: x.by, item: x.item }) }); if (r.status < 500) done.add(key(x)); else fail = true; } catch { fail = true; }
      }
      // si rilegge la coda: quello che è stato aggiunto o annullato intanto resta com'è
      const q = LS.get("notifyQ", []).filter(x => !done.has(key(x)));
      LS.set("notifyQ", q);
      // prossimo giro: quando finisce un'attesa per "Annulla" (subito se è finita mentre si inviava altro),
      // o dopo un errore (30 s, poi sempre più di rado fino a 10 min)
      retryMs = fail ? Math.min(retryMs * 2 || 3e4, 6e5) : 0;
      const wait = Math.min(...q.map(x => x.due > Date.now() ? x.due - Date.now() + 200 : !tried.has(key(x)) ? 0 : retryMs || Infinity));
      if (wait < Infinity) flushT = setTimeout(flushNotify, wait);
    })();
    try { await flushing; } finally { flushing = null; }
  }
  addEventListener("online", flushNotify); setTimeout(flushNotify, 3000);
  // l'app va in sottofondo: su iPhone si ferma e l'attesa per "Annulla" non finirebbe mai → l'avviso parte subito
  // e "Annulla" sparisce (la spesa resta nel cestino, si può sempre ripristinare). Al rientro si riguarda la coda.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") return flushNotify();
    if (!LS.get("notifyQ", []).some(x => x.due > Date.now())) return;
    if ($("#toast .undo")) $("#toast").hidden = true;
    flushNotify(true);
  });
  // avviso offline: l'app funziona lo stesso, le modifiche partono appena torna la rete
  let offT = null;
  function offPill(on) {
    $(".offpill")?.remove(); clearTimeout(offT);
    if (!on) return;
    const el = document.createElement("div"); el.className = "offpill"; el.innerHTML = `${icon("CloudOff")} Offline · i dati restano sul telefono`;
    document.body.appendChild(el); offT = setTimeout(() => el.remove(), 4500);
  }
  addEventListener("offline", () => offPill(true));
  addEventListener("online", () => { offPill(false); toast("Di nuovo online ✓"); sync?.wake?.(); });
  if (!navigator.onLine) setTimeout(() => offPill(true), 800);

  // diagnosi dei dati condivisi: cosa ha l'app, cosa c'è sul server, ultimo contatto ed eventuale errore
  function syncCard() {
    const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return !t ? "mai in questa sessione" : m < 1 ? "adesso" : m < 60 ? `${m} min fa` : `alle ${new Date(t).toTimeString().slice(0, 5)}`; };
    const voli = lists.prenotazioni.filter(p => p.tipo === "volo").length;
    view.insertAdjacentHTML("beforeend", `<div class="card" id="synccard"><b>Dati condivisi</b>
      <div class="muted small">Stato: ${syncStatus === "online" ? "collegato" : syncStatus === "offline" ? "offline" : syncStatus === "error" ? "errore" : "non avviato"} · ultimo contatto col server: ${ago(serverAt)}</div>
      <div class="muted small">Sul telefono: ${lists.prenotazioni.length} prenotazioni (${voli} voli), ${speseVive().length} spese${lists.spese.length > speseVive().length ? ` (+${lists.spese.length - speseVive().length} nel cestino)` : ""}</div>
      <div class="muted small" id="srvchk">Sul server: controllo…</div>
      ${syncErr ? `<div class="small" style="color:#d4442f">Errore: ${esc(syncErr)}</div>` : ""}
      <div class="btns"><button class="btn small" id="syncfix">${icon("RotateCcw")} Riscarica i dati dal server</button></div></div>`);
    const out = $("#srvchk"), F = window.FIREBASE;
    fetch(`https://firestore.googleapis.com/v1/projects/${F.projectId}/databases/(default)/documents/viaggi/${encodeURIComponent(code)}/prenotazioni?key=${F.apiKey}&pageSize=300`, { cache: "no-store" })
      .then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))
      .then(j => { const d = j.documents || [], v = d.filter(x => x.fields?.tipo?.stringValue === "volo").length; if (out.isConnected) out.textContent = `Sul server: ${d.length} prenotazioni (${v} voli)`; })
      .catch(e => { if (out.isConnected) out.textContent = `Sul server: non raggiungibile (${e.message || e})`; });
    $("#syncfix").onclick = async () => {
      if (!navigator.onLine) { toast("Serve la connessione"); return; }
      toast("Riscarico i dati…");
      try { await sync?.reset?.(); } catch (e) { console.warn(e); }
      location.replace(location.pathname + "?v=" + Date.now() + location.hash);
    };
  }

  // aggiornamento forzato: scarta la versione salvata dell'app (non le mappe né le foto) e ricarica
  async function forceUpdate() {
    toast("Scarico la versione nuova…");
    try {
      for (const k of await caches.keys()) if (!["jp27-mappe", "jp27-cdn", "jp27-docs"].includes(k)) await caches.delete(k);
      for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister();
    } catch {}
    location.replace(location.pathname + "?v=" + Date.now() + location.hash);
  }

  // ——— chi sei? ———
  const AVATAR = { "Niccolò": "#2b4c7e", "Antonella": "#b44d6f", "Miriam": "#1b8378", "Paolo": "#b5671c" };   // abbastanza scuri per l'iniziale bianca
  // Accesso: codice segreto del viaggio (protegge i dati condivisi) + chi sei.
  function askWho(needCode = !code) {
    let pick = me;
    openSheet(`
      <h2>${needCode ? "Benvenuti a bordo ✈️" : "Chi sei?"}</h2>
      <p class="lead">${needCode ? "Inserisci il codice del viaggio che vi siete passati: protegge programma, prenotazioni e spese." : "Così sappiamo chi ha fatto le modifiche."}</p>
      ${needCode ? `<input type="text" id="tcode" placeholder="Codice del viaggio" aria-label="Codice del viaggio"${(badCode || oldCode) && !code ? ' aria-invalid="true" aria-describedby="badcode"' : ""} enterkeyhint="go" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(code || badCode)}" style="font-weight:700;letter-spacing:.04em">
        ${(badCode || oldCode) && !code ? `<p class="small" id="badcode" style="color:var(--shu);margin:8px 0 0">${icon("KeyRound")} ${badCode ? (badCode === LS.get("dataCode", "") ? "Il server non accetta più questo codice, che prima funzionava: forse è stato cambiato. Chiedi agli altri quello nuovo." : "Non è il codice giusto: controlla maiuscole, minuscole e simboli.") : "Il codice del viaggio è cambiato: usa quello nuovo che vi siete passati."}</p>` : ""}` : ""}
      <div class="who">${T.viaggiatori.map(n => `<button data-who="${n}" class="${n === me ? "sel" : ""}" aria-pressed="${n === me}"><span class="avatar" aria-hidden="true" style="background:${AVATAR[n] || "#888"}">${n[0]}</span>${n}</button>`).join("")}</div>
      ${needCode ? `<div class="btns"><button class="btn ghost" data-close>Più tardi</button><button class="btn primary" id="enter">Entra</button></div>
        <p class="muted small" style="margin-top:12px">Senza codice l'app funziona lo stesso, ma solo su questo telefono e senza spese e prenotazioni condivise.</p>` : ""}`, el => {
      $$("[data-who]", el).forEach(b => b.onclick = () => {
        pick = b.dataset.who; $$("[data-who]", el).forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-pressed", x === b); });
        if (!needCode) { setMe(pick); closeSheet(); toast(`Ciao ${me}! 👋`); render(); }
      });
      // "Vai" sulla tastiera = Entra (sull'SE con la tastiera aperta Entra resta sotto)
      $("#tcode", el)?.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $("#tcode", el).blur(); $("#enter", el).click(); } });
      $("#enter", el)?.addEventListener("click", () => {
        const c = cleanCode($("#tcode", el).value);   // il codice distingue maiuscole e minuscole
        if (!c) return toast("Scrivi il codice del viaggio");
        if (!validCode(c)) return toast("Codice del viaggio non valido");
        if (!pick) return toast("Scegli chi sei");
        badCode = ""; oldCode = false; try { sessionStorage.removeItem("jp27:badCode"); } catch {}
        setMe(pick);
        const changed = c !== code, dc = LS.get("dataCode", ""), other = !!dc && dc !== c;   // other: i dati qui sono di un altro viaggio
        code = c; LS.set("code", c);
        closeSheet();
        LS.set("skipCode", false);
        if (other) { const old = sync; sync = null; Promise.resolve(old?.stop()).finally(() => { forgetTrip(); location.reload(); }); }
        // syncDead: Firestore fermato dopo un codice rifiutato non riparte nella stessa pagina
        else if (changed && (sync || syncDead)) location.reload(); else { startSync(); toast(`Ciao ${me}! 👋`); render(); }
      });
    }, () => {
      if (needCode && !code) {
        if (pick && pick !== me) { setMe(pick); render(); }   // il nome scelto resta anche con "Più tardi"
        LS.set("skipCode", true); toast("Puoi inserire il codice quando vuoi da Utility");
      }
    });
  }

  // ——— orologi ———
  // che Oggi si vede: giorno di Tokyo e se è già sera (dalle 21)
  let oggiKey = "";
  const oggiNow = () => todayJP() + (nowJP() >= "21:00" ? "|sera" : "");
  function tick() {
    const f = tz => new Date().toLocaleTimeString("it-IT", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
    $$("[data-clock]").forEach(el => { el.textContent = f(el.dataset.clock); });
    // con l'app aperta: a mezzanotte di Tokyo Oggi passa al giorno nuovo, alle 21 compare la sera.
    // Non sotto le dita: con un foglio aperto, una tappa in mano o la tastiera aperta si riprova al giro dopo
    const k = oggiNow(); if (k === oggiKey || document.hidden) return;
    const [tab] = (location.hash.slice(1) || "oggi").split("/");
    if (tab !== "oggi" && tab !== "giorni") { oggiKey = k; return; }   // le altre pagine non cambiano; tornando su Oggi si ricostruisce
    if (sheetOpen() || reordering || document.activeElement?.matches?.("input, textarea, select")) return;
    oggiKey = k;   // prima di ridisegnare: Oggi richiama tick() mentre si disegna, e senza questo ridisegnerebbe all'infinito
    rerender();
  }
  setInterval(tick, 30e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(tick, 300); });

  // ——— router ———
  const TABS = [["oggi", "Sun", "Oggi"], ["giorni", "CalendarDays", "Giorni"], ["luoghi", "MapPin", "Luoghi"], ["mappa", "Map", "Mappa"], ["utility", "LayoutGrid", "Utility"]];
  const nav = $("#tabs");
  nav.innerHTML = `<span class="tab-ind" aria-hidden="true"><i class="tint"></i><i class="glass"><span class="lens-row">${TABS.map(([k, ic, t]) => `<span data-tab="${k}">${icon(ic)}${t}</span>`).join("")}</span></i><i class="shine"></i></span>`
    + TABS.map(([k, ic, t]) => `<a href="#${k}" data-tab="${k}">${icon(ic)}${t}</a>`).join("")
    + `<label class="haptic" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>`;
  const ind = $(".tab-ind", nav), tint = $(".tint", ind), glass = $(".glass", ind), shine = $(".shine", ind), row = $(".lens-row", ind);
  const rowItems = $$(".lens-row span", ind), haptic = $(".haptic", nav);
  const tabLinks = () => $$("a", nav);

  // ——— Lente "liquid glass" della barra in basso ———
  // Stato fisico: posizione x (molla sottosmorzata = rimbalzo), "pressione" p 0→1 (crescita della lente).
  const L = { x: 0, vx: 0, tx: 0, p: 0, vp: 0, tp: 0, raf: 0, last: 0, hit: null };
  const POS = { k: 420, c: 26 }, PRESS = { k: 340, c: 17 };
  function syncInd(instant) {
    const on = $("a.on", nav); if (!on) return;
    L.tx = on.offsetLeft; if (instant) { L.x = L.tx; L.vx = 0; }
    kick();
  }
  function kick() { if (!L.raf) { L.last = performance.now(); L.raf = requestAnimationFrame(frame); } }
  function frame(now) {
    let dt = Math.min(0.05, (now - L.last) / 1000); L.last = now;
    while (dt > 0) {   // passi piccoli = molla stabile
      const h = Math.min(dt, 1 / 240); dt -= h;
      L.vx += (POS.k * (L.tx - L.x) - POS.c * L.vx) * h; L.x += L.vx * h;
      L.vp += (PRESS.k * (L.tp - L.p) - PRESS.c * L.vp) * h; L.p += L.vp * h;
    }
    draw();
    const settled = Math.abs(L.tx - L.x) < .2 && Math.abs(L.vx) < 2 && Math.abs(L.tp - L.p) < .002 && Math.abs(L.vp) < .02;
    if (settled && !drag.on) { L.x = L.tx; L.p = L.tp; draw(); L.raf = 0; return; }
    L.raf = requestAnimationFrame(frame);
  }
  function draw() {
    const a0 = tabLinks()[0]; if (!a0) return;
    const tabW = a0.offsetWidth, rowH = nav.clientHeight - 12, p = Math.max(0, L.p);
    const w = tabW + 22 * p, h = rowH + 20 * p;
    const left = L.x - (w - tabW) / 2, top = 6 - 10 * p;
    // deformazione "gelatina": si allunga nella direzione del moto e si schiaccia in altezza
    const st = Math.min(Math.abs(L.vx) / 2600, .24) * (.35 + .65 * Math.min(1, p + .3));
    const pressSquish = (L.p - L.tp) * -.06;   // piccola oscillazione mentre cresce/si sgonfia
    ind.style.width = w + "px"; ind.style.height = h + "px";
    ind.style.transform = `translate(${left}px, ${top}px) scale(${1 + st + pressSquish}, ${1 - st * .55 - pressSquish})`;
    const g = Math.min(1, p * 1.4);
    tint.style.opacity = 1 - g; glass.style.opacity = g; shine.style.opacity = g;
    // ingrandimento: copia delle voci dentro la lente, scalata attorno al centro della lente
    const M = 1 + .22 * p, cx = L.x + tabW / 2;
    row.style.width = nav.clientWidth - 12 + "px"; row.style.height = rowH + "px"; row.style.top = 6 - top + "px";
    row.style.transformOrigin = `${cx - 6}px 50%`;
    row.style.transform = `translateX(${6 - left}px) scale(${M})`;
    nav.style.scale = 1 + .03 * p;
    const hit = tabLinks().reduce((b, a) => Math.abs(a.offsetLeft + tabW / 2 - cx) < Math.abs(b.offsetLeft + tabW / 2 - cx) ? a : b);
    if (hit !== L.hit) {
      L.hit = hit;
      rowItems.forEach(s => s.classList.toggle("hit", s.dataset.tab === hit.dataset.tab));
      if (drag.on) buzz();
    }
  }
  // feedback aptico: su iOS 18+ il toggle di un <input switch> fa vibrare il telefono
  function buzz() { if (navigator.userActivation && !navigator.userActivation.isActive) return; try { haptic.click(); } catch {} navigator.vibrate?.(8); }

  const drag = { on: false, pid: null, x0: 0, timer: 0, tapA: null };
  addEventListener("resize", () => syncInd(true));
  (() => {
    const tabW = () => tabLinks()[0].offsetWidth;
    const localX = e => e.clientX - nav.getBoundingClientRect().left;
    const clampX = x => Math.max(6, Math.min(nav.clientWidth - tabW() - 6, x));
    const nearest = cx => tabLinks().reduce((b, a) => Math.abs(a.offsetLeft + tabW() / 2 - cx) < Math.abs(b.offsetLeft + tabW() / 2 - cx) ? a : b);
    function begin(e) {
      if (drag.on) return; drag.on = true; clearTimeout(drag.timer);
      L.tp = 1; L.tx = clampX(localX(e) - tabW() / 2); kick();
    }
    function finish(ok) {
      clearTimeout(drag.timer);
      const wasDrag = drag.on, a = wasDrag ? nearest(L.tx + tabW() / 2) : drag.tapA;
      drag.on = false; drag.pid = null;
      if (!ok || !a) { L.tp = 0; syncInd(); return; }
      L.tx = a.offsetLeft;
      if (wasDrag) L.tp = 0;
      else { L.tp = .55; setTimeout(() => { L.tp = 0; kick(); }, 140); }   // tocco: piccolo "respiro" della goccia
      kick();
      // cambia pagina al frame successivo, così l'animazione parte senza scatti
      requestAnimationFrame(() => setTimeout(() => go("#" + a.dataset.tab), 0));
    }
    nav.addEventListener("pointerdown", e => {
      if (drag.pid !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
      drag.pid = e.pointerId; drag.x0 = e.clientX; drag.tapA = e.target.closest("a");
      try { nav.setPointerCapture(drag.pid); } catch {}
      const ev = { clientX: e.clientX };
      drag.timer = setTimeout(() => begin(ev), 170);   // tieni premuto → la goccia diventa lente
    });
    nav.addEventListener("pointermove", e => {
      if (e.pointerId !== drag.pid) return;
      if (!drag.on && Math.abs(e.clientX - drag.x0) > 6) begin(e);
      if (drag.on) { L.tx = clampX(localX(e) - tabW() / 2); kick(); }
    });
    nav.addEventListener("pointerup", e => { if (e.pointerId === drag.pid) finish(true); });
    nav.addEventListener("pointercancel", e => { if (e.pointerId === drag.pid) finish(false); });
    nav.addEventListener("click", e => { if (e.detail !== 0 && !e.target.closest(".haptic")) e.preventDefault(); });
    nav.addEventListener("contextmenu", e => e.preventDefault());
  })();

  // memoria delle pagine (come le app con le schede in basso): tornando su una pagina già vista, se nel frattempo
  // non è cambiato niente si rimette quella di prima, con foto già pronte e senza ricostruirla
  const pages = new Map();   // indirizzo → { frag, stamp }
  let shown = null;          // { key, stamp } della pagina sullo schermo
  const stampNow = () => `${dataVer}|${todayJP()}|${new Date().getHours()}|${code ? 1 : 0}|${me}|${isDark()}`;
  function stashPage() {
    // la mappa e i giorni non si tengono in memoria: un giorno si ricostruisce in pochi millisecondi e così fila dei
    // giorni, pagina e giorno selezionato restano sempre allineati anche cambiando giorno di corsa
    if (!shown || shown.key.startsWith("#mappa") || shown.key.startsWith("#giorni") || !view.firstChild) { shown = null; return; }
    progRest?.();
    const frag = document.createDocumentFragment(); while (view.firstChild) frag.appendChild(view.firstChild);
    pages.delete(shown.key); pages.set(shown.key, { frag, stamp: shown.stamp });
    while (pages.size > 6) pages.delete(pages.keys().next().value);   // al massimo 6 pagine in memoria
    shown = null;
  }
  let restored = false;
  function render() {
    let [tab, sub, sub2] = (location.hash.slice(1) || "oggi").split("/");
    if (!TABS.some(t => t[0] === tab)) { tab = "oggi"; sub = sub2 = undefined; history.replaceState(null, "", "#oggi"); }   // indirizzo sconosciuto
    const key = location.hash || "#oggi";
    if (shown && shown.key !== key) stashPage(); else shown = null;
    view.classList.remove("full");
    document.body.classList.toggle("on-map", tab === "mappa");
    setHead();
    // come su iOS: una pagina aperta da un'altra tab (es. Prenotazioni da Oggi) lascia accesa quella di partenza
    const fromTab = isSub(key) && !isSub(subFrom) ? subFrom.slice(1).split("/")[0] : tab;
    const navTab = TABS.some(t => t[0] === fromTab) ? fromTab : tab;
    tabLinks().forEach(a => a.classList.toggle("on", a.dataset.tab === navTab));
    syncInd(!L.raf && L.x === 0);
    oggiKey = oggiNow();   // prima di disegnare: renderOggi chiama tick(), che altrimenti ridisegnerebbe subito un'altra volta
    const kept = pages.get(key); pages.delete(key);
    restored = !!kept && kept.stamp === stampNow();
    if (restored) { view.replaceChildren(kept.frag); if (tab === "oggi") tick(); }
    else ({ oggi: renderOggi, giorni: () => renderGiorni(sub), luoghi: renderLuoghi, mappa: renderMappa, utility: () => renderUtility(sub, sub2) }[tab] || renderOggi)();
    shown = { key, stamp: stampNow() }; oggiKey = oggiNow();
    watchTitle();
    // Spese: pulsante "+ Spesa" in basso a destra, a portata di pollice (anche su iPhone grandi)
    let fab = $("#fab");
    if (key === "#utility/spese" && code) {   // senza codice la pagina chiede il codice: il + non farebbe niente
      if (!fab) { fab = document.createElement("button"); fab.id = "fab"; fab.className = "fab"; fab.innerHTML = `${icon("Plus")}<span>Spesa</span>`; fab.setAttribute("aria-label", "Aggiungi una spesa"); fab.onclick = () => { buzz(); $("#adds")?.click(); }; document.body.appendChild(fab); }
      fab.hidden = false; document.body.classList.add("has-fab");
    } else { if (fab) fab.hidden = true; document.body.classList.remove("has-fab"); }
  }
  // altezza della testata come variabile CSS: si scrive solo se cambia (scriverla ricalcola lo stile di tutta la pagina)
  let headPx = "";
  function setHead() { const v = ($(".top")?.offsetHeight || 60) + "px"; if (v !== headPx) { headPx = v; document.documentElement.style.setProperty("--head", v); } }
  // titolo compatto nella testata quando quello grande della pagina scorre via
  let pageTitle = null;
  // testata: "‹ indietro" o la data a sinistra, azione principale (+) a destra, titolo piccolo al centro
  function watchTitle() {
    const [tab] = (location.hash.slice(1) || "oggi").split("/"), top = $(".top");
    const back = $("#view > a.back"), act = $("#view [data-top]");
    pageTitle = $("#view > h2, #view > .between > h2");
    $("#tbl").innerHTML = tab === "oggi" ? `<span class="tbdate">${fmtDay(todayJP(), { weekday: "long", day: "numeric", month: "long" }).replace(/^./, c => c.toUpperCase())}</span>`
      : back ? `<a class="tbback" href="${back.getAttribute("href")}">${icon("ChevronLeft")}<span>${esc(back.textContent.trim())}</span></a>` : "";
    $("#tbact").innerHTML = act ? `<button class="tbplus" aria-label="${esc(act.textContent.trim())}">${icon("Plus")}</button>` : "";
    if (act) $("#tbact button").onclick = () => { buzz(); act.click(); };
    $("#ctitle").textContent = pageTitle ? pageTitle.textContent.trim() : tab === "oggi" ? "" : (TABS.find(t => t[0] === tab)?.[2] || "");
    top.classList.toggle("always", !pageTitle && tab !== "oggi");
    checkTitle();
  }
  function checkTitle() {
    const top = $(".top"), on = !!pageTitle?.isConnected && pageTitle.getBoundingClientRect().bottom < top.offsetHeight;
    if (top.classList.contains("compact") !== on) top.classList.toggle("compact", on);
  }
  SC.addEventListener("scroll", checkTitle, { passive: true });
  function rerender() {
    dataVer++; const [tab] = (location.hash.slice(1) || "oggi").split("/");
    if (tab === "mappa") return refreshMap();   // la mappa resta (zoom e filtro): si aggiornano puntine e schede del giorno
    if (canVT() && !sheetOpen() && $(LIST_SEL)) runVT("update", () => keepScroll(render), true);
    else keepScroll(render);
  }
  // è un'app: niente zoom della pagina con due dita (iOS ignora user-scalable=no, serve bloccarlo a mano).
  // La mappa resta libera: ha il suo zoom
  const onMap = e => !!e.target?.closest?.(".mapwrap, .mapel");
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, e => { if (!onMap(e)) e.preventDefault(); }, { passive: false });
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  // indietro come nelle app con la barra in basso: risale solo dentro la sezione (Utility › Spese → Utility),
  // non salta mai da una sezione all'altra; sulla pagina principale di una sezione non fa nulla
  const backTarget = () => isSub(location.hash) ? (isSub(subFrom) ? "#utility" : subFrom) : null;
  // Come in iOS: col dito dal bordo sinistro la pagina segue il dito e sotto si vede già quella di prima
  // (leggermente spostata e in ombra). Lasciando, finisce il movimento e la pagina di prima resta lì così com'è,
  // senza una seconda animazione; se il gesto è corto torna tutto a posto.
  let backCommit = null;   // chiude il gesto quando la navigazione è avvenuta (vedi navigate)
  if (standalone) (() => {
    let x0 = null, y0 = 0, dx = 0, on = null, vx = 0, lx = 0, lt = 0, under = null, busy = false;
    const W = () => innerWidth, ease = "cubic-bezier(.32, .72, 0, 1)";
    const top = $(".top");
    // pagina di prima costruita in un livello sotto quella attuale, nella posizione in cui l'avevi lasciata
    function buildUnder(to) {
      const u = document.createElement("div"); u.className = "under"; u.inert = true; u.setAttribute("aria-hidden", "true");
      u.style.paddingTop = (top?.offsetHeight || 0) + "px";
      const m = document.createElement("main"); u.appendChild(m); document.body.insertBefore(u, SC);
      if (to.startsWith("#mappa")) return u;   // la mappa non si prepara sotto: si vede lo sfondo
      const kept = pages.get(to);
      if (kept && kept.stamp === stampNow()) { pages.delete(to); m.appendChild(kept.frag); }
      else {
        const keep = document.createDocumentFragment(); while (view.firstChild) keep.appendChild(view.firstChild);
        const full = view.classList.contains("full"), [tab, sub, sub2] = to.slice(1).split("/");
        try { ({ oggi: renderOggi, giorni: () => renderGiorni(sub), luoghi: renderLuoghi, utility: () => renderUtility(sub, sub2) }[tab] || renderOggi)(); } catch (err) { console.warn(err); }
        while (view.firstChild) m.appendChild(view.firstChild);
        view.appendChild(keep); view.classList.toggle("full", full);
      }
      m.style.transform = `translateY(${-(scrollMem[to] || 0)}px)`;
      return u;
    }
    function paint(x) {
      const p = Math.min(1, x / W());
      view.style.transform = `translate3d(${x}px,0,0)`;
      under.style.transform = `translate3d(${(p - 1) * 30}%,0,0)`; under.style.setProperty("--dim", String(.12 * (1 - p)));
      if (top) { top.querySelector(".tb-l").style.opacity = top.querySelector(".ctitle").style.opacity = String(1 - Math.min(1, p * 1.6)); }
    }
    function reset() {
      view.classList.remove("backswipe"); view.style.transition = view.style.transform = ""; if (!sheetOpen()) SC.classList.remove("locked");
      if (top) top.querySelector(".tb-l").style.opacity = top.querySelector(".ctitle").style.opacity = "";
      under?.remove(); under = null; busy = false;
    }
    document.addEventListener("touchstart", e => {
      const t = e.touches[0];
      if (busy || e.touches.length > 1 || t.clientX > 24 || onMap(e) || sheetOpen() || !$("#big").hidden || $(".fviewer, .viewer") || !backTarget()) { x0 = null; return; }   // visori a schermo intero: il gesto è loro
      x0 = t.clientX; y0 = t.clientY; dx = 0; on = null; vx = 0; lx = t.clientX; lt = performance.now();
      document.addEventListener("touchmove", move, { passive: false });   // solo durante questo gesto: lo scroll normale resta fluido
    }, { passive: true });
    function move(e) {
      if (x0 == null) return;
      const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
      if (on === null && (Math.abs(mx) > 6 || Math.abs(my) > 6)) {
        on = mx > Math.abs(my);
        if (on) { under = buildUnder(backTarget()); view.classList.add("backswipe"); view.style.transition = "none"; SC.classList.add("locked"); }   // niente scorrimento in verticale insieme
      }
      if (!on) { if (on === false) x0 = null; return; }
      e.preventDefault();
      const now = performance.now(); if (now > lt) { vx = vx * .4 + (t.clientX - lx) / (now - lt) * .6; lx = t.clientX; lt = now; }
      dx = Math.max(0, mx); paint(dx);
    }
    const settle = (x, done) => {
      const ms = Math.round(Math.max(160, Math.min(320, Math.abs(x - dx) / Math.max(.9, Math.abs(vx)))));
      view.style.transition = `transform ${ms}ms ${ease}`; under.style.transition = `transform ${ms}ms ${ease}`;
      if (top) top.querySelectorAll(".tb-l, .ctitle").forEach(el => el.style.transition = `opacity ${ms}ms`);
      paint(x); setTimeout(done, ms + 20);
    };
    function end() {
      document.removeEventListener("touchmove", move);
      if (x0 == null || !on || !under) { x0 = null; return; }
      x0 = null; busy = true;
      const go_ = dx > W() * .35 || (vx > .45 && dx > 30);
      if (!go_) { settle(0, reset); return; }
      buzz();
      settle(W(), () => {
        // la pagina di prima diventa quella vera senza ricostruirla: stessi elementi, stessa posizione
        const to = backTarget(), m = under.firstChild, frag = document.createDocumentFragment(); while (m.firstChild) frag.appendChild(m.firstChild);
        if (frag.firstChild) pages.set(to, { frag, stamp: stampNow() });
        backCommit = () => { reset(); };
        go(to);
        setTimeout(() => { if (backCommit) { backCommit(); backCommit = null; } }, 900);   // rete di sicurezza
      });
    }
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
  })();

  // tastiera aperta: la barra in basso si nasconde (su Android salirebbe sopra la tastiera)
  const isTyping = el => el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !/checkbox|radio|button|submit|range/.test(el.type)));
  document.addEventListener("focusin", e => { if (isTyping(e.target)) document.body.classList.add("kb"); });
  document.addEventListener("focusout", () => setTimeout(() => { if (!isTyping(document.activeElement)) document.body.classList.remove("kb"); }, 80));
  // tastiera aperta su iPhone: copre il fondo dello schermo ma la pagina non si accorcia, e le schede (attaccate in basso)
  // finivano sotto la tastiera quando sono corte (es. un solo risultato nella ricerca). Le schede seguono la parte visibile
  // dello schermo (visualViewport): stanno sopra la tastiera e, se non ci stanno, scorrono dentro
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      // scheda che si sta chiudendo: la tastiera che scende la spostava in basso di colpo a metà animazione (scatto con le
      // schede corte, es. due risultati di ricerca). Si aggiorna appena è chiusa (closeSheet richiama fitViewport)
      if (sheet.classList.contains("closing")) return;
      const r = document.documentElement.style;
      // senza un campo attivo la tastiera non c'è: si usa tutto lo schermo. iOS a volte lascia visualViewport "accorciato"
      // dopo che la tastiera è scesa (o con lo zoom): la scheda restava alta a metà schermo, tagliata, con la pagina visibile sotto
      if (!isTyping(document.activeElement)) { r.removeProperty("--vv-h"); r.removeProperty("--vv-top"); document.body.classList.remove("kb-up"); return; }
      const h = Math.round(vv.height), top = Math.round(vv.offsetTop);
      r.setProperty("--vv-h", h + "px"); r.setProperty("--vv-top", top + "px");
      document.body.classList.toggle("kb-up", innerHeight - h > 120);   // tastiera aperta (non la sola barra di Safari)
      const a = document.activeElement;
      if (sheetOpen() && isTyping(a) && sheetCard.contains(a)) a.scrollIntoView({ block: "nearest" });
    };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); fit(); fitViewport = fit;
    // campo lasciato: non si aspetta il "resize" di iOS (a volte non arriva) per tornare a tutto schermo
    document.addEventListener("focusout", () => setTimeout(fit, 120));
  }

  // tastiera giusta per ogni campo: "Cerca" nelle ricerche, maiuscola iniziale nei testi, "Fine" negli importi
  new MutationObserver(() => $$("input:not([data-kb]), textarea:not([data-kb])").forEach(i => {
    i.dataset.kb = 1;
    if (i.type === "search") i.enterKeyHint = "search";
    else if (i.inputMode === "decimal" || i.type === "number") i.enterKeyHint = "done";
    else if ((i.type === "text" || i.tagName === "TEXTAREA") && !i.hasAttribute("autocapitalize")) i.setAttribute("autocapitalize", "sentences");
  })).observe(document.body, { childList: true, subtree: true });

  // riaperta dopo un po' (o il giorno dopo): si aggiorna da sola, come un'app
  let shownDay = todayJP(), hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 2000) sync?.wake?.();   // dati freschi appena si torna nell'app
    const newDay = todayJP() !== shownDay, long = hiddenAt && Date.now() - hiddenAt > 20 * 60e3;
    shownDay = todayJP();
    if ((newDay || long) && !sheetOpen()) { const [tab] = (location.hash.slice(1) || "oggi").split("/"); if (tab === "oggi" || tab === "giorni") rerender(); }
  });

  // effetto pressione come nelle app native: compare solo quando è davvero un tocco, non quando il dito
  // appoggiato inizia a scorrere la pagina (con :active le card si "accendevano" anche scorrendo)
  const PRESSABLE = ".fab, .doc, .ucard, .qa, .dchip, .chip, .mini, .prep, .mcard, .chapter, .lres button, .whos button, .who button, .addgrid button, .dayact > *, .iconbtn, .seg button, .card.pcard, .card.spesa, .nextstop .row, .gcard, .place, .btn, .urow, label.check, .phrase";
  let press = null;
  const unpress = (keep = 0) => { if (!press) return; clearTimeout(press.t); const el = press.el; press = null; setTimeout(() => el.classList.remove("pressed"), keep); };
  document.addEventListener("pointerdown", e => {
    unpress();
    if (e.pointerType === "mouse" && e.button) return;
    const el = e.target.closest(PRESSABLE); if (!el || el.disabled || el.closest(".dragging, .swiping")) return;
    // un attimo di attesa: se nel frattempo il dito si muove è uno scorrimento, e non si accende niente
    press = { el, x: e.clientX, y: e.clientY, t: setTimeout(() => el.classList.add("pressed"), 60) };
  }, { passive: true });
  document.addEventListener("pointermove", e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { press.el.classList.remove("pressed"); unpress(); } }, { passive: true });
  document.addEventListener("pointerup", () => { if (!press) return; press.el.classList.add("pressed"); unpress(110); }, { passive: true });   // tocco veloce: si vede comunque
  document.addEventListener("pointercancel", () => { if (press) { press.el.classList.remove("pressed"); unpress(); } }, { passive: true });
  addEventListener("scroll", () => { if (press) { press.el.classList.remove("pressed"); unpress(); } }, { passive: true, capture: true });
  // vibrazione leggera quando si spunta qualcosa
  document.addEventListener("change", e => { if (e.target.matches?.('input[type="checkbox"]') && !e.target.closest(".haptic")) buzz(); });
  // ogni pagina ricorda dov'eri arrivato; entrare in una sottopagina scorre da destra, tornare da sinistra
  const scrollMem = {}, scrollAt = {};
  // riaperta dopo che iOS l'ha chiusa in sottofondo: torna alla pagina di prima se è passata meno di mezz'ora
  // (dopo, si riparte da Oggi; un link o una notifica portano comunque dove dicono)
  { const lp = LS.get("lastPage"); if ((location.hash || "#oggi") === "#oggi" && lp?.h && lp.h !== "#oggi" && Date.now() - lp.at < 30 * 60e3) history.replaceState(null, "", lp.h); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") LS.set("lastPage", { h: lastHash, at: Date.now() }); });
  let lastHash = location.hash || "#oggi";
  function navKind(from, to) {
    const [ta, sa] = from.slice(1).split("/"), [tb, sb] = to.slice(1).split("/");
    if (tb === "mappa" || ta === "mappa") return "fade";
    if (isSub(from) && to === subFrom) return "pop";
    if (ta !== tb) return "tab";
    if (tb === "giorni") { const a = DAYS.indexOf(sa || selDay), b = DAYS.indexOf(sb || selDay); return a === b ? "tab" : b > a ? "next" : "prev"; }
    if (!sa && sb) return "push";
    if (sa && !sb) return "pop";
    return "tab";
  }
  function restoreScroll(y) { SC.scrollTop = y; if (y && Math.abs(SC.scrollTop - y) > 2) [80, 250].forEach(ms => setTimeout(() => { if (SC.scrollTop < y) SC.scrollTop = y; }, ms)); }
  function navigate() {
    if (!isSub(location.hash)) subPushed = false;   // indietro di sistema da una sottopagina: non si è più "dentro"
    layers.length = 0;   // la pagina cambia: le schede aperte si chiudono
    closeFoglio?.();
    for (const c of [...openAsks]) c();
    closeSheet(true, true); hideBig(true);
    if (maybeImport()) return;
    // un tocco durante uno scorrimento di pagina: lo scorrimento finisce subito (altrimenti resterebbe sullo schermo
    // la "fotografia" della pagina di prima sopra quella nuova)
    vtRun?.skipTransition?.();
    const to = location.hash || "#oggi", kind = navKind(lastHash, to);
    if (!lastHash.startsWith("#mappa")) { scrollMem[lastHash] = SC.scrollTop; scrollAt[lastHash] = Date.now(); }
    // ferma l'inerzia della pagina di prima (su iPhone continuerebbe a scorrere la pagina nuova)
    SC.style.overflowY = "hidden"; setTimeout(() => { SC.style.overflowY = ""; }, 30);
    lastHash = to;
    view.classList.remove("enter", "nav-push", "nav-pop", "nav-next", "nav-prev", "nav-fade");
    const day = kind === "next" || kind === "prev", sx = day ? $("#strip")?.scrollLeft : null;
    const back = kind === "tab" || kind === "pop";   // si torna dove si era: niente salto in cima prima di riposizionarsi
    const show = () => {
      if (!to.startsWith("#mappa") && !back) SC.scrollTop = 0;
      render();
      // cambio giorno: la fila dei giorni resta esattamente dov'era (i giorni non si spostano sotto il dito);
      // scorre solo se il giorno scelto è fuori vista, ad esempio con "Giorno N ›" o lo scorrimento sulla copertina
      const st = day && $("#strip"); if (st && sx != null) {
        st.scrollLeft = sx;
        const on = $(".on", st), pad = 16;
        if (on) { const x = on.getBoundingClientRect().left - st.getBoundingClientRect().left + st.scrollLeft, l = x - pad, r = x + on.offsetWidth + pad - st.clientWidth;
          const goal = l < st.scrollLeft ? l : r > st.scrollLeft ? r : null;
          if (goal != null) st.scrollTo({ left: goal, behavior: reduceMotion() ? "auto" : "smooth" }); }
      }
      if (!to.startsWith("#mappa") && back) restoreScroll(scrollMem[location.hash || "#oggi"] || 0);
      // una sottopagina (Spese, Prenotazioni…) lasciata da poco si riapre dov'era, non in cima
      else if (isSub(to) && Date.now() - (scrollAt[to] || 0) < 10 * 60e3) restoreScroll(scrollMem[to] || 0);
      if (!restored) playIntro();
    };
    // come su iPhone: le schede in basso cambiano all'istante; entrare/uscire da una pagina (o passare al giorno dopo)
    // fa scorrere la pagina intera, con la tecnica nativa di Safari (View Transitions) quando c'è
    // il giorno dopo/prima non è una pagina nuova: titolo e fila dei giorni restano fermi, scorre solo il contenuto
    // (animazione sugli elementi veri, interrompibile: si può cambiare giorno di nuovo in qualunque momento)
    const slide = kind === "push" || kind === "pop" || kind === "next" || kind === "prev";
    if (backCommit) { const f = backCommit; backCommit = null; show(); f(); return; }   // indietro col dito: già animato
    if (day) slideDay(kind === "next" ? 1 : -1, show);
    else if (slide && canVT()) runVT(kind, show);
    else {
      show();
      if (slide || kind === "fade") { void view.offsetWidth; view.classList.add("enter", "nav-" + kind); }
    }
  }
  // ——— cambio giorno: il giorno vecchio esce da un lato mentre il nuovo entra dall'altro, come le pagine di un'app ———
  // Niente "fotografie" (View Transitions): si animano gli elementi veri, quindi i tocchi arrivano sempre e un nuovo
  // cambio ferma all'istante quello in corso e riparte da dove si è
  let dayAnim = null;
  function slideDay(dir, update) {
    dayAnim?.stop();
    const strip = $("#strip"), old = [...view.children].filter(n => n !== strip);
    const oldTop = old[0]?.getBoundingClientRect().top;   // dov'era sullo schermo il giorno vecchio (anche scorso in fondo)
    update();
    if (reduceMotion() || !old.length || !$("#strip")) return;
    const fresh = [...view.children].filter(n => n.id !== "strip");
    if (!fresh.length) return;
    const vr = view.getBoundingClientRect(), fr = fresh[0].getBoundingClientRect();
    const ghost = document.createElement("div");
    ghost.className = "dayghost"; ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
    // la pagina torna in cima per il giorno nuovo: il vecchio esce restando dove lo si guardava (es. le ultime tappe
    // con "Giorno N ›"), non ricomincia dalla copertina; tagliato sotto la fila dei giorni, che non copre
    ghost.style.cssText = `left:${fr.left - vr.left}px;width:${fr.width}px;top:${fr.top - vr.top}px;height:${Math.max(0, SC.getBoundingClientRect().bottom - fr.top)}px;overflow:hidden`;
    const inner = document.createElement("div"); inner.style.marginTop = `${Math.min(0, (oldTop ?? fr.top) - fr.top)}px`;
    old.forEach(n => { n.removeAttribute?.("id"); n.querySelectorAll?.("[id]").forEach(e => e.removeAttribute("id")); });
    inner.append(...old); ghost.append(inner); view.append(ghost); view.classList.add("sliding");
    const W = view.clientWidth, o = { duration: 340, easing: "cubic-bezier(.32, .72, 0, 1)" };
    const anims = [ghost.animate([{ transform: "translate3d(0,0,0)" }, { transform: `translate3d(${-dir * W}px,0,0)` }], { ...o, fill: "forwards" }),
      ...fresh.map(n => n.animate([{ transform: `translate3d(${dir * W}px,0,0)` }, { transform: "translate3d(0,0,0)" }], o))];
    const h = { stop() { anims.forEach(a => a.cancel()); ghost.remove(); view.classList.remove("sliding"); if (dayAnim === h) dayAnim = null; } };
    dayAnim = h;
    anims[0].finished.then(() => h.stop(), () => {});
  }

  // ——— transizioni native (View Transitions): pagine che scorrono e liste che si riordinano da sole ———
  // niente transizioni finché c'è la schermata d'avvio: testata e barra (con view-transition-name) verrebbero disegnate sopra di lei
  const canVT = () => !!document.startViewTransition && !reduceMotion() && !document.hidden && !document.getElementById("boot");
  let vtRun = null;
  function runVT(type, update, keys) {
    vtRun?.skipTransition?.();
    const r = document.documentElement; r.dataset.vt = type;
    if (keys) nameItems(keys);
    // l'aggiornamento della pagina non deve mai dipendere dall'animazione: se Safari non la fa partire subito
    // (telefono che non sta disegnando, altra transizione in corso) si salta e si aggiorna comunque
    let done = false;
    const apply = () => { if (done) return; done = true; update(); if (keys) nameItems(keys); };
    const t = vtRun = document.startViewTransition(apply);
    setTimeout(() => { if (!done) { t.skipTransition?.(); apply(); if (vtRun === t) { vtRun = null; delete r.dataset.vt; if (keys) nameItems(null); } } }, 250);
    t.ready.catch(() => {});   // transizione saltata (es. un tocco durante lo scorrimento): non è un errore
    t.finished.finally(() => { if (vtRun === t) { vtRun = null; delete r.dataset.vt; if (keys) nameItems(null); } });
  }
  // gli elementi delle liste (tappe, spese, prenotazioni, biglietti, luoghi) ricevono un nome: così, quando la lista
  // cambia, ognuno scivola nella nuova posizione, quelli nuovi compaiono e quelli tolti spariscono
  const LIST_SEL = "#view .tl > li, #view .card.spesa, #view .card.pcard, #view #booklist > .check, #view .place[data-place], #view .gcard[data-place]";
  const itemKey = el => el.dataset.spesa || el.dataset.pren || el.dataset.place || el.querySelector("[data-place],[data-book],[data-stop]")?.dataset.place
    || el.querySelector("[data-book]")?.dataset.book || el.querySelector("[data-stop]")?.dataset.stop || "";
  function nameItems(on) {
    const seen = new Set();
    for (const el of $$(LIST_SEL)) {
      const k = on && itemKey(el), n = k && "it-" + k.replace(/[^\w-]/g, "_");
      if (!n || seen.has(n) || seen.size > 60 || el.offsetParent === null) { el.style.viewTransitionName = ""; continue; }
      seen.add(n); el.style.viewTransitionName = n;
    }
  }
  // indietro/avanti di sistema: cambia pagina se l'indirizzo è cambiato (una volta sola, chiunque arrivi prima)
  // in Safari (non dalla schermata Home) lo scorrimento indietro di sistema ha già la sua animazione: niente seconda
  const syncNav = e => { if ((location.hash || "#oggi") !== lastHash) { if (e?.hasUAVisualTransition && !backCommit) backCommit = () => {}; navigate(); } };
  addEventListener("hashchange", syncNav); addEventListener("popstate", syncNav);

  applyTheme();
  // cambio ¥/€ aggiornato all'avvio e quando si torna nell'app (serve anche alle spese), al massimo ogni 12 ore
  refreshRate();
  addEventListener("visibilitychange", () => { if (!document.hidden) refreshRate(); });
  // dimensione del testo come in Impostazioni › Schermo e luminosità › Dimensioni testo di iPhone
  function textScale() {
    if (!CSS.supports?.("font", "-apple-system-body") || !navigator.maxTouchPoints) return;   // solo iPhone/iPad (sul Mac la misura è diversa)
    const probe = document.createElement("span"); probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden"; probe.textContent = "x";
    document.body.appendChild(probe); const px = parseFloat(getComputedStyle(probe).fontSize); probe.remove();
    const r = px ? Math.min(1.3, Math.max(.9, px / 17)) : 1;   // 17 = dimensione standard di iPhone; limiti perché l'impaginazione regga
    document.documentElement.style.fontSize = Math.abs(r - 1) < .01 ? "" : 16 * r + "px";
    setHead();
  }
  textScale();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") textScale(); });
  if (standalone) setTimeout(keepData, 4000);   // dalla schermata Home iPhone concede subito la protezione dei dati

  // foto a schermo intero: due dita per ingrandire, doppio tocco per zoom, trascina giù per chiudere
  // src: una foto o, per i documenti, l'elenco delle pagine (si sfogliano col dito di lato). opts: { title, share(k) → Blob }
  function openViewer(src, small, opts = {}) {
    const srcs = Array.isArray(src) ? src : [src], many = srcs.length > 1;
    const titleOf = k => (typeof opts.title === "function" ? opts.title(k) : opts.title) || "";
    let cur = 0;
    const v = document.createElement("div"); v.className = "viewer";
    v.innerHTML = `<img src="${srcs[0]}" alt="">${opts.title || many ? `<div class="vbar"><b>${esc(titleOf(0))}</b>${many ? `<span class="vcount">1 / ${srcs.length}</span>` : ""}</div>` : ""}
      ${opts.share && navigator.share ? `<button class="vx vshare" aria-label="Condividi">${icon("Share2")}</button>` : ""}<button class="vx" aria-label="Chiudi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>`;
    document.body.appendChild(v);
    const img = $("img", v); if (small) img.onerror = () => { const m = img.src.replace("/1920px-", "/1280px-"); if (m !== img.src) return void (img.src = m); img.onerror = null; img.src = small; };   // foto originale più piccola: prova 1280, poi quella della scheda (Wikimedia dà solo misure fisse)
    let s = 1, tx = 0, ty = 0, st = null, lastTap = 0;
    const apply = anim => { img.style.transition = anim ? "transform .25s cubic-bezier(.32, .72, 0, 1)" : "none"; img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`; };
    const page = d => {   // pagina accanto: esce di lato e la nuova entra dall'altro
      const n = cur + d; if (n < 0 || n >= srcs.length) { tx = 0; apply(true); return; }
      cur = n; buzz(); img.src = srcs[cur]; tx = d * innerWidth * .4; apply(false); requestAnimationFrame(() => { tx = 0; apply(true); });
      const c = $(".vcount", v); if (c) c.textContent = `${cur + 1} / ${srcs.length}`;
      const b = $(".vbar b", v); if (b) b.textContent = titleOf(cur);
    };
    const close = () => { if (v.classList.contains("out")) return; v.classList.add("out"); document.removeEventListener("keydown", key); setTimeout(() => { v.remove(); img.removeAttribute("src"); opts.onClose?.(); }, 200); };
    const key = e => { if (e.key === "Escape") close(); else if (many && e.key === "ArrowRight") page(1); else if (many && e.key === "ArrowLeft") page(-1); };
    const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2 - innerWidth / 2, y: (t[0].clientY + t[1].clientY) / 2 - innerHeight / 2 });
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    v.addEventListener("touchstart", e => {
      if (e.target.closest(".vx")) return;
      const t = e.touches;
      if (t.length === 2) { const m = mid(t); st = { d: dist(t), s, lx: (m.x - tx) / s, ly: (m.y - ty) / s }; return; }
      if (t.length !== 1) return;
      const now = Date.now();
      if (now - lastTap < 280) {   // doppio tocco: ingrandisce dove tocchi, o torna normale
        if (s > 1) { s = 1; tx = ty = 0; } else { const x = t[0].clientX - innerWidth / 2, y = t[0].clientY - innerHeight / 2; s = 2.5; tx = -x * 1.5; ty = -y * 1.5; }
        apply(true); st = null; lastTap = 0; return;
      }
      st = { x: t[0].clientX, y: t[0].clientY, tx, ty, axis: null, t0: now };
    }, { passive: true });
    v.addEventListener("touchmove", e => {
      e.preventDefault(); const t = e.touches; if (!st) return;
      if (t.length === 2 && st.d) { const m = mid(t); s = Math.min(5, Math.max(1, st.s * dist(t) / st.d)); tx = m.x - st.lx * s; ty = m.y - st.ly * s; apply(); return; }
      if (t.length === 1 && st.x != null) {
        const dx = t[0].clientX - st.x, dy = t[0].clientY - st.y; if (Math.hypot(dx, dy) > 8) st.moved = true;
        if (s > 1) { tx = st.tx + dx; ty = st.ty + dy; }
        else {
          if (!st.axis && Math.hypot(dx, dy) > 8) st.axis = many && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
          if (st.axis === "x") { tx = dx; ty = 0; }   // sfoglia le pagine
          else if (st.axis === "y") { tx = 0; ty = Math.max(0, dy); v.style.background = `rgba(0,0,0,${1 - Math.min(.7, ty / 300)})`; }
        }
        apply();
      }
    }, { passive: false });
    // ingrandita: l'immagine non si può spingere fuori dallo schermo
    const clamp = () => { const mx = Math.max(0, (img.offsetWidth * s - innerWidth) / 2), my = Math.max(0, (img.offsetHeight * s - innerHeight) / 2); tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty)); };
    v.addEventListener("touchend", e => {
      if (e.touches.length) { st = null; return; }
      // un tocco (non uno sfoglio né una trascinata) può essere il primo di un doppio tocco
      lastTap = st && st.x != null && !st.moved && Date.now() - st.t0 < 300 ? Date.now() : 0;
      if (s > 1.02) { const ox = tx, oy = ty; clamp(); if (ox !== tx || oy !== ty) apply(true); }
      if (s <= 1.02) {
        if (st?.axis === "x" && Math.abs(tx) > 60) { page(tx < 0 ? 1 : -1); st = null; return; }
        if (ty > 110) return close();
        s = 1; tx = ty = 0; v.style.background = ""; apply(true);
      }
      st = null;
    });
    v.addEventListener("click", async e => {
      if (e.target.closest(".vshare")) {
        const b = await opts.share(cur).catch(() => null); if (!b) return;
        const name = `${((opts.fileName ? opts.fileName(cur) : titleOf(cur)) || "documento").replace(/[\\/:*?"<>|]+/g, " ").trim()}${many ? " " + (cur + 1) : ""}.jpg`;
        try { await navigator.share({ files: [new File([b], name, { type: "image/jpeg" })] }); } catch {}
        return;
      }
      if (e.target.closest(".vx") || (!("ontouchstart" in window) && e.target === v)) close();
    });
    document.addEventListener("keydown", key);
  }
  document.addEventListener("click", e => { const c = e.target.closest(".cover[data-full]"); if (c && !e.target.closest("a")) openViewer(c.dataset.full, c.dataset.small); });

  // tieni premuto: menu Copia sul testo da leggere; niente menu/anteprima su pulsanti, link, foto e schede toccabili
  document.addEventListener("contextmenu", e => { if (e.target.closest("a, img, button, label, .tabs, .place, .tl li, .ph, .cover, .viewer") && !e.target.closest("input, textarea, .copiabile")) e.preventDefault(); });
  if (!maybeImport()) render();
  // schermata d'avvio: sfuma appena la prima schermata è disegnata (prima restava almeno 1,5 s anche con l'app già pronta).
  // iPhone, app dalla Home: iOS apre la finestra più corta (812 invece di 874 punti) e la allarga dopo ~250 ms (al primo
  // avvio va anche avanti e indietro), spostando la barra delle schede: si aspetta la finestra piena e almeno 300 ms,
  // così il salto resta coperto; al massimo 900 ms, poi sfuma comunque
  (() => {
    const out = () => requestAnimationFrame(() => requestAnimationFrame(() => window.__bootOut?.()));
    const iphoneHome = () => navigator.standalone && innerHeight > innerWidth && innerWidth === Math.min(screen.width, screen.height);
    if (!iphoneHome()) return out();
    const full = () => !iphoneHome() || innerHeight >= Math.max(screen.width, screen.height);
    const check = () => { if (performance.now() >= 900 || (performance.now() >= 300 && full())) out(); else setTimeout(check, 50); };
    check();
  })();
  // la sincronizzazione (Firebase, ~525 KB) parte dopo la prima schermata: l'app compare subito con i dati del telefono
  (window.requestIdleCallback || (f => setTimeout(f, 200)))(() => startSync(), { timeout: 800 });
  setTimeout(preloadMaps, 2500);
  setTimeout(() => { if (navigator.onLine) OfflineMap.warmup?.().catch(() => {}); }, 5000);
  if (!me || (!code && window.FIREBASE && !LS.get("skipCode", false))) setTimeout(() => askWho(), 600);

  // aggiornamenti: quando arriva una nuova versione compare un avviso con "Aggiorna"
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").then(reg => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
      setInterval(check, 30 * 60e3);
    }).catch(() => {});
    navigator.serviceWorker.addEventListener("message", e => { if (typeof e.data?.goto === "string") go(e.data.goto || "#oggi"); });   // tocco su una notifica
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || $("#upd")) return;
      const b = document.createElement("div"); b.id = "upd"; b.className = "upd";
      b.innerHTML = `${icon("Sparkles")}<span class="grow">Nuova versione disponibile</span><button class="btn small primary">Aggiorna</button>`;
      b.querySelector("button").onclick = () => location.reload();
      document.body.appendChild(b);
    });
  }
})();
