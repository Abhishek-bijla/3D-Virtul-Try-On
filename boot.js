// Runs before everything else, in browsers of any age: sets the light or dark colors, and says so if the app itself cannot start.
(function () {
  var root = document.documentElement, shown = false;
  try { root.dataset.theme = localStorage.getItem('3d-twin-theme') === 'light' ? 'light' : 'dark'; } catch (e) { root.dataset.theme = 'dark'; }
  function tell(text) {
    if (shown || root.dataset.ready) return;
    shown = true;
    var box = document.createElement('div'), p = document.createElement('p'), b = document.createElement('button');
    box.className = 'bootfail'; box.setAttribute('role', 'alert');
    p.textContent = text; b.textContent = 'Reload'; b.type = 'button'; b.className = 'primary';
    b.onclick = function () { location.reload(); };
    box.appendChild(p); box.appendChild(b); document.body.insertBefore(box, document.body.firstChild);
  }
  if (!window.HTMLScriptElement || !HTMLScriptElement.supports || !HTMLScriptElement.supports('importmap')) {
    document.addEventListener('DOMContentLoaded', function () { tell('This browser is too old for 3D Twin. Update it, or use a current Chrome, Edge, Firefox or Safari.'); });
    return;
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') tell('3D Twin could not start. If you closed its black window, start it again, then reload this page.');
    else if (e.error && !root.dataset.ready) tell('3D Twin could not start. Reload the page. If that does not help, start the app again.');
  }, true);
})();
