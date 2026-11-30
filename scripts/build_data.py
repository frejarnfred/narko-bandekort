"""Bygger webappens datafiler ud fra Excel-arket.

Brug:  python scripts/build_data.py [sti/til/ark.xlsx]

Læser data/raw/bandekortlaegning.xlsx (standard) og config/*.json og skriver:
  public/data/data.json     – alt webappen skal bruge (INGEN citater)
  exports/beregninger.csv   – alle beregnede tal til kontrol

Scriptet stopper med en fejlliste, hvis data ikke kan valideres.
Kun felter på en fast liste eksporteres; citatfeltet 'Tekst' læses aldrig ind.
"""
import csv, json, math, re, statistics, sys, datetime as dt
from collections import defaultdict
from pathlib import Path

import openpyxl

ROD = Path(__file__).resolve().parent.parent
XLSX = Path(sys.argv[1]) if len(sys.argv) > 1 else ROD / "data/raw/bandekortlaegning.xlsx"
cfg = lambda n: json.loads((ROD / "config" / n).read_text(encoding="utf-8"))
ANL, GRP, IND, TXT = cfg("anlaeg.json"), cfg("grupperinger.json"), cfg("indstillinger.json"), cfg("tekster.json")
fejl, advarsler = [], []

norm = lambda s: re.sub(r"\s+", "", str(s or "")).lower()
anl_alias = {norm(a): x["id"] for x in ANL["anlaeg"] for a in x["aliaser"]}
grp_alias = defaultdict(list)  # et alias kan pege på flere grupperinger, fx "Immortals MC/Bandidos"
for g in GRP["grupperinger"]:
    for a in g["aliaser"]:
        grp_alias[norm(a)].append(g["id"])
grp_by_id = {g["id"]: g for g in GRP["grupperinger"]}


def split_grupper(s):
    ud = []
    for del_ in re.split(r"[;,\n]", str(s or "")):
        d = del_.strip()
        if not d:
            continue
        gids = grp_alias.get(norm(d))
        if not gids:
            fejl.append(f"Ukendt gruppering '{d}' – tilføj den som alias i config/grupperinger.json")
        for gid in gids or []:
            if gid not in ud:
                ud.append(gid)
    return ud


def wilson(k, n, z=1.96):
    if n == 0:
        return None
    p = k / n
    den = 1 + z * z / n
    c = (p + z * z / (2 * n)) / den
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return [round(100 * max(0, c - h), 1), round(100 * min(1, c + h), 1)]


def styrke(n):
    d = IND["datastyrke"]
    return "Høj" if n >= d["hoej_min_n"] else "Mellem" if n >= d["mellem_min_n"] else "Lav"


def parse_dato(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, str):
        m = re.match(r"\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\s*$", v)
        if m:
            try:
                return dt.date(int(m[3]), int(m[2]), int(m[1]))
            except ValueError:
                return None
    return None


wb = openpyxl.load_workbook(XLSX, data_only=True)
hoved = lambda ws: [norm(c.value) for c in ws[1]]

# ---------- stoffer ----------
ws = wb["stoffer"]
h = hoved(ws)
i_stof, i_by, i_tal = h.index("stof"), h.index("by"), h.index("tal")
maal = defaultdict(dict)
for r in ws.iter_rows(min_row=2, values_only=True):
    if not r[i_stof]:
        continue
    aid = anl_alias.get(norm(r[i_by]))
    if aid is None:
        fejl.append(f"stoffer: ukendt by '{r[i_by]}'")
        continue
    if not isinstance(r[i_tal], (int, float)):
        fejl.append(f"stoffer: {r[i_by]}/{r[i_stof]} har ikke et tal")
        continue
    maal[aid][r[i_stof].strip()] = float(r[i_tal])
stoffer = sorted({s for v in maal.values() for s in v})
for a in ANL["anlaeg"]:
    mangler = [s for s in stoffer if s not in maal[a["id"]]]
    if mangler:
        fejl.append(f"stoffer: {a['navn']} mangler {', '.join(mangler)}")

# ---------- grupperinger + koordinater ----------
ws = wb["grupperinger"]
h = hoved(ws)
koord, anl_grp, by_uden = {}, defaultdict(list), {}
for r in ws.iter_rows(min_row=2, values_only=True):
    by = r[h.index("by")]
    if not by:
        continue
    aid = anl_alias.get(norm(by))
    grp = split_grupper(r[h.index("gruppering")])
    if aid:
        if isinstance(r[h.index("x")], (int, float)):
            koord[aid] = [r[h.index("x")], r[h.index("y")]]
        anl_grp[aid] = grp
    else:
        by_uden[by.strip()] = grp

