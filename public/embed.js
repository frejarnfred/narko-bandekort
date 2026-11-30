/*
 * Indsæt på værtssiden sammen med iframen:
 *
 *   <iframe id="bandekort" src="https://DIT-DOMÆNE/bandekort/" title="Spildevand og bandeomtale i Danmark"
 *           style="width:100%;height:1400px;border:0" loading="lazy"></iframe>
 *   <script src="https://DIT-DOMÆNE/bandekort/embed.js"></script>
 *
 * Scriptet tilpasser iframens højde til indholdet. Uden scriptet bruges height fra style.
 */
(function () {
  window.addEventListener("message", function (e) {
    if (!e.data || e.data.type !== "bandekort:hoejde") return;
    document.querySelectorAll("iframe").forEach(function (f) {
      if (f.contentWindow === e.source) f.style.height = Math.ceil(e.data.hoejde) + 20 + "px";
    });
  });
})();
