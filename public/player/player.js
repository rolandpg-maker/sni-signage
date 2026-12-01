// Full-screen player. Loops through the playlist, checks for changes every
// 15 seconds, and keeps playing what it has if the network drops.
const POLL_MS = 15_000;
const RELOAD_AFTER_MS = 6 * 60 * 60 * 1000; // fresh page every ~6 hours keeps the browser tidy
const startedAt = Date.now();

let playlist = [];
let version = null;
let currentId = null;
let timer = null;
let current = null; // the visible layer

async function fetchPlaylist() {
  try {
    const res = await fetch('/api/player', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    if (data.version === version) return false;
    version = data.version;
    playlist = data.items;
    return true;
  } catch {
    return false; // offline: keep the old playlist
  }
}

function report() {
  fetch('/api/player/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId: currentId }),
  }).catch(() => {});
}

function nextItem() {
  if (!playlist.length) return null;
  const idx = playlist.findIndex(i => i.id === currentId);
  return playlist[(idx + 1) % playlist.length]; // idx -1 (removed or first run) gives item 0
}

function advance() {
  clearTimeout(timer);
  if (Date.now() - startedAt > RELOAD_AFTER_MS) { location.reload(); return; }

  const item = nextItem();
  document.getElementById('idle').hidden = Boolean(item);
  if (!item) { clear(); currentId = null; report(); timer = setTimeout(advance, 5000); return; }

  currentId = item.id;
  report();
  show(item);
}

function show(item) {
  const layer = document.createElement('div');
  layer.className = 'layer';
  let done = false;
  const finish = () => { if (!done) { done = true; advance(); } };

  if (item.type === 'image') {
    const img = new Image();
    img.onload = () => { swapTo(layer); timer = setTimeout(finish, item.duration * 1000); };
    img.onerror = () => { layer.remove(); timer = setTimeout(finish, 1000); };
    img.src = item.url;
    layer.append(img);
  } else {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.autoplay = true;
    v.onended = finish;
    v.onerror = () => { layer.remove(); timer = setTimeout(finish, 1000); };
    v.onloadedmetadata = () => {
      swapTo(layer);
      // Safety net in case the video stalls and never fires "ended".
      const secs = Number.isFinite(v.duration) ? v.duration : 300;
      timer = setTimeout(finish, (secs + 10) * 1000);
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
  if (old) {
    old.classList.remove('show');
    setTimeout(() => old.remove(), 800);
  }
}

function clear() {
  if (current) { current.remove(); current = null; }
}

(async function start() {
  await fetchPlaylist();
  advance();
  // New content is picked up at the next item change, so nothing cuts off mid-video.
  setInterval(fetchPlaylist, POLL_MS);
  setInterval(report, 30_000);
})();
