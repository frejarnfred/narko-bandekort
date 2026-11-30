/* Narko/Bandekort – EKSTERN version.
   Viser spildevandsmålinger pr. renseanlæg og ANTALLET af bande- og rockergrupperinger, der er registreret
   som aktive eller til stede i hvert område. Ingen gruppenavne, narkotal eller områdetekster.
   Datafilen (data/data.json) indeholder kun disse oplysninger. Kriminologisk Observatorium, KU */
(function () {
  "use strict";

  var KORT = { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: "© OpenStreetMap-bidragydere", maxR: 22, minR: 4 };
  // KU-webpalettens Teal-tema, trin 100–400 fra lys til mørk. Temaet har netop fire farver,
  // og designguiden tillader hverken mellemtoner eller at kombinere temaer.
  var FARVER = ["#e2eef1", "#b7d7de", "#2a7481", "#0e5969"];

  var D, GEO, kort, lagOmr, lagSpild, valgtId = null, stof = "Kokain";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tal = function (v, d) { return v == null ? "–" : Number(v).toLocaleString("da-DK", { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }); };
  var omrById = {}, anlById = {};

  Promise.all([
    // ?v= sikrer, at kode og data altid kommer fra samme udgivelse (GitHub Pages cacher i 10 min.)
    fetch("data/data.json?v=" + (window.VERSION || "")).then(function (r) { return r.json(); }),
    fetch("data/omraader.geojson?v=" + (window.VERSION || "")).then(function (r) { return r.json(); })
  ]).then(function (res) {
    D = res[0]; GEO = res[1];
    D.anlaeg.forEach(function (a) { Object.keys(a.maalinger).forEach(function (s) { var m = a.maalinger[s]; a.maalinger[s] = { vaerdi: m[0], indeks: m[1], placering: m[2] }; }); anlById[a.id] = a; });
    D.omraader.forEach(function (o) { Object.keys(o.median).forEach(function (s) { var m = o.median[s]; o.median[s] = { vaerdi: m[0], indeks: m[1] }; }); omrById[o.id] = o; });
    var p = new URLSearchParams(location.hash.slice(1));
    if (p.get("stof") && D.stoffer.indexOf(p.get("stof")) >= 0) stof = p.get("stof");
    tekster();
    kontroller();
    tegnKort();
    opdater();
    if (p.get("omraade") && omrById[p.get("omraade")]) vaelg(p.get("omraade"));
    $("luk").onclick = function () { vaelg(null); };
  });

  var antal = function (id) { return omrById[id] ? omrById[id].antal_grupperinger : 0; };
  var antalOrd = function (n) { return n === 1 ? "gruppering" : "grupperinger"; };
  function spaend() {
    var v = D.omraader.map(function (o) { return o.antal_grupperinger; });
    return [Math.min.apply(null, v), Math.max.apply(null, v)];
  }
  function farve(n) {
    var s = spaend(), t = s[1] === s[0] ? 1 : (n - s[0]) / (s[1] - s[0]);
    return FARVER[Math.min(FARVER.length - 1, Math.floor(t * FARVER.length))];
  }

  function tekster() {
    var T = D.tekster;
    $("titel").textContent = T.titel;
    $("intro").textContent = T.intro;
    $("geo-note").textContent = T.geografi_note;
    $("infobokse").innerHTML = T.infobokse.map(function (b) {
      return "<details><summary>" + esc(b.titel) + "</summary><p>" + esc(b.tekst) + "</p></details>";
    }).join("");
    $("kilder").innerHTML = T.kilder.filter(function (k) { return k.indexOf("[") !== 0; }).map(function (k) { return "<li>" + esc(k) + "</li>"; }).join("");
    $("opdateret").textContent = new Date(D.opdateret).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
  }

  function kontroller() {
    var sel = $("stof");
    sel.innerHTML = D.stoffer.map(function (s) { return "<option" + (s === stof ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("");
    sel.onchange = function () { stof = sel.value; opdater(); if (valgtId) vaelg(valgtId); };
  }

  function skrivHash() {
    var p = new URLSearchParams({ stof: stof });
    if (valgtId) p.set("omraade", valgtId);
    history.replaceState(null, "", "#" + p.toString());
  }

  function stilOmr(f) {
    var v = f.properties.id === valgtId;
    return { fillColor: farve(antal(f.properties.id)), fillOpacity: 0.7, color: v ? "#1d1d1d" : "#fff", weight: v ? 3 : 1.5 };
  }

  function tegnKort() {
    kort = L.map("kort", { minZoom: 6, maxZoom: 11, zoomSnap: 0.5 }).fitBounds([[54.55, 8.0], [57.75, 12.8]]);
    L.tileLayer(KORT.url, { attribution: KORT.attribution, maxZoom: 11, opacity: 0.6 }).addTo(kort);
    lagOmr = L.geoJSON(GEO, {
      style: stilOmr,
      onEachFeature: function (f, layer) {
        var o = omrById[f.properties.id];
        layer.bindTooltip("<b>" + esc(o.navn) + "</b><br>" + o.antal_grupperinger + " " + antalOrd(o.antal_grupperinger) + " registreret som aktive eller til stede", { sticky: true });
        layer.on("click", function () { vaelg(o.id); });
      }
    }).addTo(kort);
    GEO.features.forEach(function (f) {
      L.marker(f.properties.etiket, {
        icon: L.divIcon({ className: "", html: '<div class="omr-tal">' + antal(f.properties.id) + "</div>", iconSize: [30, 30], iconAnchor: [15, 15] }),
        keyboard: false, interactive: false
      }).addTo(kort);
    });
    lagSpild = L.layerGroup().addTo(kort);
  }

  function opdater() {
    skrivHash();
    lagSpild.clearLayers();
    var max = Math.max.apply(null, D.anlaeg.map(function (a) { return a.maalinger[stof].vaerdi; })) || 1;
    var r = function (v) { return Math.max(KORT.minR, Math.sqrt(v / max) * KORT.maxR); };  // areal ∝ værdi
    D.anlaeg.slice().sort(function (a, b) { return b.maalinger[stof].vaerdi - a.maalinger[stof].vaerdi; }).forEach(function (a) {
      var m = a.maalinger[stof];
      L.circleMarker(a.koordinat, { radius: r(m.vaerdi), color: "#fff", weight: 1.5, fillColor: "#1d1d1d", fillOpacity: 0.45 })
        .bindTooltip("<b>" + esc(a.navn) + "</b> (" + esc(a.by) + ")<br>" + esc(stof) + ": " + tal(m.vaerdi) + " mg/1.000 pers./døgn")
        .on("click", function () { vaelg(a.omraade); })
        .addTo(lagSpild);
    });
    forklaring(max);
    tabel();
  }

  function forklaring(max) {
    var s = spaend(), trin = [];
    for (var i = 0; i < FARVER.length; i++) {
      var lo = Math.round(s[0] + (s[1] - s[0]) * i / FARVER.length);
      var hi = Math.round(s[0] + (s[1] - s[0]) * (i + 1) / FARVER.length - (i < FARVER.length - 1 ? 1 : 0));
      if (hi < lo) hi = lo;
      trin.push('<span class="sw" style="background:' + FARVER[i] + '" title="' + (lo === hi ? lo : lo + "–" + hi) + '"></span>');
    }
    var c = function (v) { var d = 2 * Math.max(KORT.minR, Math.sqrt(v / max) * KORT.maxR); return '<span class="c" style="width:' + d + "px;height:" + d + 'px"></span>'; };
    $("forklaring").innerHTML = "<b>" + esc(stof) + "</b>, mg/1.000 personer/døgn" +
      '<div class="rk">' + c(max) + tal(max, 0) + '</div><div class="rk">' + c(max / 4) + tal(max / 4, 0) + "</div>" +
      '<div style="margin-top:6px"><b>Registrerede grupperinger</b> pr. område</div><div class="rk">' + s[0] + "&nbsp;" + trin.join("") + "&nbsp;" + s[1] + "</div>";
  }

  // Stoffer hvor områdets anlæg ligger højest i forhold til landsniveau. Regnes pr. anlæg – ingen områdemedian,
  // fordi anlæggene dækker forskelligt store oplande og en ikke-vægtet median ikke er områdets niveau.
  function topStoffer(anl) {
    return D.stoffer.filter(function (s) { return anl.every(function (a) { return a.maalinger[s].indeks != null; }); })
      .map(function (s) {
        var over = anl.filter(function (a) { return a.maalinger[s].indeks > 100; }).length;
        var top = anl.slice().sort(function (a, b) { return b.maalinger[s].indeks - a.maalinger[s].indeks; })[0];
        return { stof: s, over: over, maks: top.maalinger[s].indeks, maksAnl: top };
      })
      .sort(function (x, y) { return (y.over / anl.length) - (x.over / anl.length) || y.maks - x.maks; })
      .slice(0, 3);
  }

  function vaelg(id) {
    valgtId = id;
    skrivHash();
    lagOmr.setStyle(stilOmr);
    var p = $("panel");
    if (!id) { p.hidden = true; kort.invalidateSize(); postHoejde(); return; }
    var o = omrById[id];
    var anl = o.anlaeg.map(function (aid) { return anlById[aid]; });
    var rows = anl.slice().sort(function (a, b) { return b.maalinger[stof].vaerdi - a.maalinger[stof].vaerdi; });
    var vaerdier = anl.map(function (a) { return a.maalinger[stof].vaerdi; });
    var lo = Math.min.apply(null, vaerdier), hi = Math.max.apply(null, vaerdier);
    var harIndeks = anl.every(function (a) { return a.maalinger[stof].indeks != null; });
    var over = anl.filter(function (a) { return a.maalinger[stof].indeks > 100; }).length;
    var n = anl.length, anlOrd = "renseanlæg";
    var h = "<h2>" + esc(o.navn) + "</h2>" +
      '<div class="nogletal"><div><b class="antal-stor">' + o.antal_grupperinger + "</b><span>bande- og rocker" + antalOrd(o.antal_grupperinger) +
      " registreret som aktive eller til stede</span></div>" +
      "<div><b>" + (n === 1 ? tal(lo) : tal(lo, hi < 100 ? 1 : 0) + "–" + tal(hi, hi < 100 ? 1 : 0)) + "</b><span>" + esc(stof) + ", " + (n === 1 ? "målt i områdets eneste renseanlæg" : "spænd mellem områdets " + n + " " + anlOrd) +
      " (mg/1.000 pers./døgn)</span>" + (harIndeks ? "<span class='over'>" + over + " af " + n + " over landsmedianen</span>" : "") + "</div></div>" +
      "<h3>Renseanlæg</h3><table><thead><tr><th>Anlæg</th><th class='n'>" + esc(stof) + "</th><th class='n'>Indeks</th></tr></thead><tbody>" +
      rows.map(function (a) {
        var x = a.maalinger[stof];
        return "<tr><td>" + esc(a.navn) + " <span class='note'>(" + esc(a.by) + ")</span></td><td class='n'>" + tal(x.vaerdi) + "</td><td class='n'>" + (x.indeks == null ? "–" : x.indeks) + "</td></tr>";
      }).join("") + "</tbody></table>" +
      '<section class="top3" aria-labelledby="top3-h"><h3 id="top3-h">Højest i forhold til landsniveau</h3><ol>' +
      topStoffer(anl).map(function (t) {
        return '<li><button type="button" class="top3-stof" data-stof="' + esc(t.stof) + '">' + esc(t.stof) + "</button>" +
          "<span>" + t.over + " af " + n + " anlæg over landsmedianen · højeste indeks " + t.maks + " (" + esc(t.maksAnl.by) + ")</span></li>";
      }).join("") + "</ol><p class='note'>Indeks 100 = landsmedianen for stoffet blandt de 29 renseanlæg. Indeks 200 er det dobbelte. Rangeret efter andelen af områdets anlæg over landsmedianen. Klik på et stof for at vise det på kortet.</p></section>" +
      '<div class="forbehold"><b>' + esc(D.tekster.fortolkning) + "</b><br>" + esc(D.tekster.forbehold_spildevand) + " " + esc(D.tekster.forbehold_bander) + "</div>";
    $("panel-indhold").innerHTML = h;
    p.querySelectorAll(".top3-stof").forEach(function (b) {
      b.onclick = function () { stof = b.dataset.stof; $("stof").value = stof; opdater(); vaelg(id); };
    });
    p.hidden = false;
    kort.invalidateSize();
    postHoejde();
  }

  function tabel() {
    var rows = D.anlaeg.slice().sort(function (a, b) { return b.maalinger[stof].vaerdi - a.maalinger[stof].vaerdi; });
    $("tabel").innerHTML = "<table><caption class='note'>" + esc(stof) + ", mg pr. 1.000 personer pr. døgn</caption><thead><tr><th>Renseanlæg</th><th>Område</th><th class='n'>Måling</th><th class='n'>Indeks</th><th class='n'>Placering</th><th class='n'>Registrerede grupperinger i området</th></tr></thead><tbody>" +
      rows.map(function (a) {
        var x = a.maalinger[stof];
        return "<tr><td>" + esc(a.navn) + "</td><td>" + esc(omrById[a.omraade].navn) + "</td><td class='n'>" + tal(x.vaerdi) + "</td><td class='n'>" +
          (x.indeks == null ? "–" : x.indeks) + "</td><td class='n'>" + x.placering + " af " + D.anlaeg.length + "</td><td class='n'>" + omrById[a.omraade].antal_grupperinger + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  function postHoejde() {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "bandekort:hoejde", hoejde: document.documentElement.scrollHeight }, "*");
  }
  new ResizeObserver(postHoejde).observe(document.body);
})();
