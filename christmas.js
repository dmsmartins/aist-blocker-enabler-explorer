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

/* Seasonal garland; remove its whole DOM subtree when switched off. */
(() => {
  'use strict';
  if (document.getElementById('aist-lights-toggle')) return;
  let banner = null;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'aistSeasonalLights2026';
  let enabled = !preference.matches;
  try {
    if (sessionStorage.getItem(key) === 'off') enabled = false;
  } catch { /* Optional seasonal preference only. */ }
  let garland = null;

  // Each anchor is fixed to the banner. Uneven spans and cable tension
  // produce a less mechanical shape; the lamps attach to the same curve.
  const anchors = [0,96,238,349,510,624,790,886,1000];
  const dips = [20,30,17,28,21,32,16,24];
  const levels = [2,3,1,4,2,1,3,2,1];
  const tones = [
    ['#e5ad4f','#e5ad4f66'],['#eacb83','#eacb8377'],
    ['#77ad96','#77ad9666'],['#d98a88','#d98a8866'],
    ['#88b6d6','#88b6d666']
  ];
  function createGarland() {
    const layer = document.createElement('div');
    layer.className = 'aist-banner-lights';
    layer.setAttribute('aria-hidden','true');
    const ns = 'http://www.w3.org/2000/svg';
    const wire = document.createElementNS(ns,'svg');
    wire.setAttribute('class','aist-banner-lights-wire');
    wire.setAttribute('viewBox','0 0 1000 34');
    wire.setAttribute('preserveAspectRatio','none');
    const cord = document.createElementNS(ns,'path');
    let d='M0 '+levels[0];
    for(let i=0;i<dips.length;i++) {
      d+=' Q'+((anchors[i]+anchors[i+1])/2)+' '+dips[i]+' '+anchors[i+1]+' '+levels[i+1];
    }
    cord.setAttribute('d',d);
    cord.setAttribute('fill','none');
    cord.setAttribute('stroke','#35564a');
    cord.setAttribute('stroke-opacity','.8');
    cord.setAttribute('stroke-width','1.2');
    cord.setAttribute('vector-effect','non-scaling-stroke');
    wire.append(cord);
    layer.append(wire);
    for(let i=0;i<dips.length;i++) {
      const positions = i%3===0 ? [.16,.43,.72,.91] : i%3===1 ? [.09,.29,.51,.77,.94] : [.19,.48,.83];
      positions.forEach((t,j)=>{
        const x=anchors[i]+(anchors[i+1]-anchors[i])*t;
        const y=(1-t)*(1-t)*levels[i]+2*(1-t)*t*dips[i]+t*t*levels[i+1];
        const drop=2+((i*3+j*5)%8);
        const tone=tones[(i*2+j*3)%tones.length];
        const bulb=document.createElement('span');
        bulb.className='aist-banner-light';
        bulb.style.setProperty('--light-x',(x/10)+'%');
        bulb.style.setProperty('--light-y',(y+drop+3)+'px');
        bulb.style.setProperty('--light-drop',drop+'px');
        bulb.style.setProperty('--light-tilt',(((i*17+j*11)%25)-12)+'deg');
        bulb.style.setProperty('--light-width',(6+((i+j)%3))+'px');
        bulb.style.setProperty('--light-height',(9+((i*3+j)%4))+'px');
        bulb.style.setProperty('--light-color',tone[0]);
        bulb.style.setProperty('--light-halo',tone[1]);
        bulb.style.setProperty('--light-duration',(4+((i+j)%5)*.8)+'s');
        bulb.style.setProperty('--light-delay',(-i*.83-j*.61)+'s');
        layer.append(bulb);
      });
    }
    return layer;
  }
  const button=document.createElement('button');
  button.id='aist-lights-toggle';
  button.type='button';
  button.setAttribute('aria-label','Christmas lights');
  const indicator=document.createElement('span');
  indicator.className='aist-lights-indicator';
  indicator.setAttribute('aria-hidden','true');
  const label=document.createElement('span');
  button.append(indicator,label);
  function findBanner() {
    return document.querySelector('[data-christmas-banner], header.topbar, header.site-header, body > header');
  }
  function attachBanner() {
    const next = findBanner();
    if (!next) return;
    if (banner !== next) {
      if (garland) garland.remove();
      garland = null;
      banner = next;
      banner.setAttribute('data-christmas-banner', '');
      if (getComputedStyle(banner).position === 'static') banner.classList.add('aist-christmas-anchor');
    }
    if (!button.isConnected) document.body.append(button);
    render();
  }
  function render() {
    if(enabled && banner?.isConnected) {
      if(!garland || garland.parentNode !== banner) { garland=createGarland(); banner.append(garland); }
      garland.classList.toggle('is-animated',!document.hidden&&!preference.matches);
    } else if(garland) {
      garland.remove();
      garland=null;
    }
    button.setAttribute('aria-pressed',String(enabled));
    label.textContent=enabled?'Lights off':'Lights on';
    button.title=enabled?'Remove Christmas lights':'Show Christmas lights';
  }
  button.addEventListener('click',()=>{
    enabled=!enabled;
    try { sessionStorage.setItem(key,enabled?'on':'off'); } catch { /* Optional. */ }
    render();
  });
  document.addEventListener('visibilitychange',render);
  preference.addEventListener?.('change',event=>{ if(event.matches){enabled=false;render();} });
  // React-based pages create or replace their header after this script starts.
  // Ignore unrelated mutations while the current banner and garland remain intact.
  const observer = new MutationObserver(() => {
    if (!banner?.isConnected || !button.isConnected || (enabled && garland?.parentNode !== banner)) attachBanner();
  });
  observer.observe(document.body, {childList:true, subtree:true});
  attachBanner();
})();