anlaeg_ud = []
for a in ANL["anlaeg"]:
    k = a.get("koordinat_rettelse") or koord.get(a["id"])
    if not k:
        fejl.append(f"grupperinger: mangler koordinater for {a['navn']}")
    if a.get("koordinat_rettelse"):
        advarsler.append(f"Koordinat overstyret for {a['navn']}: {a.get('note', '')}")
    anlaeg_ud.append({k2: a[k2] for k2 in ("id", "navn", "by", "omraade")} | {"koordinat": k, "grupperinger": anl_grp.get(a["id"], [])})

byer_ud = []
for b in ANL["byer_uden_anlaeg"]:
    grp = next((g for n, g in by_uden.items() if norm(n) == norm(b["by"])), [])
    byer_ud.append(b | {"grupperinger": grp})

# ---------- beregninger: indeks, placering, områdemedian ----------
s_cfg = IND["stofindeks"]
landsmedian = {s: statistics.median(maal[a][s] for a in maal) for s in stoffer}
for a in anlaeg_ud:
    m = maal[a["id"]]
    a["maalinger"] = {}
    for s in stoffer:
        rang = 1 + sum(1 for b in maal if maal[b][s] > m[s])
        idx = round(100 * m[s] / landsmedian[s]) if landsmedian[s] >= s_cfg["min_landsmedian"] else None
        a["maalinger"][s] = {"vaerdi": m[s], "indeks": idx, "placering": rang}
    idx_liste = [v["indeks"] for v in a["maalinger"].values() if v["indeks"] is not None]
    if sum(i >= s_cfg["bredt_signal_indeks"] for i in idx_liste) >= s_cfg["bredt_signal_antal_stoffer"]:
        a["profil"] = "Bredt signal"
    elif any(i >= s_cfg["specialiseret_indeks"] for i in idx_liste):
        a["profil"] = "Specialiseret signal"
    else:
        a["profil"] = "Lavt signal"

omraader_ud = []
for o in ANL["omraader"]:
    medl = [a for a in anlaeg_ud if a["omraade"] == o["id"]]
    med = {}
    for s in stoffer:
        v = statistics.median(maal[a["id"]][s] for a in medl)
        med[s] = {"vaerdi": round(v, 2), "indeks": round(100 * v / landsmedian[s]) if landsmedian[s] >= s_cfg["min_landsmedian"] else None}
    top3 = sorted([s for s in stoffer if med[s]["indeks"] is not None], key=lambda s: -med[s]["indeks"])[:3]
    # Grupperinger nævnt i området: ved områdets anlæg (+ byer uden anlæg, hvis slået til i indstillinger)
    grp_omr = []
    ekstra = [b["grupperinger"] for b in byer_ud if b.get("omraade") == o["id"]] if IND.get("byer_uden_anlaeg_taeller_med") else []
    for kilde in [a["grupperinger"] for a in medl] + ekstra:
        for gid in kilde:
            if gid not in grp_omr and grp_by_id[gid].get("medtag") is not False:
                grp_omr.append(gid)
    omraader_ud.append({"id": o["id"], "navn": o["navn"], "anlaeg": [a["id"] for a in medl], "median": med, "top3": top3,
                        "grupperinger": grp_omr, "tekst": TXT["omraade_tekster"].get(o["id"], "")})

# ---------- kilder: artikler pr. gruppering (nationalt og pr. område) ----------
ws = wb["kilder"]
h = hoved(ws)
TILLADTE = {"sted/by", "bande", "publiceret(dd-mm-åååå)", "titelvedtidspunktset", "kilde", "narkorelateret", "omraade", "område"}
kol = {k: i for i, k in enumerate(h) if k in TILLADTE}  # whitelist – 'tekst' læses aldrig
har_narko = "narkorelateret" in kol
if not har_narko:
    advarsler.append("Kolonnen 'narkorelateret' findes ikke i fanen kilder. Narkorelevans bruger de midlertidige tal fra config/indstillinger.json.")

def omraader_for_sted(sted):
    s = str(sted or "").lower()
    return sorted({o for nøgle, o in IND["sted_til_omraade"] if nøgle in s})

nat = defaultdict(lambda: [0, 0])            # gid -> [narko, n]
lok = defaultdict(lambda: [0, 0])            # (omr, gid) -> [narko, n]
fra_aar, udeladt_tid, uden_dato, uden_omr = IND["tidsvindue_fra_aar"], 0, 0, 0
for r in ws.iter_rows(min_row=2, values_only=True):
    if not any(r):
        continue
    d = parse_dato(r[kol["publiceret(dd-mm-åååå)"]])
    if d is None:
        uden_dato += 1
    elif d.year < fra_aar:
        udeladt_tid += 1
        continue
    elif d > dt.date.today():
        advarsler.append(f"kilder: publiceringsdato i fremtiden ({d}) – '{r[kol['titelvedtidspunktset']]}'")
    narko = 0
    if har_narko:
        narko = 1 if str(r[kol["narkorelateret"]] or "").strip().lower() in ("ja", "1", "x", "true") else 0
    omr = omraader_for_sted(r[kol["sted/by"]])
    if not omr:
        uden_omr += 1
    for gid in split_grupper(r[kol["bande"]]):
        nat[gid][0] += narko; nat[gid][1] += 1
        for o in omr:
            lok[(o, gid)][0] += narko; lok[(o, gid)][1] += 1
