// SNI Screen control panel.
const $ = sel => document.querySelector(sel);
let items = [];

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { location.href = '/login'; throw new Error('Logged out'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ---------- Status + list ----------
async function refresh({ rebuild = false } = {}) {
  let data;
  try { data = await api('GET', '/api/items'); }
  catch { showStatus(false, 'Cannot reach the screen box'); return; }

  const changed = rebuild || JSON.stringify(data.items) !== JSON.stringify(items);
  items = data.items;
  if (changed) render();

  const current = items.find(i => i.id === data.nowPlaying);
  showStatus(data.playerOnline, data.playerOnline
    ? (current ? `Screen online, showing "${current.name}"` : 'Screen online')
    : 'Screen offline (is the box switched on?)');
  document.querySelectorAll('.row').forEach(r => r.classList.toggle('now', r.dataset.id === data.nowPlaying));
}

function showStatus(online, text) {
  const el = $('#status');
  el.textContent = text;
  el.className = 'status ' + (online ? 'online' : 'offline');
}

function render() {
  const list = $('#list');
  // Don't wipe a box someone is typing in.
  if (list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return;
  list.innerHTML = '';
  $('#empty').hidden = items.length > 0;
  const shown = items.filter(i => i.enabled).length;
  $('#count').textContent = items.length ? `(${shown} of ${items.length} showing)` : '';

  items.forEach((item, idx) => {
    const row = $('#row').content.firstElementChild.cloneNode(true);
    row.dataset.id = item.id;
    row.classList.toggle('off', !item.enabled);

    const src = '/media/' + item.file;
    const thumb = item.type === 'image' ? new Image() : document.createElement('video');
    thumb.src = item.type === 'image' ? src : src + '#t=0.5';
    if (item.type === 'video') { thumb.muted = true; thumb.preload = 'metadata'; }
    else { thumb.alt = ''; thumb.loading = 'lazy'; }
    row.querySelector('.thumb').append(thumb);

    const name = row.querySelector('.name');
    name.value = item.name;
    name.addEventListener('change', () => update(item.id, { name: name.value }));

    row.querySelector('.badge').textContent = item.type;
    const secs = row.querySelector('.secs');
    if (item.type === 'image') {
      const d = row.querySelector('.duration');
      d.value = item.duration;
      d.addEventListener('change', () => update(item.id, { duration: Number(d.value) }));
    } else {
      secs.textContent = 'Plays to the end';
    }

    const en = row.querySelector('.enabled');
    en.checked = item.enabled;
    en.addEventListener('change', () => update(item.id, { enabled: en.checked }));

    const up = row.querySelector('.up'), down = row.querySelector('.down');
    up.disabled = idx === 0;
    down.disabled = idx === items.length - 1;
    up.addEventListener('click', () => move(idx, -1));
    down.addEventListener('click', () => move(idx, 1));

    row.querySelector('.delete').addEventListener('click', async () => {
      if (!confirm(`Delete "${item.name}"? This can't be undone.`)) return;
      await act(() => api('DELETE', '/api/items/' + item.id));
    });

    list.append(row);
  });
}

async function act(fn) {
  try { await fn(); }
  catch (e) { alert(e.message); }
  document.activeElement?.blur?.();
  await refresh({ rebuild: true });
}

const update = (id, patch) => act(() => api('PATCH', '/api/items/' + id, patch));

function move(idx, delta) {
  const ids = items.map(i => i.id);
  const [id] = ids.splice(idx, 1);
  ids.splice(idx + delta, 0, id);
  act(() => api('PUT', '/api/order', { ids }));
}

// ---------- Upload (XHR so we can show progress on slow WiFi) ----------
$('#files').addEventListener('change', e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;

  const form = new FormData();
  files.forEach(f => form.append('files', f));
  const bar = $('#progress'), fill = bar.firstElementChild, msg = $('#upload-msg');
  bar.hidden = false; fill.style.width = '0'; msg.className = ''; msg.textContent = `Uploading ${files.length} file(s)…`;

  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/items');
  xhr.upload.onprogress = ev => { if (ev.lengthComputable) fill.style.width = (ev.loaded / ev.total * 100) + '%'; };
  xhr.onload = () => {
    bar.hidden = true;
    let data = {};
    try { data = JSON.parse(xhr.responseText); } catch {}
    if (xhr.status === 401) { location.href = '/login'; return; }
    if (xhr.status >= 400) { msg.className = 'error'; msg.textContent = data.error || 'Upload failed'; }
    else msg.textContent = `Added ${data.added.length} item(s). They're now in the playlist.`;
    refresh({ rebuild: true });
  };
  xhr.onerror = () => { bar.hidden = true; msg.className = 'error'; msg.textContent = 'Upload failed. Check your connection.'; };
  xhr.send(form);
});

$('#logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  location.href = '/login';
});

refresh({ rebuild: true });
setInterval(refresh, 5000);
