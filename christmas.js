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

/* Christmas lights only on the explicitly marked Explorer navigation banner. */
(() => {
  'use strict';
  const banner = document.querySelector('[data-christmas-banner]');
  if (!banner || document.getElementById('aist-lights-toggle')) return;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'aistSeasonalLights2026';
  let animated = !preference.matches;
  try {
    if (sessionStorage.getItem(key) === 'off') animated = false;
  } catch { /* Optional seasonal preference only. */ }

  const garland = document.createElement('div');
  garland.className = 'aist-banner-lights';
  garland.setAttribute('aria-hidden', 'true');
  const ns = 'http://www.w3.org/2000/svg';
  const wire = document.createElementNS(ns, 'svg');
  wire.setAttribute('class', 'aist-banner-lights-wire');
  wire.setAttribute('viewBox', '0 0 1000 9');
  wire.setAttribute('preserveAspectRatio', 'none');
  const cord = document.createElementNS(ns, 'path');
  let d = 'M0 1';
  for (let x = 0; x < 1000; x += 125) d += ' Q' + (x+62.5) + ' 8 ' + (x+125) + ' 1';
  cord.setAttribute('d', d);
  cord.setAttribute('fill', 'none');
  cord.setAttribute('stroke', '#b0c1c8');
  cord.setAttribute('stroke-width', '1');
  cord.setAttribute('vector-effect', 'non-scaling-stroke');
  wire.append(cord);
  garland.append(wire);
  const tones = ['#ffe2a0','#b9e6d3','#e9a1a1','#c4e3fa','#fff1d2'];
  const count = 40;
  for (let i=0; i<count; i++) {
    const x = (i+.5)/count;
    const t = (x*8)%1;
    const bulb = document.createElement('span');
    bulb.className = 'aist-banner-light';
    bulb.style.setProperty('--light-x', (x*100)+'%');
    bulb.style.setProperty('--light-y', (2+14*t*(1-t))+'px');
    bulb.style.setProperty('--light-color', tones[(i*3)%tones.length]);
    bulb.style.setProperty('--light-duration', (4+(i%5)*.8)+'s');
    bulb.style.setProperty('--light-delay', (-i*.73)+'s');
    garland.append(bulb);
  }
  banner.append(garland);

  const button = document.createElement('button');
  button.id = 'aist-lights-toggle';
  button.type = 'button';
  button.setAttribute('aria-label', 'Christmas lights animation');
  const indicator = document.createElement('span');
  indicator.className = 'aist-lights-indicator';
  indicator.setAttribute('aria-hidden','true');
  const label = document.createElement('span');
  button.append(indicator,label);
  document.body.append(button);
  function render() {
    garland.classList.toggle('is-animated', animated && !document.hidden);
    button.setAttribute('aria-pressed', String(animated));
    label.textContent = animated ? 'Lights off' : 'Lights on';
    button.title = animated ? 'Stop the Christmas lights animation' : 'Start the Christmas lights animation';
  }
  button.addEventListener('click', () => {
    animated = !animated;
    try { sessionStorage.setItem(key,animated?'on':'off'); } catch { /* Optional. */ }
    render();
  });
  document.addEventListener('visibilitychange',render);
  preference.addEventListener?.('change',event=>{ if(event.matches){animated=false;render();} });
  render();
})();
