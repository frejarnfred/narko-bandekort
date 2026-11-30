# Narko/Bandekort

Interaktivt kort over rusmidler i spildevandet fra 29 danske renseanlæg sammen med Kriminologisk Observatoriums kortlægning af bande- og rockeromtale i medierne. Kortet er en statisk webapp uden server og kan embeddes på en hjemmeside med en iframe.

Kravspecifikation: se Observatoriets dokument "Kravspecifikation: Narko/Bandekort (webapp)".

## To versioner

| Side | Til | Viser |
| --- | --- | --- |
| `index.html` | Ekstern (embeddes på hjemmesiden) | Heatmap over de 8 områder farvet efter antal nævnte bande- og rockergrupperinger, renseanlæggene som punkter, og ved klik en liste over grupperinger og anlæg i området. Ingen spildevandstal. |
| `intern.html` | Intern brug | Alt: spildevandsmålinger pr. stof, bandelag, narkorelevans, hierarki, cheat sheets og heatmap-laget, som kan slås til og fra. |

**OBS:** `intern.html` ligger på samme offentlige adresse og er ikke beskyttet. Alle tal i `data.json` kan ses af alle. Skal den interne version være lukket, skal den ligge bag KU-login.

## Mapper

| Mappe | Indhold |
| --- | --- |
| `public/` | Selve webappen. Det er kun denne mappe, der skal lægges på en webserver. |
| `public/vendor/` | Leaflet, hentet af `scripts/hent_vendor.sh`. Lægges ikke i git. |
| `public/data/data.json` | Data til appen, bygget af scriptet. Indeholder ingen citater. |
| `config/` | Anlæg, områder, grupperinger, tekster og indstillinger. Ret her, ikke i koden. |
| `scripts/build_data.py` | Læser Excel-arket og bygger `data.json`. |
| `scripts/build_geo.py` | Lægger kommunegrænser sammen til de 8 områder og bygger `public/data/omraader.geojson`. Køres automatisk ved udgivelse. |
| `config/kommuner.json` | Hvilke kommuner der hører til hvilket område på heatmap-kortet. |
| `data/raw/` | Excel-arket. **Lægges aldrig i git** (se `.gitignore`). |
| `exports/` | `beregninger.csv` med alle beregnede tal til kontrol. Lægges ikke i git. |

## Opdatér data

1. Læg det anonymiserede Excel-ark i `data/raw/bandekortlaegning.xlsx`.
2. Kør i en terminal fra projektmappen:

   ```
   pip install openpyxl
   python scripts/build_data.py
   ```

3. Scriptet skriver `OK: …` og en liste med advarsler. Ved `FEJL` er intet ændret; ret arket eller `config/` og kør igen.
4. Kontrollér tallene i `exports/beregninger.csv`.
5. Commit og push `public/data/data.json`.

Typiske fejl:

- **Ukendt gruppering 'X'**: tilføj stavemåden som alias i `config/grupperinger.json`.
- **Ukendt by 'X'**: tilføj bynavnet som alias på det rigtige anlæg i `config/anlaeg.json`.

## Se appen lokalt

```
bash scripts/hent_vendor.sh   # første gang: henter Leaflet
pip install shapely && python scripts/build_geo.py   # første gang: bygger områdekortet
cd public
python -m http.server 8000
```

Åbn http://localhost:8000.

## Embed på hjemmesiden

```html
<iframe src="https://DIT-DOMÆNE/bandekort/" title="Spildevand og bandeomtale i Danmark"
        style="width:100%;height:1400px;border:0" loading="lazy"></iframe>
<script src="https://DIT-DOMÆNE/bandekort/embed.js"></script>
```

`embed.js` tilpasser iframens højde til indholdet. Visningen kan deles med et link, fx `#stof=MDMA&bander=1&valgt=hovedstaden`.

## Indstillinger (`config/indstillinger.json`)

| Nøgle | Betydning | Standard |
| --- | --- | --- |
| `tidsvindue_fra_aar` | Artikler publiceret før dette år tælles ikke | 2024 |
| `datastyrke` | Grænser for Høj / Mellem / Lav (antal artikler) | 20 / 5 |
| `narkorelevans_lokal_min_n` | Mindste antal artikler før narkorelevans vises for et område | 5 |
| `stofindeks` | Grænser for "bredt" og "specialiseret" stofsignal | 125 på 4 stoffer / 200 |
| `narkorelevans_midlertidig` | Nationale narkotal, bruges indtil fanen kilder får kolonnen `narkorelateret` | fra arbejdsdokument |
| `sted_til_omraade` | Hvilke stednavne i fanen kilder der hører til hvilket område | – |
| `byer_uden_anlaeg_taeller_med` | Tæl grupperinger i byer uden renseanlæg (fx Randers) med i områdets antal på heatmappet | false |

## Kendte mangler i version 1

- Fanen `kilder` mangler kolonnen `narkorelateret` (ja/nej). Indtil den findes, vises narkorelevans kun på landsplan og med de midlertidige tal.
- Koordinaterne for Avedøre og Mosede er overstyret i `config/anlaeg.json`, fordi arket ser ud til at have byttet dem. **Skal bekræftes.**
- Cheat sheet-teksterne (`tekst` i `config/grupperinger.json`) er tomme og skal skrives af Observatoriet.
- Pladsholdere i `config/tekster.json` (søgestrenge, Vigh 2024) skal udfyldes.
- Kortgrundlaget hentes fra OpenStreetMap. Skift `KORT.url` øverst i `public/app.js`, hvis KU har en anden leverandør.

## Databeskyttelse

Fanen `kilder` indeholder citater om strafbare forhold. Build-scriptet læser kun felterne på en fast liste og læser aldrig citatfeltet. Excel-arket må ikke committes.
