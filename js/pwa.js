/* Living Scene · pwa.js
   Registers the service worker (offline support). When a new version has been
   installed, the page reloads once so you're always on the latest files. */
"use strict";
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", function () {
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (reg) {
      // check for a newer version whenever the app comes back to the foreground
      document.addEventListener("visibilitychange", function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function (e) { console.warn("Service worker not registered:", e); });
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || reloaded) return;   // first install: nothing to refresh
      reloaded = true; location.reload();
    });
  });
}
