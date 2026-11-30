"""Bygger områdepolygoner til heatmap-kortet: public/data/omraader.geojson

Brug:  python scripts/build_geo.py

Henter kommunegrænser (fast version, se config/kommuner.json), lægger kommunerne
sammen til de 8 analytiske områder og forenkler grænserne, så filen bliver lille.
Kræver: pip install shapely
"""
import json, sys, urllib.request
from pathlib import Path

from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROD = Path(__file__).resolve().parent.parent
CFG = json.loads((ROD / "config/kommuner.json").read_text(encoding="utf-8"))
ANL = json.loads((ROD / "config/anlaeg.json").read_text(encoding="utf-8"))
CACHE = ROD / "data/kommuner.geojson"
TOLERANCE = 0.004   # ca. 300 m – nok til et landskort
DECIMALER = 3

if CACHE.exists():
    raw = json.loads(CACHE.read_text(encoding="utf-8"))
else:
    with urllib.request.urlopen(CFG["kilde"], timeout=60) as r:
        raw = json.loads(r.read().decode("utf-8"))

kommune_til_omr = {k: o for o, ks in CFG["omraader"].items() for k in ks}
alle = {f["properties"]["label_dk"] for f in raw["features"]}
ukendte = sorted(set(kommune_til_omr) - alle)
if ukendte:
    sys.exit(f"FEJL: kommuner findes ikke i kildefilen: {', '.join(ukendte)}")

grupper = {o: [] for o in CFG["omraader"]}
for f in raw["features"]:
    o = kommune_til_omr.get(f["properties"]["label_dk"])
    if o:
        grupper[o].append(shape(f["geometry"]).buffer(0))


def afrund(obj):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(obj[0], DECIMALER), round(obj[1], DECIMALER)]
        return [afrund(x) for x in obj]
    return obj


navne = {o["id"]: o["navn"] for o in ANL["omraader"]}
features = []
for o, geoms in grupper.items():
    g = unary_union(geoms).simplify(TOLERANCE, preserve_topology=True)
    # fjern meget små øer, så filen holdes lille
    if g.geom_type == "MultiPolygon":
        g = unary_union([p for p in g.geoms if p.area > 2e-5])
    gj = mapping(g)
    lp = g.representative_point()  # punkt inde i området til tal-etiketten
    etiket = CFG.get("etiket_placering", {}).get(o) or [round(lp.y, 3), round(lp.x, 3)]
    features.append({"type": "Feature", "properties": {"id": o, "navn": navne[o], "etiket": etiket},
                     "geometry": {"type": gj["type"], "coordinates": afrund(gj["coordinates"])}})

# Kontrol: hvert renseanlæg skal ligge inden for sit eget område
from shapely.geometry import Point
polys = {f["properties"]["id"]: shape(f["geometry"]) for f in features}
data_fil = ROD / "public/data/data.json"
if data_fil.exists():
    for a in json.loads(data_fil.read_text(encoding="utf-8"))["anlaeg"]:
        k = a["koordinat"]
        if not polys[a["omraade"]].contains(Point(k[1], k[0])):
            print(f"ADVARSEL: {a['navn']} ligger uden for området {a['omraade']} på kortet")

ud = ROD / "public/data/omraader.geojson"
ud.write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"OK: {len(features)} områder, {ud.stat().st_size / 1024:.0f} kB")
