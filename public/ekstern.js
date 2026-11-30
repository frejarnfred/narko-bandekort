/* Narko/Bandekort – EKSTERN version: antal grupperinger pr. område (heatmap) + renseanlæg.
   Kriminologisk Observatorium, KU */
(function () {
  "use strict";

  var KORT = { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: "© OpenStreetMap-bidragydere" };
  // Farveskala fra lys til mørk. Kan ændres her.
  var FARVER = ["#f6e7e2", "#e9bcae", "#d38d7c", "#b55a4d", "#8a2a23"];

  var D, GEO, kort, lagOmr, valgtId = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var omrById = {}, grpById = {}, anlById = {};

  Promise.all([
    fetch("data/data.json").then(function (r) { return r.json(); }),
    fetch("data/omraader.geojson").then(function (r) { return r.json(); })
  ]).then(function (res) {
    D = res[0]; GEO = res[1];
    D.omraader.forEach(function (o) { omrById[o.id] = o; });
    D.grupperinger.forEach(function (g) { grpById[g.id] = g; });
    D.anlaeg.forEach(function (a) { anlById[a.id] = a; });
    tekster();
    tegnKort();
    tabel();
    var start = new URLSearchParams(location.hash.slice(1)).get("omraade");
    if (start && omrById[start]) vaelg(start);
    $("luk").onclick = function () { vaelg(null); };
  });

  var antal = function (id) { return omrById[id] ? omrById[id].grupperinger.length : 0; };
  var spaend = function () {
    var v = D.omraader.map(function (o) { return o.grupperinger.length; });
    return [Math.min.apply(null, v), Math.max.apply(null, v)];
  };
  function farve(n) {
    var s = spaend(), t = s[1] === s[0] ? 1 : (n - s[0]) / (s[1] - s[0]);
    return FARVER[Math.min(FARVER.length - 1, Math.floor(t * FARVER.length))];
  }

  function tekster() {
    var T = D.tekster;
    $("titel").textContent = T.titel_ekstern || T.titel;
    $("intro").textContent = T.intro_ekstern || T.intro;
    $("geo-note").textContent = T.geografi_note;
    $("infobokse").innerHTML = T.infobokse.map(function (b) {
      return "<details><summary>" + esc(b.titel) + "</summary><p>" + esc(b.tekst) + "</p></details>";
    }).join("");
    $("kilder").innerHTML = T.kilder.map(function (k) { return "<li>" + esc(k) + "</li>"; }).join("");
    $("opdateret").textContent = new Date(D.opdateret).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
  }

  function tegnKort() {
    kort = L.map("kort", { minZoom: 6, maxZoom: 11, zoomSnap: 0.5 }).fitBounds([[54.55, 8.0], [57.75, 12.8]]);
    L.tileLayer(KORT.url, { attribution: KORT.attribution, maxZoom: 11, opacity: 0.6 }).addTo(kort);

    lagOmr = L.geoJSON(GEO, {
      style: function (f) {
        return { fillColor: farve(antal(f.properties.id)), fillOpacity: 0.75, color: "#fff", weight: 1.5 };
      },
      onEachFeature: function (f, layer) {
        var o = omrById[f.properties.id];
        layer.bindTooltip("<b>" + esc(o.navn) + "</b><br>" + antal(o.id) + " grupperinger nævnt", { sticky: true });
        layer.on("click", function () { vaelg(o.id); });
      }
    }).addTo(kort);

    // Tal-etiket midt i hvert område
    GEO.features.forEach(function (f) {
      L.marker(f.properties.etiket, {
        icon: L.divIcon({ className: "", html: '<div class="omr-tal">' + antal(f.properties.id) + "</div>", iconSize: [30, 30], iconAnchor: [15, 15] }),
        keyboard: false, interactive: false
      }).addTo(kort);
    });

    // Renseanlæg som små punkter inden for områderne
    D.anlaeg.forEach(function (a) {
      L.circleMarker(a.koordinat, { radius: 4, color: "#fff", weight: 1.5, fillColor: "#1d1d1b", fillOpacity: 1 })
        .bindTooltip("<b>" + esc(a.navn) + "</b><br>" + esc(a.by))
        .on("click", function () { vaelg(a.omraade); })
        .addTo(kort);
    });

    forklaring();
  }

  function forklaring() {
    var s = spaend(), trin = [];
    for (var i = 0; i < FARVER.length; i++) {
      var lo = Math.round(s[0] + (s[1] - s[0]) * i / FARVER.length);
      var hi = Math.round(s[0] + (s[1] - s[0]) * (i + 1) / FARVER.length - (i < FARVER.length - 1 ? 1 : 0));
      if (hi < lo) hi = lo;
      trin.push('<div class="rk"><span class="sw" style="background:' + FARVER[i] + '"></span>' + (lo === hi ? lo : lo + "–" + hi) + "</div>");
    }
    $("forklaring").innerHTML = "<b>Grupperinger nævnt</b> pr. område" + trin.join("") +
      '<div class="rk"><span class="pkt"></span> renseanlæg</div><div class="rk"><span class="sw" style="background:#fff;border:1px solid #ccc"></span> ikke dækket</div>';
  }

  function vaelg(id) {
    valgtId = id;
    history.replaceState(null, "", id ? "#omraade=" + id : "#");
    lagOmr.setStyle(function (f) {
      var v = f.properties.id === id;
      return { fillColor: farve(antal(f.properties.id)), fillOpacity: 0.75, color: v ? "#1d1d1b" : "#fff", weight: v ? 3 : 1.5 };
    });
    var p = $("panel");
    if (!id) { p.hidden = true; kort.invalidateSize(); postHoejde(); return; }
    var o = omrById[id];
    var grp = o.grupperinger.map(function (g) { return grpById[g]; }).filter(Boolean)
      .sort(function (a, b) { return a.navn.localeCompare(b.navn, "da"); });
    var h = "<h2>" + esc(o.navn) + "</h2>" +
      '<div class="nogletal"><div><b>' + grp.length + "</b><span>bande- og rockergrupperinger nævnt i medierne</span></div>" +
      "<div><b>" + o.anlaeg.length + "</b><span>renseanlæg i området</span></div></div>" +
      "<h3>Grupperinger</h3><ul class='liste'>" + grp.map(function (g) { return "<li>" + esc(g.navn) + "</li>"; }).join("") + "</ul>" +
      "<h3>Renseanlæg</h3><ul class='liste'>" + o.anlaeg.map(function (a) { return "<li>" + esc(anlById[a].navn) + " <span class='note'>(" + esc(anlById[a].by) + ")</span></li>"; }).join("") + "</ul>" +
      '<div class="forbehold">' + esc(D.tekster.forbehold_bander) + "</div>";
    $("panel-indhold").innerHTML = h;
    p.hidden = false;
    kort.invalidateSize();
    postHoejde();
  }

  function tabel() {
    var rows = D.omraader.slice().sort(function (a, b) { return b.grupperinger.length - a.grupperinger.length; });
    $("tabel").innerHTML = "<table><thead><tr><th>Område</th><th class='n'>Grupperinger nævnt</th><th>Grupperinger</th><th>Renseanlæg</th></tr></thead><tbody>" +
      rows.map(function (o) {
        return "<tr><td>" + esc(o.navn) + "</td><td class='n'>" + o.grupperinger.length + "</td><td>" +
          o.grupperinger.map(function (g) { return esc(grpById[g] ? grpById[g].kort : g); }).join(", ") + "</td><td>" +
          o.anlaeg.map(function (a) { return esc(anlById[a].navn); }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  function postHoejde() {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "bandekort:hoejde", hoejde: document.documentElement.scrollHeight }, "*");
  }
  new ResizeObserver(postHoejde).observe(document.body);
})();