advarsler.append(f"kilder: {udeladt_tid} artikler udeladt (før {fra_aar}), {uden_dato} uden læsbar dato (talt med), {uden_omr} uden område (kun nationale tal)")

if not har_narko:
    for gid, kn in IND["narkorelevans_midlertidig"].items():
        if not gid.startswith("_"):
            nat[gid] = list(kn)

def narko_obj(k, n):
    vis = n >= IND["datastyrke"]["mellem_min_n"]
    return {"narko": k, "n": n, "pct": round(100 * k / n, 1) if (n and vis) else None,
            "interval": wilson(k, n) if vis else None, "datastyrke": styrke(n)}

grupperinger_ud = []
for g in GRP["grupperinger"]:
    if g.get("medtag") is False:
        continue
    k, n = nat.get(g["id"], [0, 0])
    lokalt = {o: {"artikler": lok[(o, g["id"])][1]} | ({"narkorelevans": narko_obj(*lok[(o, g["id"])])} if har_narko and lok[(o, g["id"])][1] >= IND["narkorelevans_lokal_min_n"] else {})
              for o in [x["id"] for x in ANL["omraader"]] if lok[(o, g["id"])][1]}
    grupperinger_ud.append({k2: g[k2] for k2 in ("id", "navn", "kort", "type", "status", "tekst", "alliancer", "konflikter")}
                           | {"national": narko_obj(k, n), "omraader": lokalt})

# ---------- validering og skrivning ----------
if fejl:
    print("FEJL – datafiler er IKKE skrevet:\n  " + "\n  ".join(sorted(set(fejl))))
    sys.exit(1)

# Kompakt format til webappen: [værdi, indeks, placering] pr. stof (anlæg) og [værdi, indeks] (område)
anlaeg_web = [a | {"maalinger": {s: [round(v["vaerdi"], 2), v["indeks"], v["placering"]] for s, v in a["maalinger"].items()}} for a in anlaeg_ud]
omraader_web = [o | {"median": {s: [v["vaerdi"], v["indeks"]] for s, v in o["median"].items()}} for o in omraader_ud]
ud = {"opdateret": dt.date.today().isoformat(), "stoffer": stoffer, "landsmedian": {k: round(v, 2) for k, v in landsmedian.items()},
      "metabolit_stoffer": IND["metabolit_stoffer"], "anlaeg": anlaeg_web, "byer_uden_anlaeg": byer_ud,
      "omraader": omraader_web, "grupperinger": grupperinger_ud, "narko_kodning_lokal": har_narko,
      "indstillinger": {k: IND[k] for k in ("datastyrke", "forholdstal_min_n")}, "tekster": TXT}
(ROD / "public/data").mkdir(parents=True, exist_ok=True)
(ROD / "public/data/data.json").write_text(json.dumps(ud, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

(ROD / "exports").mkdir(exist_ok=True)
with open(ROD / "exports/beregninger.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, delimiter=";")
    w.writerow(["niveau", "id", "navn", "stof", "vaerdi_mg_1000p_doegn", "indeks", "placering_af_29", "profil"])
    for a in anlaeg_ud:
        for s, v in a["maalinger"].items():
            w.writerow(["anlæg", a["id"], a["navn"], s, v["vaerdi"], v["indeks"], v["placering"], a["profil"]])
    for o in omraader_ud:
        for s, v in o["median"].items():
            w.writerow(["område", o["id"], o["navn"], s, v["vaerdi"], v["indeks"], "", ""])
    w.writerow([])
    w.writerow(["gruppering", "id", "narko", "n", "narkorelevans_pct", "interval_lav", "interval_hoej", "datastyrke"])
    for g in grupperinger_ud:
        n = g["national"]
        w.writerow(["national", g["id"], n["narko"], n["n"], n["pct"], *(n["interval"] or ["", ""]), n["datastyrke"]])

kb = (ROD / "public/data/data.json").stat().st_size / 1024
print(f"OK: {len(anlaeg_ud)} anlæg, {len(omraader_ud)} områder, {len(grupperinger_ud)} grupperinger, data.json {kb:.0f} kB")
for a in advarsler:
    print("ADVARSEL:", a)
