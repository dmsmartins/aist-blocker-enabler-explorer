/* Standalone decoration: never reads or writes assessment data or localStorage. */
(() => {
  'use strict';
  if (!document.body || document.getElementById('aist-christmas-toggle')) return;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'aistSeasonalSnow2026';
  let enabled = !preference.matches;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved === 'off') enabled = false;
    else if (saved === 'on' && !preference.matches) enabled = true;
  } catch { /* Optional preference only; never block the application. */ }
  const layer = document.createElement('div');
  layer.id = 'aist-christmas-snow';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  const button = document.createElement('button');
  button.id = 'aist-christmas-toggle';
  button.type = 'button';
  button.textContent = '❄';
  button.setAttribute('aria-label', 'Christmas snowfall');
  document.body.append(layer, button);
  function render() {
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? 'Turn off Christmas snow' : 'Turn on Christmas snow';
    const visible = enabled && !document.hidden;
    layer.hidden = !visible;
    if (!visible) { layer.replaceChildren(); return; }
    if (layer.childElementCount) return;
    const count = window.matchMedia('(max-width: 700px)').matches ? 12 : 22;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('span');
      flake.className = 'aist-christmas-flake';
      flake.style.setProperty('--snow-x', ((i * 37 + 9) % 100) + '%');
      flake.style.setProperty('--snow-size', (2 + (i % 4)) + 'px');
      flake.style.setProperty('--snow-duration', (13 + (i * 7 % 13)) + 's');
      flake.style.setProperty('--snow-delay', (-i * 2.7) + 's');
      flake.style.setProperty('--snow-drift', (i % 2 ? -28 : 28) + 'px');
      flake.style.setProperty('--snow-opacity', String(.38 + (i % 4) * .08));
      fragment.append(flake);
    }
    layer.append(fragment);
  }
  button.addEventListener('click', () => {
    enabled = !enabled;
    try { sessionStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* Optional. */ }
    render();
  });
  document.addEventListener('visibilitychange', render);
  preference.addEventListener?.('change', event => { if (event.matches) { enabled = false; render(); } });
  render();
})();
