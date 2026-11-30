/* Narko/Bandekort – Kriminologisk Observatorium, KU */
(function () {
  "use strict";

  // ---- Konfiguration (N2): kortgrundlag kan skiftes her ----
  var KORT = {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap-bidragydere",
    maxR: 26, minR: 4
  };

  var D, GEO, kort, lagSpild, lagBande, lagHeat, tilstand = { stof: "Kokain", bander: false, heat: true, visning: "anlaeg", valgt: null, fane: "spild" };
  var FARVER = ["#f6e7e2", "#e9bcae", "#d38d7c", "#b55a4d", "#8a2a23"];  // samme skala som den eksterne version
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tal = function (v, d) { return v == null ? "–" : Number(v).toLocaleString("da-DK", { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }); };
  var grpById = {}, omrById = {}, anlById = {};

  Promise.all([
    fetch("data/data.json").then(function (r) { return r.json(); }),
    fetch("data/omraader.geojson").then(function (r) { return r.json(); })
  ]).then(function (res) {
    var data = res[0]; GEO = res[1];
    D = data;
    // Udpak kompakt format fra build-scriptet
    D.anlaeg.forEach(function (a) { Object.keys(a.maalinger).forEach(function (s) { var m = a.maalinger[s]; a.maalinger[s] = { vaerdi: m[0], indeks: m[1], placering: m[2] }; }); });
    D.omraader.forEach(function (o) { Object.keys(o.median).forEach(function (s) { var m = o.median[s]; o.median[s] = { vaerdi: m[0], indeks: m[1] }; }); });
    D.grupperinger.forEach(function (g) { grpById[g.id] = g; });
    D.omraader.forEach(function (o) { omrById[o.id] = o; });
    D.anlaeg.forEach(function (a) { anlById[a.id] = a; });
    laesHash();
    tekster();
    kontroller();
    tegnKort();
    hierarki();
    cheatSheets();
    opdater();
    if (tilstand.valgt) visPanel(tilstand.valgt);
  });

  // ---------- URL-tilstand (K5) ----------
  function laesHash() {
    var p = new URLSearchParams(location.hash.slice(1));
    if (p.get("stof")) tilstand.stof = p.get("stof");
    tilstand.bander = p.get("bander") === "1";
    tilstand.heat = p.get("heat") !== "0";
    if (p.get("visning") === "omraade") tilstand.visning = "omraade";
    if (p.get("valgt")) tilstand.valgt = p.get("valgt");
  }
  function skrivHash() {
    var p = new URLSearchParams({ stof: tilstand.stof });
    if (tilstand.bander) p.set("bander", "1");
    if (!tilstand.heat) p.set("heat", "0");
    if (tilstand.visning === "omraade") p.set("visning", "omraade");
    if (tilstand.valgt) p.set("valgt", tilstand.valgt);
    history.replaceState(null, "", "#" + p.toString());
  }

  // ---------- Tekster ----------
  function tekster() {
    var T = D.tekster;
    $("titel").textContent = T.titel;
    $("intro").textContent = T.intro;
    $("geo-note").textContent = T.geografi_note;
    $("hier-forklaring").textContent = T.hierarki_forklaring;
    $("infobokse").innerHTML = T.infobokse.map(function (b) {
      return "<details><summary>" + esc(b.titel) + "</summary><p>" + esc(b.tekst) + "</p></details>";
    }).join("");
    $("kilder").innerHTML = T.kilder.map(function (k) { return "<li>" + esc(k) + "</li>"; }).join("");
    $("opdateret").textContent = new Date(D.opdateret).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
  }

  function kontroller() {
    var sel = $("stof");
    sel.innerHTML = D.stoffer.map(function (s) {
      return "<option" + (s === tilstand.stof ? " selected" : "") + ">" + esc(s) + "</option>";
    }).join("");
    sel.onchange = function () { tilstand.stof = sel.value; opdater(); if (tilstand.valgt) visPanel(tilstand.valgt); };
    $("bander").checked = tilstand.bander;
    $("bander").onchange = function (e) { tilstand.bander = e.target.checked; opdater(); };
    $("heat").checked = tilstand.heat;
    $("heat").onchange = function (e) { tilstand.heat = e.target.checked; opdater(); };
    document.querySelectorAll("input[name=visning]").forEach(function (r) {
      r.checked = r.value === tilstand.visning;
      r.onchange = function () { tilstand.visning = r.value; tilstand.valgt = null; $("panel").hidden = true; opdater(); };
    });
    $("luk").onclick = function () { tilstand.valgt = null; $("panel").hidden = true; skrivHash(); kort.invalidateSize(); };
  }

  // ---------- Kort ----------
  function tegnKort() {
    kort = L.map("kort", { minZoom: 6, maxZoom: 12, zoomSnap: 0.5 }).fitBounds([[54.55, 8.0], [57.75, 12.8]]);
    L.tileLayer(KORT.url, { attribution: KORT.attribution, maxZoom: 12 }).addTo(kort);
    // Heatmap-lag ligger under cirklerne
    kort.createPane("omr").style.zIndex = 350;
    var v = D.omraader.map(function (o) { return o.grupperinger.length; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    var heatFarve = function (n) { var t = hi === lo ? 1 : (n - lo) / (hi - lo); return FARVER[Math.min(FARVER.length - 1, Math.floor(t * FARVER.length))]; };
    lagHeat = L.geoJSON(GEO, {
      pane: "omr",
      style: function (f) { return { fillColor: heatFarve(omrById[f.properties.id].grupperinger.length), fillOpacity: 0.5, color: "#fff", weight: 1 }; },
      onEachFeature: function (f, layer) {
        var o = omrById[f.properties.id];
        layer.bindTooltip("<b>" + esc(o.navn) + "</b><br>" + o.grupperinger.length + " grupperinger nævnt", { sticky: true });
        layer.on("click", function () { visPanel(o.id); });
      }
    });
    lagHeat.lo = lo; lagHeat.hi = hi;
    lagSpild = L.layerGroup().addTo(kort);
    lagBande = L.layerGroup().addTo(kort);
  }

  function centroid(ids) {
    var la = 0, lo = 0;
    ids.forEach(function (id) { la += anlById[id].koordinat[0]; lo += anlById[id].koordinat[1]; });
    return [la / ids.length, lo / ids.length];
  }

  function enheder() {
    if (tilstand.visning === "anlaeg") {
      return D.anlaeg.map(function (a) { return { id: a.id, navn: a.navn + " (" + a.by + ")", k: a.koordinat, v: a.maalinger[tilstand.stof].vaerdi, grp: a.grupperinger }; });
    }
    return D.omraader.map(function (o) {
      var grp = [];
      o.anlaeg.forEach(function (id) { anlById[id].grupperinger.forEach(function (g) { if (grp.indexOf(g) < 0) grp.push(g); }); });
      return { id: o.id, navn: o.navn, k: centroid(o.anlaeg), v: o.median[tilstand.stof].vaerdi, grp: grp };
    });
  }

  function opdater() {
    skrivHash();
    lagSpild.clearLayers(); lagBande.clearLayers();
    if (tilstand.heat) lagHeat.addTo(kort); else kort.removeLayer(lagHeat);
    var E = enheder();
    var max = Math.max.apply(null, D.anlaeg.map(function (a) { return a.maalinger[tilstand.stof].vaerdi; })) || 1;
    var r = function (v) { return Math.max(KORT.minR, Math.sqrt(v / max) * KORT.maxR); };  // areal ∝ værdi (S2)
    E.slice().sort(function (a, b) { return b.v - a.v; }).forEach(function (e) {
      var m = L.circleMarker(e.k, {
        radius: r(e.v), color: tilstand.bander && e.grp.length ? getVar("--bande") : getVar("--spildevand"),
        weight: tilstand.bander && e.grp.length ? 3 : 1, fillColor: getVar("--spildevand"), fillOpacity: 0.5
      });
      m.bindTooltip("<b>" + esc(e.navn) + "</b><br>" + esc(tilstand.stof) + ": " + tal(e.v) + " mg/1.000 pers./døgn" +
        (tilstand.bander ? "<br>" + e.grp.length + " grupperinger omtalt" : ""));
      m.on("click", function () { visPanel(e.id); });
      m.on("keypress", function (ev) { if (ev.originalEvent.key === "Enter") visPanel(e.id); });
      lagSpild.addLayer(m);
      if (tilstand.bander && e.grp.length) {
        lagBande.addLayer(L.marker(e.k, {
          icon: L.divIcon({ className: "", html: '<div class="bandeikon">' + e.grp.length + "</div>", iconSize: [18, 18], iconAnchor: [-r(e.v) + 12, r(e.v) + 4] }),
          keyboard: false, interactive: false
        }));
      }
    });
    if (tilstand.bander) {  // B2: byer uden renseanlæg
      D.byer_uden_anlaeg.forEach(function (b) {
        if (!b.grupperinger.length) return;
        lagBande.addLayer(L.marker(b.koordinat, { icon: L.divIcon({ className: "", html: '<div class="uden-anlaeg"></div>', iconSize: [12, 12] }) })
          .bindTooltip("<b>" + esc(b.by) + "</b><br>Ingen spildevandsmåling<br>Omtalt: " + b.grupperinger.map(function (g) { return esc(grpById[g] ? grpById[g].kort : g); }).join(", ")));
      });
    }
    forklaring(max);
    tabel();
  }

  function getVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

  function forklaring(max) {
    var s = function (v) { var d = 2 * Math.max(KORT.minR, Math.sqrt(v / max) * KORT.maxR); return '<span class="c" style="width:' + d + "px;height:" + d + 'px"></span>'; };
    var h = "<b>" + esc(tilstand.stof) + "</b>, mg/1.000 personer/døgn" +
      '<div class="rk">' + s(max) + tal(max, 0) + '</div><div class="rk">' + s(max / 4) + tal(max / 4, 0) + "</div>";
    if (tilstand.bander) h += '<div class="rk"><span class="b"></span> grupperinger omtalt (tal = antal)</div><div class="rk"><span class="d"></span> by uden renseanlæg</div>';
    if (tilstand.heat) h += '<div style="margin-top:6px"><b>Grupperinger nævnt</b> pr. område</div><div class="rk">' + lagHeat.lo + "&nbsp;" +
      FARVER.map(function (c) { return '<span class="sw" style="background:' + c + '"></span>'; }).join("") + "&nbsp;" + lagHeat.hi + "</div>";
    $("forklaring").innerHTML = h;
  }

  // ---------- Panel (K4) ----------
  function visPanel(id) {
    var erOmr = !!omrById[id] && !anlById[id];
    if (!anlById[id] && !omrById[id]) return;
    tilstand.valgt = id; skrivHash();
    var p = $("panel");
    p.hidden = false;
    kort.invalidateSize();
    var o = erOmr ? omrById[id] : omrById[anlById[id].omraade];
    var a = erOmr ? null : anlById[id];
    var grp = erOmr ? enheder().filter(function (e) { return e.id === id; })[0].grp : a.grupperinger;
    var h = "<h2>" + esc(erOmr ? o.navn : a.navn) + "</h2><div class='note'>" + esc(erOmr ? o.anlaeg.length + " renseanlæg" : a.by + " · " + o.navn) + "</div>";
    h += '<div class="faner" role="tablist"><button role="tab" data-f="spild" aria-selected="' + (tilstand.fane === "spild") + '">Spildevand</button>' +
      '<button role="tab" data-f="grp" aria-selected="' + (tilstand.fane === "grp") + '">Grupperinger (' + grp.length + ")</button></div>";
    h += tilstand.fane === "spild" ? panelSpild(a, o) : panelGrp(grp, o);
    $("panel-indhold").innerHTML = h;
    p.querySelectorAll("[data-f]").forEach(function (b) { b.onclick = function () { tilstand.fane = b.dataset.f; visPanel(id); }; });
    p.querySelectorAll("[data-grp]").forEach(function (b) { b.onclick = function () { visCheat(b.dataset.grp); }; });
    postHoejde();
  }

  function panelSpild(a, o) {
    var s = tilstand.stof, h = "";
    if (a) {
      var m = a.maalinger[s];
      h += '<div class="nogletal"><div><b>' + tal(m.vaerdi) + "</b><span>" + esc(s) + ", mg/1.000 pers./døgn</span></div>" +
        "<div><b>" + m.placering + " af " + D.anlaeg.length + "</b><span>placering blandt anlæg</span></div>" +
        "<div><b>" + (m.indeks == null ? "–" : m.indeks) + "</b><span>indeks (landsmedian = 100)</span></div>" +
        "<div><b>" + esc(a.profil) + "</b><span>samlet stofsignal</span></div></div>";
      h += "<h3>Stofprofil</h3>" + profil(a.maalinger);
    } else {
      h += '<div class="nogletal"><div><b>' + tal(o.median[s].vaerdi) + "</b><span>" + esc(s) + ", median af anlæg</span></div>" +
        "<div><b>" + (o.median[s].indeks == null ? "–" : o.median[s].indeks) + "</b><span>indeks (landsmedian = 100)</span></div></div>";
      h += "<h3>Stofprofil (median)</h3>" + profil(o.median);
      h += "<h3>Anlæg i området</h3><table><tr><th>Anlæg</th><th class='n'>" + esc(s) + "</th></tr>" +
        o.anlaeg.map(function (id) { var x = anlById[id]; return "<tr><td>" + esc(x.navn) + "</td><td class='n'>" + tal(x.maalinger[s].vaerdi) + "</td></tr>"; }).join("") + "</table>";
    }
    h += "<p class='note'>Områdets højeste stoffer i forhold til landsniveau: " + o.top3.map(esc).join(", ") + ".</p>";
    if (D.metabolit_stoffer.indexOf(s) >= 0) h += "<p class='note'>" + esc(s) + " er målt som metabolit.</p>";
    h += '<div class="forbehold">' + esc(D.tekster.forbehold_spildevand) + "</div>";
    return h;
  }

  function profil(maal) {
    var cap = 400;
    return D.stoffer.filter(function (s) { return maal[s].indeks != null; })
      .sort(function (x, y) { return maal[y].indeks - maal[x].indeks; })
      .map(function (s) {
        var i = maal[s].indeks, w = Math.min(i, cap) / cap * 100;
        return '<div class="profil-row' + (s === tilstand.stof ? " valgt" : "") + '"><span>' + esc(s) + '</span><span class="profil-bar" title="Indeks ' + i + '"><i style="width:' + w + '%"></i><span class="lands" style="left:' + (100 / cap * 100) + '%"></span></span><span class="v">' + i + (i > cap ? "▸" : "") + "</span></div>";
      }).join("") + "<p class='note'>Indeks 100 (lodret streg) = landsmedianen for stoffet. Søjler er afskåret ved 400.</p>";
  }

  function narkoTekst(nr) {
    if (!nr || !nr.n) return "ingen artikler";
    if (nr.pct == null) return nr.narko + " af " + nr.n + " artikler om narko";
    return tal(nr.pct, 1) + " % (" + nr.narko + " af " + nr.n + "; 95 %-interval " + tal(nr.interval[0], 0) + "–" + tal(nr.interval[1], 0) + " %)";
  }

  function panelGrp(grp, o) {
    var h = "<p>" + esc(o.tekst) + "</p>";
    var artikler = 0;
    grp.forEach(function (id) { var g = grpById[id]; if (g && g.omraader[o.id]) artikler += g.omraader[o.id].artikler; });
    if (!grp.length) h += "<p>Ingen grupperinger registreret ved dette anlæg.</p>";
    grp.slice().sort(function (x, y) {
      var ax = grpById[x] && grpById[x].omraader[o.id] ? grpById[x].omraader[o.id].artikler : 0;
      var ay = grpById[y] && grpById[y].omraader[o.id] ? grpById[y].omraader[o.id].artikler : 0;
      return ay - ax;
    }).forEach(function (id) {
      var g = grpById[id]; if (!g) return;
      var lok = g.omraader[o.id] || { artikler: 0 };
      h += '<div class="grp"><button class="navn" data-grp="' + esc(id) + '">' + esc(g.navn) + "</button>" +
        '<span class="styrke" title="Datastyrke på landsplan">' + esc(g.national.datastyrke) + "</span>" +
        '<div class="meta">Artikler i ' + esc(o.navn) + ": " + lok.artikler + "</div>" +
        '<div class="meta">Narkorelevans, hele landet: ' + narkoTekst(g.national) + "</div>" +
        (lok.narkorelevans ? '<div class="meta">Narkorelevans i området: ' + narkoTekst(lok.narkorelevans) + "</div>" : "") + "</div>";
    });
    h += '<div class="nogletal" style="margin-top:12px"><div><b>' + grp.length + "</b><span>grupperinger omtalt</span></div><div><b>" + artikler + "</b><span>artikler i området (en artikel kan nævne flere)</span></div></div>";
    h += '<div class="forbehold"><b>' + esc(D.tekster.fortolkning) + "</b><br>" + esc(D.tekster.forbehold_bander) + "</div>";
    return h;
  }

  // ---------- Tabelvisning (A2) ----------
  function tabel() {
    var s = tilstand.stof;
    var rows = D.anlaeg.slice().sort(function (x, y) { return y.maalinger[s].vaerdi - x.maalinger[s].vaerdi; });
    $("tabel").innerHTML = "<table><caption class='note'>" + esc(s) + ", mg pr. 1.000 personer pr. døgn</caption><thead><tr><th>Renseanlæg</th><th>Område</th><th class='n'>Måling</th><th class='n'>Indeks</th><th class='n'>Placering</th><th>Grupperinger omtalt</th></tr></thead><tbody>" +
      rows.map(function (a) {
        var m = a.maalinger[s];
        return "<tr><td>" + esc(a.navn) + "</td><td>" + esc(omrById[a.omraade].navn) + "</td><td class='n'>" + tal(m.vaerdi) + "</td><td class='n'>" + (m.indeks == null ? "–" : m.indeks) + "</td><td class='n'>" + m.placering + "</td><td>" + a.grupperinger.map(function (g) { return esc(grpById[g] ? grpById[g].kort : g); }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  // ---------- Lag 3: hierarki ----------
  function hierarki() {
    var min = D.indstillinger.datastyrke.mellem_min_n;
    var med = D.grupperinger.filter(function (g) { return g.national.n >= min; }).sort(function (a, b) { return b.national.pct - a.national.pct; });
    var lav = D.grupperinger.filter(function (g) { return g.national.n < min && g.national.n > 0; });
    var maxX = 100;
    var x = function (v) { return (v / maxX * 100) + "%"; };
    $("hier-liste").innerHTML = '<div class="hier-akse"><div></div><div><span>0 %</span><span>50 %</span><span>100 %</span></div><div></div></div>' +
      med.map(function (g) {
        var n = g.national;
        return '<div class="hier-row"><button class="navn" style="all:unset;cursor:pointer;color:var(--fokus);text-decoration:underline" data-grp="' + esc(g.id) + '">' + esc(g.kort) + "</button>" +
          '<div class="hier-skala" role="img" aria-label="' + esc(g.kort) + ": " + tal(n.pct, 1) + " procent, interval " + n.interval[0] + " til " + n.interval[1] + '">' +
          '<span class="ci" style="left:' + x(n.interval[0]) + ";width:" + x(n.interval[1] - n.interval[0]) + '"></span><span class="pkt" style="left:' + x(n.pct) + '"></span></div>' +
          "<div>" + tal(n.pct, 1) + " % <span class='note'>(n=" + n.n + ", " + n.datastyrke.toLowerCase() + ")</span></div></div>";
      }).join("") + "<p class='note'>Punkt = narkorelevans. Streg = 95 %-interval. Overlappende streger betyder, at forskellen ikke kan skelnes fra tilfældigheder.</p>";
    $("hier-lav").innerHTML = "<table><tr><th>Gruppering</th><th class='n'>Narkorelaterede artikler</th></tr>" +
      lav.map(function (g) { return "<tr><td>" + esc(g.navn) + "</td><td class='n'>" + g.national.narko + " af " + g.national.n + "</td></tr>"; }).join("") + "</table>";
    document.querySelectorAll("#hierarki [data-grp]").forEach(function (b) { b.onclick = function () { visCheat(b.dataset.grp); }; });
  }

  // ---------- Lag 4: cheat sheets ----------
  function cheatSheets() {
    var link = function (ids) { return ids.length ? ids.map(function (i) { return grpById[i] ? '<a href="#" data-grp="' + esc(i) + '">' + esc(grpById[i].kort) + "</a>" : ""; }).join(", ") : "–"; };
    $("cheat-liste").innerHTML = D.grupperinger.slice().sort(function (a, b) { return b.national.n - a.national.n; }).map(function (g) {
      var omr = Object.keys(g.omraader).map(function (o) { return '<span class="chip">' + esc(omrById[o].navn) + " (" + g.omraader[o].artikler + ")</span>"; }).join("");
      return '<article class="kort-grp" id="grp-' + esc(g.id) + '" data-soeg="' + esc((g.navn + " " + g.kort).toLowerCase()) + '">' +
        "<h3>" + esc(g.navn) + (g.kort !== g.navn ? " (" + esc(g.kort) + ")" : "") + "</h3>" +
        '<div class="note">' + esc(g.type) + " · Status: " + esc(g.status) + " · " + g.national.n + " artikler i alt</div>" +
        "<p>" + (g.tekst ? esc(g.tekst) : "<i>Beskrivelse afventer.</i>") + "</p>" +
        "<div class='meta'>Omtalt i: " + (omr || "–") + "</div>" +
        "<div class='meta'>Alliancer: " + link(g.alliancer) + "</div><div class='meta'>Konflikter: " + link(g.konflikter) + "</div></article>";
    }).join("");
    $("cheat-liste").querySelectorAll("a[data-grp]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); visCheat(a.dataset.grp); }; });
    $("soeg").oninput = function (e) {
      var q = e.target.value.trim().toLowerCase();
      document.querySelectorAll(".kort-grp").forEach(function (el) { el.hidden = q && el.dataset.soeg.indexOf(q) < 0; });
      postHoejde();
    };
  }

  function visCheat(id) {
    var el = $("grp-" + id); if (!el) return;
    $("soeg").value = ""; document.querySelectorAll(".kort-grp").forEach(function (x) { x.hidden = false; x.classList.remove("fremhaevet"); });
    el.classList.add("fremhaevet");
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true });
  }

  // ---------- Embedding: send højde til værtssiden (E2) ----------
  function postHoejde() {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "bandekort:hoejde", hoejde: document.documentElement.scrollHeight }, "*");
  }
  new ResizeObserver(postHoejde).observe(document.body);
})();
