// SNI Screen control panel.
const $ = sel => document.querySelector(sel);
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // show Monday first

let state = { items: [], liveIds: [] };
let lastListKey = '';
let scheduleLoaded = false;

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

const prettyDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const prettyTime = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// ---------- Status, banner, list ----------
async function refresh({ rebuild = false } = {}) {
  let data;
  try { data = await api('GET', '/api/items'); }
  catch { showStatus(false, 'Cannot reach the screen box'); return; }
  state = data;

  const key = JSON.stringify([data.items, data.liveIds, data.today]);
  if (rebuild || key !== lastListKey) { lastListKey = key; renderList(); }
  if (!scheduleLoaded) { renderSchedule(data.settings.schedule); scheduleLoaded = true; }

  const byId = id => data.items.find(i => i.id === id);

  // Interrupt banner
  const ov = data.override;
  $('#override-banner').hidden = !ov;
  if (ov) {
    $('#override-name').textContent = `"${byId(ov.itemId)?.name || 'item'}"`;
    $('#override-until').textContent = ov.until ? `Until ${prettyTime(ov.until)}, then back to the playlist` : 'Until you stop it';
  }

  // Status line
  let text;
  if (!data.playerOnline) text = 'Screen offline (is the box switched on?)';
  else if (data.mode === 'off') text = 'Screen online, outside screen hours (showing black)';
  else if (data.nowPlaying) text = `Screen online, showing "${byId(data.nowPlaying)?.name || '…'}"`;
  else text = 'Screen online, nothing to show right now';
  showStatus(data.playerOnline, text);

  document.querySelectorAll('.row').forEach(r => r.classList.toggle('now', r.dataset.id === data.nowPlaying));
}

function showStatus(online, text) {
  const el = $('#status');
  el.textContent = text;
  el.className = 'status ' + (online ? 'online' : 'offline');
}

// Why an item isn't on the playlist right now (empty if it is).
function itemState(item) {
  if (state.liveIds.includes(item.id)) return '';
  if (!item.enabled) return '';
  if (item.endDate && item.endDate < state.today) return `Ended ${prettyDate(item.endDate)}`;
  if (item.startDate && item.startDate > state.today) return `Starts ${prettyDate(item.startDate)}`;
  return '';
}

function renderList() {
  const list = $('#list');
  // Don't wipe a box someone is typing in.
  const a = document.activeElement;
  if (list.contains(a) && a.tagName === 'INPUT' && a.type !== 'checkbox') return;

  const items = state.items;
  list.innerHTML = '';
  $('#empty').hidden = items.length > 0;
  $('#count').textContent = items.length ? `(${state.liveIds.length} of ${items.length} showing)` : '';

  items.forEach((item, idx) => {
    const row = $('#row').content.firstElementChild.cloneNode(true);
    row.dataset.id = item.id;
    row.classList.toggle('off', !state.liveIds.includes(item.id));

    const src = '/media/' + item.file;
    const thumb = item.type === 'image' ? new Image() : document.createElement('video');
    thumb.src = item.type === 'image' ? src : src + '#t=0.5';
    if (item.type === 'video') { thumb.muted = true; thumb.preload = 'metadata'; thumb.playsInline = true; }
    else { thumb.alt = ''; thumb.loading = 'lazy'; }
    row.querySelector('.thumb').append(thumb);

    const name = row.querySelector('.name');
    name.value = item.name;
    name.addEventListener('change', () => update(item.id, { name: name.value }));

    row.querySelector('.badge').textContent = item.type;
    row.querySelector('.state').textContent = itemState(item);
    const secs = row.querySelector('.secs');
    if (item.type === 'image') {
      const d = row.querySelector('.duration');
      d.value = item.duration;
      d.addEventListener('change', () => update(item.id, { duration: Number(d.value) }));
    } else {
      secs.textContent = 'Plays to the end';
    }

    const from = row.querySelector('.from'), until = row.querySelector('.until');
    from.value = item.startDate || '';
    until.value = item.endDate || '';
    from.addEventListener('change', () => update(item.id, { startDate: from.value }));
    until.addEventListener('change', () => update(item.id, { endDate: until.value }));

    const en = row.querySelector('.enabled');
    en.checked = item.enabled;
    en.addEventListener('change', () => update(item.id, { enabled: en.checked }));

    const up = row.querySelector('.up'), down = row.querySelector('.down');
    up.disabled = idx === 0;
    down.disabled = idx === items.length - 1;
    up.addEventListener('click', () => move(idx, -1));
    down.addEventListener('click', () => move(idx, 1));

    row.querySelector('.now').addEventListener('click', () => showNow(item));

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
  const ids = state.items.map(i => i.id);
  const [id] = ids.splice(idx, 1);
  ids.splice(idx + delta, 0, id);
  act(() => api('PUT', '/api/order', { ids }));
}

// ---------- Show now ----------
function showNow(item) {
  const dlg = $('#now-dialog');
  $('#now-name').textContent = item.name;
  dlg.returnValue = '';
  dlg.onclose = () => {
    if (dlg.returnValue === '' || dlg.returnValue === 'cancel') return;
    act(() => api('POST', '/api/override', { itemId: item.id, minutes: Number(dlg.returnValue) }));
  };
  dlg.showModal();
}

$('#override-stop').addEventListener('click', () => act(() => api('DELETE', '/api/override')));

// ---------- Screen hours ----------
function renderSchedule(s) {
  const days = $('#sched-days');
  days.innerHTML = '';
  DAY_ORDER.forEach(d => {
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = d;
    cb.checked = s.days.includes(d);
    label.append(cb, DAY_NAMES[d]);
    days.append(label);
  });
  $('#sched-on').checked = s.enabled;
  $('#sched-start').value = s.start;
  $('#sched-end').value = s.end;
  $('#sched-fields').classList.toggle('disabled', !s.enabled);
}

$('#sched-on').addEventListener('change', e => $('#sched-fields').classList.toggle('disabled', !e.target.checked));

$('#sched-save').addEventListener('click', async () => {
  const msg = $('#sched-msg');
  const body = {
    enabled: $('#sched-on').checked,
    days: [...document.querySelectorAll('#sched-days input:checked')].map(cb => Number(cb.value)),
    start: $('#sched-start').value,
    end: $('#sched-end').value,
  };
  if (body.enabled && !body.days.length) { msg.textContent = 'Pick at least one day.'; return; }
  try {
    const { schedule } = await api('PUT', '/api/schedule', body);
    renderSchedule(schedule);
    msg.textContent = 'Saved.';
    setTimeout(() => { msg.textContent = ''; }, 3000);
    refresh();
  } catch (e) {
    msg.textContent = e.message;
  }
});

// ---------- Upload (XHR so we can show progress on slow WiFi) ----------
function onFilesChosen(e) {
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
}
// Two pickers: the media one (photo gallery on phones) and a plain one that
// opens the full file browser (Android's photo picker hides Files/Drive).
$('#files').addEventListener('change', onFilesChosen);
$('#files-any').addEventListener('change', onFilesChosen);

$('#logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  location.href = '/login';
});

refresh({ rebuild: true });
setInterval(refresh, 5000);
