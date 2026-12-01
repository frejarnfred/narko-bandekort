"""Bygger regionspolygoner til heatmap-kortet: public/data/omraader.geojson

Brug:  python scripts/build_geo.py

Læser de fem regioners grænser fra config/regioner.geojson (DAGI, allerede forenklet til
ca. 700 m og 3 decimaler) og kontrollerer, at hvert renseanlæg i data.json ligger i sin region.
Kræver: pip install shapely
"""
import json, sys
from pathlib import Path

from shapely.geometry import shape, Point

ROD = Path(__file__).resolve().parent.parent
REG = json.loads((ROD / "config/regioner.geojson").read_text(encoding="utf-8"))
MAKS_AFSTAND = 0.03  # ca. 2–3 km: anlæg ved kysten må ligge lidt uden for den forenklede kystlinje

features = REG["features"]
polys = {f["properties"]["id"]: shape(f["geometry"]) for f in features}

data_fil = ROD / "public/data/data.json"
fejl = []
if data_fil.exists():
    data = json.loads(data_fil.read_text(encoding="utf-8"))
    kendte = {o["id"] for o in data["omraader"]}
    if kendte != set(polys):
        fejl.append(f"Regionerne i data.json ({sorted(kendte)}) passer ikke med config/regioner.geojson ({sorted(polys)})")
    for a in data["anlaeg"]:
        p = Point(a["koordinat"][1], a["koordinat"][0])
        if a["omraade"] not in polys:
            fejl.append(f"{a['navn']}: ukendt region '{a['omraade']}'")
        elif not polys[a["omraade"]].contains(p):
            afst = polys[a["omraade"]].distance(p)
            if afst > MAKS_AFSTAND:
                fejl.append(f"{a['navn']} ligger uden for {a['omraade']} på kortet")
            else:
                print(f"OBS: {a['navn']} ligger ved kysten lige uden for den forenklede grænse for {a['omraade']}")
if fejl:
    sys.exit("FEJL:\n  " + "\n  ".join(fejl))

ud = ROD / "public/data/omraader.geojson"
ud.write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"OK: {len(features)} regioner, {ud.stat().st_size / 1024:.0f} kB")
