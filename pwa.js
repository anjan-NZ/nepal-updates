// Registers the service worker and shows an "Install app" button when the browser offers it.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* no offline: fine */ }); });
  }
  var ev = null, btn = document.getElementById('installBtn'), row = document.getElementById('installRow');
  if (!btn || !row) return;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ev = e; row.hidden = false; });
  btn.addEventListener('click', function () {
    if (!ev) return;
    ev.prompt();
    ev.userChoice.then(function () { ev = null; row.hidden = true; });
  });
  window.addEventListener('appinstalled', function () { row.hidden = true; });
})();
