(() => {
  const F = __FOOT__;
  const g = id => document.getElementById(id);
  const f = (x, d = 0) => x.toFixed(d).replace(".", ",");
  const MAXG = 10;
  g("ftUpd").textContent = new Date(F.updated).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  g("ftAcc").textContent = f(F.acc * 100) + " %";
  g("ftN").textContent = F.n_test.toLocaleString("fr-FR");
  g("ftL").innerHTML = F.order.map(k => `<option value="${k}">${F.leagues[k].name} · ${F.leagues[k].country}</option>`).join("");

  // Recalibrage des % d'événements (data/calib.json, voir src/calib.py) : appliqué avant match seulement, pas en direct.
  let CALIB = {};
  if (window.fetch) fetch("data/calib.json").then(r => r.ok ? r.json() : {}).then(j => { CALIB = (j && j.curves) || {}; if (cur) render(); }).catch(() => {});
  const cal = (ev, p) => {
    const c = CALIB["Foot|" + ev]; if (!c || p == null) return p;
    const X = c.x, Y = c.y; if (p <= X[0]) return Y[0]; if (p >= X[X.length - 1]) return Y[Y.length - 1];
    let k = 1; while (X[k] < p) k++; const t = X[k] === X[k - 1] ? 1 : (p - X[k - 1]) / (X[k] - X[k - 1]); return Y[k - 1] + t * (Y[k] - Y[k - 1]);
  };

  let L = null, T = {}, games = [], meanD = 0;
  const pois = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
  // buts attendus ramenés un peu vers la moyenne du championnat : testé sur la saison 2025-26 (5 100 matchs),
  // le modèle brut surestimait « plus de 1,5 but » dans les matchs offensifs et « moins de 3,5 buts » dans les matchs fermés
  const SHRINK = 0.75;
  function shrink(Lg, lam, mu) {
    if (!Lg || !Lg.teams) return [lam, mu];
    if (Lg._m === undefined) { let s = 0, n = 0; for (const h of Lg.teams) for (const a of Lg.teams) if (h !== a) { s += Math.exp(h.att + a.dfn + Lg.home) + Math.exp(a.att + h.dfn); n++; } Lg._m = n ? s / n : 0; }
    const t = lam + mu; if (!Lg._m || !t) return [lam, mu];
    const f = Math.pow(Lg._m / t, 1 - SHRINK); return [lam * f, mu * f];
  }
  function matrix(h, a) {
    const home = g("ftN0").checked ? 0 : L.home;
    const [lam, mu] = shrink(L, Math.exp(h.att + a.dfn + home), Math.exp(a.att + h.dfn));
    const m = []; let tot = 0;
    for (let i = 0; i <= MAXG; i++) { m.push([]); for (let j = 0; j <= MAXG; j++) {
      let p = pois(i, lam) * pois(j, mu);
      if (i === 0 && j === 0) p *= 1 - lam * mu * L.rho; else if (i === 0 && j === 1) p *= 1 + lam * L.rho;
      else if (i === 1 && j === 0) p *= 1 + mu * L.rho; else if (i === 1 && j === 1) p *= 1 - L.rho;
      m[i].push(p); tot += p; } }
    for (const r of m) for (let j = 0; j <= MAXG; j++) r[j] /= tot;
    return { m, lam, mu };
  }
  const sum = (m, fn) => { let s = 0; for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) if (fn(i, j)) s += m[i][j]; return s; };

  let curKey = null, curGame = null;
  function setLeague(k, keepTeams) {
    L = F.leagues[k]; curKey = k;
    g("ftCupNote").hidden = !L.cup;
    T = Object.fromEntries(L.teams.map(t => [t.name, t]));
    meanD = L.teams.reduce((s, t) => s + t.dfn, 0) / L.teams.length;
    const opts = [...L.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.name}">${t.name}</option>`).join("");
    g("ftA").innerHTML = opts; g("ftB").innerHTML = opts;
    const now = Date.now();
    const sod = new Date(); sod.setHours(0, 0, 0, 0);   // les matchs du jour restent visibles jusqu'au lendemain
    games = L.games.filter(x => new Date(x.dt + "Z").getTime() >= sod.getTime()).slice(0, 16);
    g("ftGames").innerHTML = games.length ? games.map((x, i) => {
      const d = new Date(x.dt + "Z");
      const when = d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }) + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      const past = d.getTime() < now;
      return `<div class="gw"><button class="game wide${past ? " past" : ""}" data-i="${i}"><span class="when">${when}${past ? " · commencé" : ""}</span><span><b>${x.home}</b> – <b>${x.away}</b></span></button>${Fav.star("Foot", x.dt + "Z", x.home, x.away, L.name)}</div>`;
    }).join("") : `<p class="note">Pas de match programmé dans les données pour l'instant. Choisissez deux équipes ci-dessous.</p>`;
    table();
    if (games.length) (g("ftGames").querySelector(".game:not(.past)") || g("ftGames").querySelector(".game")).click();
    else { g("ftA").value = L.teams[0].name; g("ftB").value = L.teams[1].name; render(); }
  }
  g("ftL").addEventListener("change", () => setLeague(g("ftL").value));
  g("ftGames").addEventListener("click", e => {
    const b = e.target.closest(".game"); if (!b) return;
    const x = games[+b.dataset.i]; curGame = x;
    g("ftA").value = x.home; g("ftB").value = x.away; g("ftN0").checked = !!x.neutral;
    g("ftGames").querySelectorAll(".game").forEach(el => el.setAttribute("aria-pressed", el === b));
    render();
  });

  let cur = null, timer = null;
  function render() {
    const h = T[g("ftA").value], a = T[g("ftB").value];
    if (h === a) { g("ftErr").hidden = false; g("ftErr").textContent = "Choisissez deux équipes différentes."; g("ftResult").style.opacity = .35; return; }
    g("ftErr").hidden = true; g("ftResult").style.opacity = 1;
    let { m, lam, mu } = matrix(h, a);
    const S = liveFor(h, a);
    if (S) {                                          // en direct : grille des scores finaux à partir du score réel
      m = Array.from({ length: MAXG + 1 }, () => Array(MAXG + 1).fill(0));
      for (const c of liveJoint(h, a, lam, mu, S).cells) m[Math.min(MAXG, c[0])][Math.min(MAXG, c[1])] += c[4];
    }
    const pH = sum(m, (i, j) => i > j), pD = sum(m, (i, j) => i === j), pA = sum(m, (i, j) => i < j);
    g("ftNA").textContent = h.name; g("ftNB").textContent = a.name;
    g("ftPH").textContent = f(pH * 100) + " %"; g("ftPD").textContent = f(pD * 100) + " %"; g("ftPA").textContent = f(pA * 100) + " %";
    const cj = p => p >= .001 ? "Cote juste " + f(1 / p, 2) : "–";
    g("ftOH").textContent = cj(pH); g("ftOD").textContent = cj(pD); g("ftOA").textContent = cj(pA);
    g("ftBarH").style.width = `calc(${pH * 100}% - 2px)`; g("ftBarD").style.width = `calc(${pD * 100}% - 2px)`; g("ftBarA").style.width = `calc(${pA * 100}% - 2px)`;
    const best = Math.max(pH, pA), fav = pH >= pA ? h : a;
    g("ftVerdict").innerHTML = best < .42 ? `<b>Match très ouvert</b>`
      : `<b>${fav.name}</b> est ${best >= .65 ? "grand favori" : best >= .5 ? "favori" : "légèrement favori"}.`;
    let bi = 0, bj = 0; for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) if (m[i][j] > m[bi][bj]) { bi = i; bj = j; }
    g("ftFacts").innerHTML = [
      ["Buts attendus", `${f(lam, 1)} – ${f(mu, 1)}`],
      ["Score le plus probable", `${bi}-${bj} (${f(m[bi][bj] * 100)} %)`],
      ["Forme récente", `${h.form || "–"} · ${a.form || "–"}`],
      ["Classement", `${L.teams.indexOf(h) + 1}e (${h.pts} pts) · ${L.teams.indexOf(a) + 1}e (${a.pts} pts)`],
    ].map(([l, v]) => `<div class="fact"><span class="l">${l}</span><span class="v num">${v}</span></div>`).join("");
    const c = (ev, p) => S ? p : cal(ev, p);
    const rows = [
      ["A", `${h.name} ou nul`, pH + pD],
      ["B", `${a.name} ou nul`, pA + pD],
      ["A", `${h.name} gagne de 2 buts ou plus`, sum(m, (i, j) => i - j >= 2)],
      ["B", `${a.name} gagne de 2 buts ou plus`, sum(m, (i, j) => j - i >= 2)],
      ["N", "Les deux équipes marquent", c("Les deux équipes marquent", sum(m, (i, j) => i > 0 && j > 0))],
      ["N", "Plus de 1,5 but", c("Plus de 1,5 but", sum(m, (i, j) => i + j > 1.5))],
      ["N", "Plus de 2,5 buts", c("Plus de 2,5 buts", sum(m, (i, j) => i + j > 2.5))],
      ["N", "Plus de 3,5 buts", 1 - c("Moins de 3,5 buts", sum(m, (i, j) => i + j < 3.5))],
      ["A", `${h.name} n'encaisse aucun but`, 1 - c("Extérieur marque", sum(m, (i, j) => j > 0))],
      ["B", `${a.name} n'encaisse aucun but`, 1 - c("Domicile marque", sum(m, (i, j) => i > 0))],
    ];
    cur = { h, a, m, lam, mu, live: S };
    seed = 777; drawTl(simMatch(), 99);
    drawFev();
    if (S) dispatchEvent(new CustomEvent("pl-live"));   // la fiche du match (accueil) se met à jour aussi
  }

  // ---------- un match simulé : buts avec leur minute ----------
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  function simMatch() {
    let r = rnd(), hi = 0, aj = 0;
    outer: for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) { r -= cur.m[i][j]; if (r <= 0) { hi = i; aj = j; break outer; } }
    const goals = [];
    for (let k = 0; k < hi; k++) goals.push({ t: "A", min: 1 + Math.floor(rnd() * 94) });
    for (let k = 0; k < aj; k++) goals.push({ t: "B", min: 1 + Math.floor(rnd() * 94) });
    goals.sort((x, y) => x.min - y.min);
    return { goals, hi, aj };
  }
  function drawTl(s, upto) {
    const { h, a } = cur;
    let sh = 0, sa = 0;
    const shown = s.goals.slice(0, upto);
    const items = shown.map((x, i) => {
      x.t === "A" ? sh++ : sa++;
      const min = x.min > 90 ? `90+${x.min - 90}'` : `${x.min}'`;
      return `<li class="${x.t === "A" ? "ga" : "gb"} ${i === upto - 1 && upto < s.goals.length + 1 ? "set-in" : ""}"><span class="min num">${min}</span><span class="dot"></span><span>But ${x.t === "A" ? h.name : a.name}</span><span class="sc num">${sh}–${sa}</span></li>`;
    }).join("");
    const done = upto > s.goals.length;
    g("ftTl").innerHTML = `<div class="tlhead"><span>${h.name}</span><span class="num big">${done ? s.hi : sh} – ${done ? s.aj : sa}</span><span>${a.name}</span></div>
      <ol>${items || (done ? `<li class="none">Aucun but : 0–0</li>` : "")}</ol>${done ? `<p class="note" style="text-align:center">Coup de sifflet final</p>` : ""}`;
  }
  g("ftSim").addEventListener("click", () => {
    if (!cur) return;
    seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    const s = simMatch(); clearInterval(timer); let k = 0; drawTl(s, 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { drawTl(s, 99); return; }
    timer = setInterval(() => { k++; drawTl(s, k); if (k > s.goals.length) clearInterval(timer); }, 700);
  });
  ["ftA", "ftB", "ftN0"].forEach(id => g(id).addEventListener("change", render));
  g("ftSwap").addEventListener("click", () => { const t = g("ftA").value; g("ftA").value = g("ftB").value; g("ftB").value = t; render(); });

  // ---------- événements du match (tous combinables) ----------
  // buts : buts par mi-temps (part de la 1re période propre au championnat), recalés sur le modèle des buts (correction Dixon-Coles)
  // corners et cartons : indépendants des buts dans notre modèle ; un combiné qui les mélange multiplie donc leurs probabilités
  const FEV = [
    ["Résultat et buts"],
    ["H gagne", "g", (i, j) => i > j, ["reg","H"]], ["Match nul", "g", (i, j) => i === j, ["reg","D"]], ["A gagne", "g", (i, j) => i < j, ["reg","A"]],
    ["H ou nul", "g", (i, j) => i >= j, ["reg","HD"]], ["A ou nul", "g", (i, j) => i <= j, ["reg","AD"]],
    ["H gagne de 2 buts ou plus", "g", (i, j) => i - j >= 2, ["reg","Hm",2]], ["A gagne de 2 buts ou plus", "g", (i, j) => j - i >= 2, ["reg","Am",2]],
    ["Les deux équipes marquent", "g", (i, j) => i > 0 && j > 0, ["reg","BT"]], ["Les deux équipes ne marquent pas", "g", (i, j) => !(i > 0 && j > 0), ["reg","NBT"]],
    ["Plus de 1,5 but", "g", (i, j) => i + j > 1.5, ["reg","O",1.5]], ["Plus de 2,5 buts", "g", (i, j) => i + j > 2.5, ["reg","O",2.5]], ["Moins de 2,5 buts", "g", (i, j) => i + j < 2.5, ["reg","U",2.5]],
    ["Plus de 3,5 buts", "g", (i, j) => i + j > 3.5, ["reg","O",3.5]], ["H n'encaisse aucun but", "g", (i, j) => j === 0, ["reg","Hcs"]], ["A n'encaisse aucun but", "g", (i, j) => i === 0, ["reg","Acs"]],
    ["Mi-temps"],
    ["H mène à la mi-temps", "g", (i, j, a, b) => a > b, ["h1","H"]], ["Nul à la mi-temps", "g", (i, j, a, b) => a === b, ["h1","D"]], ["A mène à la mi-temps", "g", (i, j, a, b) => a < b, ["h1","A"]],
    ["But en 1re période", "g", (i, j, a, b) => a + b > 0, ["h1","O",0.5]], ["But en 2e période", "g", (i, j, a, b) => i + j - a - b > 0, ["h2","O",0.5]],
    ["Corners"],
    ["H obtient plus de corners", "c", (x, y) => x > y], ["A obtient plus de corners", "c", (x, y) => y > x],
    ["Plus de 8,5 corners", "c", (x, y) => x + y > 8.5], ["Plus de 9,5 corners", "c", (x, y) => x + y > 9.5], ["Plus de 10,5 corners", "c", (x, y) => x + y > 10.5],
    ["Cartons"],
    ["Plus de 3,5 cartons", "k", (x, y) => x + y > 3.5], ["Plus de 4,5 cartons", "k", (x, y) => x + y > 4.5],
    ["H reçoit plus de cartons", "k", (x, y) => x > y], ["A reçoit plus de cartons", "k", (x, y) => y > x], ["Au moins un carton rouge", "r", () => true],
  ];
  const pmf = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
  function buildJoint(h, a, lam, mu) {
    const x = L.x || { f1: .45 }, G = 8, l1 = lam * x.f1, m1 = mu * x.f1, l2 = lam - l1, m2 = mu - m1, rho = L.rho;
    const A1 = [], B1 = [], A2 = [], B2 = [];
    for (let k = 0; k <= G; k++) { A1.push(pmf(k, l1)); B1.push(pmf(k, m1)); A2.push(pmf(k, l2)); B2.push(pmf(k, m2)); }
    const cells = []; let tot = 0;
    for (let a1 = 0; a1 <= G; a1++) for (let b1 = 0; b1 <= G; b1++) for (let a2 = 0; a2 <= G; a2++) for (let b2 = 0; b2 <= G; b2++) {
      const i = a1 + a2, j = b1 + b2; let w = A1[a1] * B1[b1] * A2[a2] * B2[b2];
      if (w < 1e-9) continue;
      if (i === 0 && j === 0) w *= 1 - lam * mu * rho; else if (i === 0 && j === 1) w *= 1 + lam * rho; else if (i === 1 && j === 0) w *= 1 + mu * rho; else if (i === 1 && j === 1) w *= 1 - rho;
      cells.push([i, j, a1, b1, w]); tot += w;
    }
    cells.forEach(c => c[4] /= tot);
    const grid = (lh, la) => { const P = [], Q = []; for (let k = 0; k <= 30; k++) { P.push(pmf(k, lh)); Q.push(pmf(k, la)); } return [P, Q]; };
    const J = { cells };
    if (L.x && h.c && a.c) {
      J.c = grid(L.x.ch * h.c[0] * a.c[1], L.x.ca * a.c[0] * h.c[1]);
      J.k = grid(L.x.kh * h.k[0] * a.k[1], L.x.ka * a.k[0] * h.k[1]);
      J.r = L.x.red;
    }
    return J;
  }
  // ---------- en direct : la suite du match est calculée à partir du score réel (ESPN) ----------
  // buts restants de chaque mi-temps (Poisson, au prorata du temps restant), corners et cartons déjà vus + ceux à venir
  let live = null;   // { key, id, hs, as, per, el, ht:[h,a]|null, c:[h,a]|null, k:[h,a]|null, red, post, lab, boxAt }
  const liveFor = (h, a) => live && curGame && curGame.home === h.name && curGame.away === a.name && live.key === h.name + "|" + a.name + "|" + curGame.dt ? live : null;
  function liveJoint(h, a, lam, mu, S) {
    const x = L.x || { f1: .45 }, G = 8, l1 = lam * x.f1, m1 = mu * x.f1, l2 = lam - l1, m2 = mu - m1;
    const reg = S.post || S.per > 2;                  // temps réglementaire fini
    const el = Math.min(90, S.el);
    const r1 = reg || S.per >= 2 ? 0 : Math.max(0, 45 - el) / 45;               // part de la 1re mi-temps encore à jouer
    const r2 = reg ? 0 : S.per >= 2 ? Math.max(0, 90 - Math.max(45, el)) / 45 : 1;
    const [h0, a0] = S.rg || [S.hs, S.as];             // score du temps réglementaire (sans la prolongation)
    const ht = S.per >= 2 || reg ? S.ht : null;        // score à la pause s'il est déjà connu
    const P = (l, r) => { const v = []; for (let k = 0; k <= G; k++) v.push(r > 0 ? pmf(k, l * r) : k === 0 ? 1 : 0); return v; };
    const A1 = P(l1, r1), B1 = P(m1, r1), A2 = P(l2, r2), B2 = P(m2, r2);
    const cells = [];
    for (let a1 = 0; a1 <= G; a1++) for (let b1 = 0; b1 <= G; b1++) for (let a2 = 0; a2 <= G; a2++) for (let b2 = 0; b2 <= G; b2++) {
      const w = A1[a1] * B1[b1] * A2[a2] * B2[b2]; if (w < 1e-9) continue;
      const hh = ht ? ht[0] : h0 + a1, ha = ht ? ht[1] : a0 + b1;
      cells.push([h0 + a1 + a2, a0 + b1 + b2, hh, ha, w]);
    }
    let tot = 0; cells.forEach(c => tot += c[4]); cells.forEach(c => c[4] /= tot);
    const J = { cells, noHt: !ht && S.per >= 2 };
    const rr = reg ? 0 : Math.max(0, 90 - el) / 90;    // part du match encore à jouer (corners, cartons)
    const shift = (n, l) => { const v = []; for (let k = 0; k <= 30; k++) v.push(k < n ? 0 : rr > 0 ? pmf(k - n, l * rr) : k === n ? 1 : 0); return v; };
    if (L.x && h.c && a.c && S.c) {
      J.c = [shift(S.c[0], L.x.ch * h.c[0] * a.c[1]), shift(S.c[1], L.x.ca * a.c[0] * h.c[1])];
      J.k = [shift(S.k[0], L.x.kh * h.k[0] * a.k[1]), shift(S.k[1], L.x.ka * a.k[0] * h.k[1])];
      J.r = S.red ? 1 : 1 - Math.pow(1 - L.x.red, rr);
    }
    return J;
  }
  const avail = k => FEV[k][1] && (FEV[k][1] === "g" || (cur.J && cur.J[FEV[k][1]] !== undefined)) && !(cur.J && cur.J.noHt && FEV[k][3] && /^h[12]$/.test(FEV[k][3][0]));
  function fJoint(idx) {
    const J = cur.J, by = { g: [], c: [], k: [], r: [] };
    idx.forEach(k => by[FEV[k][1]].push(FEV[k][2]));
    let p = 1;
    if (by.g.length) { let s = 0; for (const c of J.cells) if (by.g.every(fn => fn(c[0], c[1], c[2], c[3]))) s += c[4]; p *= s; }
    for (const t of ["c", "k"]) if (by[t].length) { const [P, Q] = J[t]; let s = 0; for (let x = 0; x <= 30; x++) for (let y = 0; y <= 30; y++) if (by[t].every(fn => fn(x, y))) s += P[x] * Q[y]; p *= s; }
    if (by.r.length) p *= J.r;
    return p;
  }
  const fLab = (lab, h, a) => lab.replace(/^H /, h.name + " ").replace(/^A /, a.name + " ");
  // de quoi régler le combiné après le match (seulement pour un match du calendrier, dans le bon sens domicile / extérieur)
  const fMeta = idx => { const C = FootAPI.current(); return C && C.dt ? { dt: C.dt, lg: C.k, h: C.h, a: C.a, rules: idx.map(k => FEV[k][3] || null) } : null; };
  const fSel = () => [...g("ftEv").querySelectorAll("input:checked")].map(x => +x.dataset.i);
  function drawFev() {
    const S = liveFor(cur.h, cur.a), was = new Set(fSel());
    cur.J = S ? liveJoint(cur.h, cur.a, cur.lam, cur.mu, S) : buildJoint(cur.h, cur.a, cur.lam, cur.mu);
    const secOk = k => { for (let j = k + 1; j < FEV.length && FEV[j][1]; j++) if (avail(j)) return true; return false; };
    g("ftEv").innerHTML = FEV.map((e, k) => !e[1] ? (secOk(k) ? `<p class="evh">${e[0]}</p>` : "")
      : !avail(k) ? "" : `<label for="fe${k}"><input type="checkbox" id="fe${k}" data-i="${k}"${was.has(k) ? " checked" : ""}><span>${fLab(e[0], cur.h, cur.a)}</span><span class="q num">${f(fJoint([k]) * 100)} %</span></label>`).join("");
    const labs = FEV.map(e => fLab(e[0], cur.h, cur.a));
    const ok = FEV.map((e, k) => avail(k) ? k : -1).filter(k => k >= 0);
    const sug = suggestCombos(ok.length, idx => fJoint(idx.map(t => ok[t]))).map(o => ({ ...o, i: ok[o.i], j: ok[o.j] }));
    renderSugg(g("ftSug"), sug, labs, o => Combo.add("Foot", `${cur.h.name} – ${cur.a.name}`, [labs[o.i], labs[o.j]], o.p, fMeta([o.i, o.j])));
    fUpd();
  }
  function fUpd() {
    const idx = fSel(), q = idx.length ? fJoint(idx) : 0, pn = idx.reduce((x, k) => x * fJoint([k]), 1);
    g("ftSel").textContent = idx.length ? `${f(q * 100)} % · cote juste ${f(1 / Math.max(q, 1e-4), 2)}${idx.length > 1 ? naiveTxt(q, pn) : ""}` : "Cochez un ou plusieurs événements.";
    g("ftAdd").disabled = !idx.length;
  }
  g("ftEv").addEventListener("change", fUpd);
  g("ftAdd").addEventListener("click", () => {
    const idx = fSel(); if (!idx.length) return;
    Combo.add("Foot", `${cur.h.name} – ${cur.a.name}`, idx.map(k => fLab(FEV[k][0], cur.h, cur.a)), fJoint(idx), fMeta(idx));
    document.querySelectorAll("#ftEv input").forEach(x => x.checked = false); fUpd();
  });

  function table() {
    const sg = v => (v >= 0 ? "+" : "−") + f(Math.abs(v * 100)) + " %";
    const fm = s => s.split("").map(c => `<span class="fm fm-${c}">${c}</span>`).join("");
    g("ftTb").innerHTML = L.teams.map((t, i) => `<tr><td class="num">${i + 1}</td><td class="name">${t.name}</td><td class="num">${t.p}</td><td class="num"><b>${t.pts}</b></td><td class="num">${t.gf - t.ga > 0 ? "+" : ""}${t.gf - t.ga}</td><td class="form">${fm(t.form)}</td><td class="num">${sg(Math.exp(t.att) - 1)}</td><td class="num">${sg(1 - Math.exp(t.dfn - meanD))}</td><td><button data-n="${t.name}" data-s="A">Dom.</button> <button data-n="${t.name}" data-s="B">Ext.</button></td></tr>`).join("");
  }
  g("ftTb").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; g(b.dataset.s === "A" ? "ftA" : "ftB").value = b.dataset.n; render(); window.scrollTo({ top: 0, behavior: "smooth" }); });

  // ---------- accès pour l'onglet « Aujourd'hui » ----------
  function pure(Lg, h, a, neutral) {
    const [lam, mu] = shrink(Lg, Math.exp(h.att + a.dfn + (neutral ? 0 : Lg.home)), Math.exp(a.att + h.dfn));
    let pH = 0, pD = 0, pA = 0, tot = 0;
    for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) {
      let q = pois(i, lam) * pois(j, mu);
      if (i === 0 && j === 0) q *= 1 - lam * mu * Lg.rho; else if (i === 0 && j === 1) q *= 1 + lam * Lg.rho;
      else if (i === 1 && j === 0) q *= 1 + mu * Lg.rho; else if (i === 1 && j === 1) q *= 1 - Lg.rho;
      tot += q; if (i > j) pH += q; else if (i === j) pD += q; else pA += q;
    }
    return [pH / tot, pD / tot, pA / tot];
  }
  // ---------- en direct : score et minute toutes les 30 s, buts par mi-temps / corners / cartons toutes les minutes ----------
  let liveBusy = false;
  async function liveTick() {
    if (liveBusy || !window.LiveFoot || !cur || !curGame || curGame.home !== cur.h.name || curGame.away !== cur.a.name) return;
    const t0 = new Date(curGame.dt + "Z").getTime(), nw = Date.now(), slug = LiveFoot.slug(curKey);
    if (!slug || nw < t0 - 15 * 60e3 || nw > t0 + 3.5 * 3600e3 || g("ftResult").offsetParent === null) return;
    const key = cur.h.name + "|" + cur.a.name + "|" + curGame.dt, old = live && live.key === key ? live : null;
    if (old && old.post && old.boxAt) return;                      // match fini : plus rien ne bouge
    liveBusy = true;
    try {
      const M = await LiveFoot.find(curKey, curGame.dt + "Z", cur.h.name, cur.a.name); if (!M) return;
      const st = M.e.status || M.c.status || {}, ty = st.type || {};
      if (ty.state === "pre" || /POSTPONED|CANCEL|ABANDON|SUSPEND|DELAY/.test(ty.name || "")) { if (old) { live = null; render(); } return; }
      const hs = +M.H.score || 0, as = +M.A.score || 0, post = ty.state === "post", per = st.period || 1;
      const el = ty.name === "STATUS_HALFTIME" ? 45 : (st.clock || 0) / 60;
      let { ht, c, k, red, rg, boxAt } = old || { ht: null, c: null, k: null, red: false, rg: null, boxAt: 0 };
      if (!boxAt || nw - boxAt > 55e3 || post || (old && (old.hs !== hs || old.as !== as || old.per !== per))) {
        const js = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${M.e.id}`).then(r => r.ok ? r.json() : null).catch(() => null);
        if (js) {
          boxAt = nw;
          const st2 = n => { const T2 = ((js.boxscore && js.boxscore.teams) || []).find(t => t.team && t.team.id === M[n].team.id);
            const v = nm => { const x = T2 && T2.statistics.find(y => y.name === nm); return x ? +x.displayValue || 0 : null; };
            return T2 ? { c: v("wonCorners"), k: (v("yellowCards") || 0) + (v("redCards") || 0), r: v("redCards") || 0 } : null; };
          const sh = st2("H"), sa = st2("A");
          if (sh && sa && sh.c !== null && sa.c !== null) { c = [sh.c, sa.c]; k = [sh.k, sa.k]; red = sh.r + sa.r > 0; }
          // buts par période ; un but contre son camp peut être rangé du côté du buteur : on vérifie avec le score
          const goals = (js.keyEvents || []).filter(e => e.scoringPlay && !e.shootout && e.team);
          const count = (flip, maxPer) => { const r = [0, 0]; for (const e of goals) { if ((e.period || {}).number > maxPer) continue;
            let home = e.team.id === M.H.team.id; if (flip && e.ownGoal) home = !home; r[home ? 0 : 1]++; } return r; };
          let fl = null;
          for (const f0 of [false, true]) { const t = count(f0, 9); if (t[0] === hs && t[1] === as) { fl = f0; break; } }
          ht = fl === null ? null : count(fl, 1); rg = fl === null ? null : count(fl, 2);
        }
      }
      if (per <= 2) rg = null;
      const lab = post ? "Terminé" : ty.name === "STATUS_HALFTIME" ? "Mi-temps" : (st.displayClock || Math.round(el) + "'");
      const changed = !old || old.hs !== hs || old.as !== as || old.per !== per || Math.abs(old.el - el) >= 1 || old.post !== post || old.boxAt !== boxAt;
      live = { key, id: M.e.id, hs, as, per, el, ht, c, k, red, rg, post, lab, boxAt };
      if (changed) render();
    } finally { liveBusy = false; }
  }
  setInterval(liveTick, 30e3);
  addEventListener("hashchange", () => setTimeout(liveTick, 300));
  g("ftGames").addEventListener("click", () => setTimeout(liveTick, 50));

  window.FootAPI = {
    updated: F.updated,
    leagues: () => F.order.map(k => ({ k, name: F.leagues[k].name, country: F.leagues[k].country, cup: !!F.leagues[k].cup, teams: F.leagues[k].teams })),
    teams() {
      const seen = new Set(), out = [];
      for (const k of [...F.order].sort((x, y) => !!F.leagues[x].cup - !!F.leagues[y].cup)) for (const t of F.leagues[k].teams) {
        if (seen.has(t.name)) continue; seen.add(t.name);
        out.push({ sport: "Foot", name: t.name, sub: F.leagues[k].name, open: () => {
          location.hash = "#foot"; g("ftL").value = k; setLeague(k);
          const i = games.findIndex(y => y.home === t.name || y.away === t.name);
          const btn = i >= 0 && g("ftGames").querySelector(`.game[data-i="${i}"]`);
          if (btn) btn.click(); else { g("ftA").value = t.name; if (g("ftB").value === t.name) g("ftB").value = F.leagues[k].teams.find(x => x.name !== t.name).name; render(); } } });
      }
      return out;
    },
    current: () => cur && { sport: "foot", h: cur.h.name, a: cur.a.name, lh: cur.lam, la: cur.mu, comp: L.name, k: curKey,
      live: cur.live ? { m: cur.m, hs: cur.live.hs, as: cur.live.as, lab: cur.live.lab, post: cur.live.post } : null,
      dt: curGame && curGame.home === cur.h.name && curGame.away === cur.a.name ? curGame.dt + "Z" : null },
    list() {
      const out = [];
      for (const k of F.order) {
        const Lg = F.leagues[k], TT = Object.fromEntries(Lg.teams.map(t => [t.name, t]));
        for (const x of Lg.games) {
          const h = TT[x.home], a = TT[x.away]; if (!h || !a) continue;
          const [pH, pD, pA] = pure(Lg, h, a, x.neutral);
          out.push({ sport: "Foot", lg: k, dt: x.dt + "Z", comp: Lg.name, country: Lg.country, cup: !!Lg.cup, nat: !!Lg.nat, a: x.home, b: x.away, pa: pH, pd: pD, pb: pA,
            lh: Math.exp(h.att + a.dfn + (x.neutral ? 0 : Lg.home)), la: Math.exp(a.att + h.dfn), rho: Lg.rho, str: h.att - h.dfn + a.att - a.dfn, few: !!x.few,
            open: () => { location.hash = "#foot"; g("ftL").value = k; setLeague(k);
              const i = games.findIndex(y => y.home === x.home && y.away === x.away);
              const btn = g("ftGames").querySelector(`.game[data-i="${i}"]`);
              if (btn) btn.click(); else { g("ftA").value = x.home; g("ftB").value = x.away; render(); } } });
        }
      }
      return out;
    }
  };

  setLeague(F.order[0]);
})();
