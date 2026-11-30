# Narko/Bandekort – ekstern version

Offentligt kort fra Kriminologisk Observatorium, Københavns Universitet. Kortet viser målinger af rusmidler i spildevandet fra 29 danske renseanlæg og **antallet** af bande- og rockergrupperinger, der er registreret som aktive eller til stede i hvert af 8 områder.

Dette repo indeholder kun den eksterne version. Der er ingen gruppenavne, narkorelevans eller områdetekster. Kildekoden, build-scriptet og den interne version ligger i et privat repo, som også bygger `public/data/data.json`.

Testside: https://frejarnfred.github.io/narko-bandekort/

## Indhold

| Fil | Indhold |
| --- | --- |
| `public/index.html`, `public/ekstern.js`, `public/style.css` | Siden. Følger KU's designguide (KU-farver, Teal-temaet fra webpaletten, Inter og EB Garamond). |
| `public/data/data.json` | Spildevandsmålinger og antal registrerede grupperinger pr. anlæg og område. Bygges i det private repo. |
| `public/embed.js` | Tilpasser iframens højde på værtssiden. |
| `scripts/hent_vendor.sh` | Henter Leaflet og skrifterne ved udgivelse. |
| `scripts/build_geo.py`, `config/kommuner.json`, `config/anlaeg.json` | Bygger områdegrænserne til heatmappet ved udgivelse. |

## Embed på hjemmesiden

```html
<iframe src="https://frejarnfred.github.io/narko-bandekort/" title="Rusmidler i spildevandet og registrerede grupperinger"
        style="width:100%;height:1400px;border:0" loading="lazy"></iframe>
<script src="https://frejarnfred.github.io/narko-bandekort/embed.js"></script>
```

Et område og et stof kan vælges i linket, fx `#stof=MDMA&omraade=fyn`.

## Opdatér

Byg i det private repo (`python scripts/build_data.py`), og kopiér indholdet af `dist/ekstern/` til `public/` her. Siden udgives automatisk ved push til `main`.
