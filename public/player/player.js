// Full-screen player.
// - Loops through the playlist; checks with the server every few seconds.
// - "Show this now" and screen-hours changes take effect straight away.
// - Ordinary playlist edits wait for the current item to finish, so nothing cuts off mid-video.
// - Keeps playing what it has if the network drops.
const POLL_MS = 5_000;
const RELOAD_AFTER_MS = 6 * 60 * 60 * 1000; // fresh page every ~6 hours keeps the browser tidy
const startedAt = Date.now();

let sig = null;
let mode = null;       // 'playlist' | 'override' | 'off'
let playlist = [];
let noContent = false;
let currentId = null;
let timer = null;
let current = null;    // the visible layer
let generation = 0;    // bumps on every change of item, so stale video events are ignored

async function poll() {
  let data;
  try {
    const res = await fetch('/api/player', { cache: 'no-store' });
    if (!res.ok) return;
    data = await res.json();
  } catch {
    return; // offline: keep going with what we have
  }
  if (data.sig === sig) return;
  sig = data.sig;

  const interrupt = data.mode !== mode || data.mode === 'override';
  mode = data.mode;
  playlist = data.items;
  noContent = Boolean(data.noContent);

  if (interrupt || !currentId) restart();
}

function report() {
  fetch('/api/player/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId: currentId, mode }),
  }).catch(() => {});
}

function restart() {
  currentId = null;
  advance();
}

function nextItem() {
  const idx = playlist.findIndex(i => i.id === currentId);
  return playlist[(idx + 1) % playlist.length]; // idx -1 (removed or first run) gives item 0
}

function advance() {
  clearTimeout(timer);
  generation += 1;
  if (Date.now() - startedAt > RELOAD_AFTER_MS) { location.reload(); return; }

  // Only show the setup hint when nothing has ever been uploaded; otherwise plain black.
  document.getElementById('idle').hidden = !(mode === 'playlist' && noContent);

  if (mode === 'off' || !playlist.length) {
    // Screen hours are over, or nothing is live: fade to black and wait for poll() to restart us.
    fadeOut();
    currentId = null;
    report();
    return;
  }

  const item = nextItem();
  currentId = item.id;
  report();
  show(item, mode === 'override');
}

function show(item, hold) {
  const gen = generation;
  const layer = document.createElement('div');
  layer.className = 'layer';
  const finish = () => { if (gen === generation) advance(); };
  const failed = () => { layer.remove(); if (gen === generation) timer = setTimeout(advance, 2000); };

  if (item.type === 'image') {
    const img = new Image();
    img.onload = () => {
      if (gen !== generation) return layer.remove();
      swapTo(layer);
      if (!hold) timer = setTimeout(finish, item.duration * 1000); // "show this now" stays put
    };
    img.onerror = failed;
    img.src = item.url;
    layer.append(img);
  } else {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.autoplay = true;
    v.loop = hold; // "show this now" loops the video
    v.onended = finish;
    v.onerror = failed;
    v.onloadedmetadata = () => {
      if (gen !== generation) return layer.remove();
      swapTo(layer);
      if (!hold) {
        // Safety net in case the video stalls and never fires "ended".
        const secs = Number.isFinite(v.duration) ? v.duration : 300;
        timer = setTimeout(finish, (secs + 10) * 1000);
      }
    };
    v.src = item.url;
    layer.append(v);
    v.play().catch(() => {});
  }
  document.body.append(layer);
}

function swapTo(layer) {
  const old = current;
  current = layer;
  requestAnimationFrame(() => layer.classList.add('show'));
  if (old) retire(old);
}

function fadeOut() {
  if (current) { retire(current); current = null; }
}

function retire(layer) {
  layer.classList.remove('show');
  setTimeout(() => {
    layer.querySelector('video')?.pause();
    layer.remove();
  }, 800);
}

(async function start() {
  await poll();
  if (!currentId && mode === null) advance(); // server unreachable at start-up: try again shortly
  setInterval(poll, POLL_MS);
  setInterval(report, 30_000);
})();
