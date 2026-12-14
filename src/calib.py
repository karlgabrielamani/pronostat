"""Recalibrage des % d'événements (buts, points, sets).

Le modèle est trop sûr de lui sur ses événements les plus probables (annoncé 90 %, arrivé ~ 76 %).
Ce module apprend, pour chaque type d'événement, la correspondance « % du modèle → fréquence réelle »
à partir de data/events_log.csv (événements déjà réglés), avec une régression isotonique
(courbe croissante, sans hypothèse de forme). Le résultat est écrit dans data/calib.json,
lu à la fois par le Python (apply) et par l'appli (home.js).

Important : events_log.csv garde toujours le % BRUT du modèle (colonne p) ; c'est lui qui sert
à réapprendre la correction chaque jour. Le % corrigé est enregistré à part (colonne pc).
"""
import json, os, re
import numpy as np
import pandas as pd

MIN_N = 200          # en dessous, pas assez d'historique : on garde le % brut
MIN_BLOCK = 30       # chaque palier de la courbe repose sur au moins 30 événements (sinon 2-3 matchs donnaient des paliers à 99 %)
MAX_PTS = 40         # nombre max de points gardés par courbe (fichier léger)
LO, HI = 0.01, 0.99  # jamais 0 % ni 100 %
_CACHE = {}


def ev_type(sport, ev):
    """Type d'événement. En NBA, le seuil change à chaque match (« Total plus de 210.5 pts ») : il est remplacé par #.
    En foot et au tennis, les seuils sont fixes (1,5 / 2,5 / 3,5…) et chacun garde sa propre courbe."""
    return re.sub(r"\d+(?:\.\d+)?", "#", str(ev)) if sport == "NBA" else str(ev)


def _pav(x, y, w):
    """Régression isotonique (pool adjacent violators) ; x déjà trié."""
    blocks = []                                   # [somme w*y, somme w, x min, x max]
    for xi, yi, wi in zip(x, y, w):
        blocks.append([yi * wi, wi, xi, xi])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] >= blocks[-1][0] / blocks[-1][1]:
            s, n, a, _ = blocks.pop(-2); blocks[-1][0] += s; blocks[-1][1] += n; blocks[-1][2] = a
    while len(blocks) > 1 and min(b[1] for b in blocks) < MIN_BLOCK:     # paliers trop maigres : fusion avec le voisin le plus proche
        i = min(range(len(blocks)), key=lambda k: blocks[k][1])
        j = i - 1 if i == len(blocks) - 1 or (i > 0 and blocks[i][0] / blocks[i][1] - blocks[i - 1][0] / blocks[i - 1][1]
                                                <= blocks[i + 1][0] / blocks[i + 1][1] - blocks[i][0] / blocks[i][1]) else i + 1
        lo, hi_ = min(i, j), max(i, j)
        s1, n1, a1, _ = blocks[lo]; s2, n2, _, b2 = blocks[hi_]
        blocks[lo:hi_ + 1] = [[s1 + s2, n1 + n2, a1, b2]]
    xs, ys = [], []
    for s, n, a, b in blocks:
        v = min(HI, max(LO, s / n))
        xs += [a, b] if b > a else [a]; ys += [v, v] if b > a else [v]
    return xs, ys


def fit(log_path, out_path, now=None):
    """Apprend les courbes sur les événements réglés (y = 0 ou 1) avant `now` et écrit calib.json."""
    log = pd.read_csv(log_path)
    log = log[log.y.isin([0, 1])].copy()
    if now is not None:
        log = log[pd.to_datetime(log.dt, utc=True) < pd.Timestamp(now)]
    log["t"] = [ev_type(sp, ev) for sp, ev in zip(log.sport, log.ev)]
    out = {}
    for (sport, t), g in log.groupby(["sport", "t"]):
        if len(g) < MIN_N: continue
        g = g.sort_values("p")
        agg = g.groupby("p").y.agg(["sum", "count"]).reset_index()      # p identiques regroupés
        xs, ys = _pav(agg.p.values, (agg["sum"] / agg["count"]).values, agg["count"].values)
        if len(xs) > MAX_PTS:                                          # on allège en gardant la forme
            idx = np.unique(np.linspace(0, len(xs) - 1, MAX_PTS).round().astype(int))
            xs, ys = [xs[i] for i in idx], [ys[i] for i in idx]
        out[f"{sport}|{t}"] = {"x": [round(v, 4) for v in xs], "y": [round(v, 4) for v in ys], "n": int(len(g))}
    meta = {"fitted_at": pd.Timestamp.now(tz="UTC").isoformat(timespec="minutes"), "min_n": MIN_N}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "curves": out}, f, ensure_ascii=False, separators=(",", ":"))
    _CACHE.clear()
    return out


def _curves(path):
    if path not in _CACHE:
        _CACHE[path] = json.load(open(path, encoding="utf-8"))["curves"] if os.path.exists(path) else {}
    return _CACHE[path]


def apply(sport, ev, p, path):
    """% corrigé pour un événement ; % brut si aucune courbe (type nouveau ou trop peu d'historique)."""
    c = _curves(path).get(f"{sport}|{ev_type(sport, ev)}")
    if not c: return p
    return float(np.interp(p, c["x"], c["y"]))
