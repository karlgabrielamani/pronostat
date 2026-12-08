"""Historique de l'évolution des % avant le match.

À chaque mise à jour, enregistre les % actuels de chaque match à venir (dans les 7 jours) dans data/prob_history.csv,
mais seulement s'ils ont changé depuis la dernière photo : le fichier montre donc comment le % a bougé pendant la semaine
(blessures, résultats des autres matchs, compositions annoncées…).
Les matchs joués depuis plus de 3 jours sont retirés pour garder un fichier léger.
Colonnes : pa / pd / pb = victoire A / nul / victoire B ; o25 = plus de 2,5 buts ; btts = les deux équipes marquent ;
tot = total de points attendu (NBA).
"""
import math, os
from datetime import timedelta
import pandas as pd
import history, evlog

COLS = ["key", "sport", "dt", "at", "pa", "pd", "pb", "o25", "btts", "tot"]
VALS = ["pa", "pd", "pb", "o25", "btts", "tot"]


def update(log_path, out_dir, now, foot, nba, tennis):
    now = pd.Timestamp(now)
    log = pd.read_csv(log_path) if os.path.exists(log_path) else pd.DataFrame(columns=COLS)
    horizon = now + timedelta(days=7)
    last = {}
    for r in log.itertuples(index=False):            # dernière photo de chaque match
        last[r.key] = tuple(None if pd.isna(getattr(r, c)) else float(getattr(r, c)) for c in VALS)
    new = []

    def add(key, sport, dt, pa, pd_=None, pb=None, o25=None, btts=None, tot=None):
        if not (now < dt <= horizon): return
        rnd = lambda x, n=3: None if x is None else round(float(x), n)
        row = dict(key=key, sport=sport, dt=dt.isoformat(), at=now.strftime("%Y-%m-%dT%H:%MZ"), pa=rnd(pa), pd=rnd(pd_), pb=rnd(pb),
                   o25=rnd(o25), btts=rnd(btts), tot=rnd(tot, 1))
        vals = tuple(row[c] for c in VALS)
        if last.get(key) == vals: return             # rien n'a bougé : pas de nouvelle photo
        last[key] = vals; new.append(row)

    # foot : résultat (formule de la page) + deux événements phares (grille des événements de la page)
    for div, L in foot["leagues"].items():
        T = {t["name"]: t for t in L["teams"]}
        for gm in L["games"]:
            if gm["home"] not in T or gm["away"] not in T: continue
            h, a, neu = T[gm["home"]], T[gm["away"]], bool(gm.get("neutral"))
            pH, pD, pA = history.foot_probs(L, h, a, neutral=neu)
            M = evlog.foot_grid(L, h, a, neutral=neu)
            add(f"Foot|{div}|{gm['dt'][:10]}|{gm['home']}|{gm['away']}", "Foot", pd.Timestamp(gm["dt"]).tz_localize("UTC"), pH, pD, pA,
                o25=sum(v for (i, j), v in M.items() if i + j >= 3), btts=sum(v for (i, j), v in M.items() if i >= 1 and j >= 1))
    # NBA : victoire + total de points attendu
    if nba:
        Tn = {t["name"]: t for t in nba["teams"]}
        miss = lambda tm: sum(x["v"] * x["w"] for x in tm.get("inj", []))
        for gm in nba["games"]:
            if gm["home"] not in Tn or gm["away"] not in Tn: continue
            a, b = Tn[gm["home"]], Tn[gm["away"]]
            eh = nba["mu"] + a["o"] - b["d"] + nba["hca"] / 2 - nba.get("beta", 0) * miss(a)
            ea = nba["mu"] + b["o"] - a["d"] - nba["hca"] / 2 - nba.get("beta", 0) * miss(b)
            p = history.nba_prob(nba, gm["home"], gm["away"])
            add(f"NBA|{gm['dt'][:10]}|{gm['home']}|{gm['away']}", "NBA", pd.Timestamp(gm["dt"]), p, None, 1 - p, tot=eh + ea)
    # tennis
    for circuit, TD in tennis:
        if not TD: continue
        for gm in TD.get("live", []):
            if not (gm.get("k1") and gm.get("k2")): continue
            try: p = history.tennis_prob(TD, gm["p1"], gm["p2"], gm["surface"], gm["bo"])
            except (KeyError, ValueError, ZeroDivisionError): continue
            add(f"Tennis|{gm['dt'][:10]}|{gm['p1']}|{gm['p2']}", "Tennis", pd.Timestamp(gm["dt"]), p, None, 1 - p)

    if new: log = pd.concat([log, pd.DataFrame(new, columns=COLS)], ignore_index=True)
    if len(log):                                     # on oublie les matchs joués depuis plus de 3 jours
        dts = pd.to_datetime(log.dt, utc=True, errors="coerce")
        log = log[dts >= now - timedelta(days=3)]
    log.to_csv(f"{out_dir}/prob_history.csv", index=False)
    print(f"  évolution des % : {len(new)} nouvelles photos, {log.key.nunique()} matchs suivis")
    return log
