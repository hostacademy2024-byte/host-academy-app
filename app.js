// Minimal HOST PWA front-end
const API_BASE = "https://script.google.com/macros/s/AKfycbw2lzG7ow8sL-JA3Ew_CXmCkM8CIedvt7KgfV1PeRR3JCHxwIij8sE5R2q6fsLFeW-U/exec"; // <- change after deploy
const CACHE_KEY = "HOST_CACHE_v1";

const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);

const state = {
  roster: [],
  sessions: [],
  messages: [],
  attendance: {}, // key: child_id -> 'P'/'A'
};

function switchTab(to){
  $$('#tabs button').forEach(b=>b.classList.toggle('active', b.dataset.tab===to));
  $$('main .tab').forEach(s=>s.classList.toggle('active', s.id===to));
}

$('#tabs').addEventListener('click', e=>{
  if(e.target.tagName==='BUTTON'){ switchTab(e.target.dataset.tab); }
});

// Load cached
(async function(){
  const cached = localStorage.getItem(CACHE_KEY);
  if(cached){
    try{ hydrate(JSON.parse(cached)); }catch(e){}
  }
  await syncAll();
})();

$('#syncBtn').addEventListener('click', syncAll);

async function syncAll(){
  try{
    const [roster,sessions,msgs] = await Promise.all([
      apiGet('roster'), apiGet('sessions'), apiGet('messages')
    ]);
    hydrate({roster,sessions,msgs});
    localStorage.setItem(CACHE_KEY, JSON.stringify({roster,sessions: sessions, msgs}));
    $('#lastSync').textContent = 'Synced: ' + new Date().toLocaleString();
  }catch(err){
    alert('Sync failed (offline or API error). Cached data shown.');
  }
}

function hydrate({roster,sessions,msgs}){
  if(roster){ state.roster = roster; renderRoster(); renderAttendanceList(); }
  if(sessions){ state.sessions = sessions; renderSessions(); renderNextSession(); }
  if(msgs){ state.messages = msgs; renderMessages(); }
  renderStats();
}

function renderRoster(){
  const q = $('#rosterSearch').value?.toLowerCase()||'';
  $('#rosterList').innerHTML = state.roster
    .filter(r=> (r.child_name||'').toLowerCase().includes(q))
    .map(r=> `<li>
      <div><strong>${escapeHtml(r.child_name||'')}</strong><br><small>${escapeHtml(r.team||'')}</small></div>
      <small>${escapeHtml(r.status||'')}</small>
    </li>`).join('');
}
$('#rosterSearch').addEventListener('input', renderRoster);

function renderSessions(){
  $('#sessionList').innerHTML = state.sessions
    .sort((a,b)=> (a.start||'').localeCompare(b.start||''))
    .map(s=> `<li><div><strong>${new Date(s.start).toLocaleString()}</strong><br><small>${escapeHtml(s.location||'Court A')}</small></div><small>${escapeHtml(s.group||'All')}</small></li>`).join('');
  // attendance session dropdown
  $('#attSession').innerHTML = state.sessions.map(s=> `<option value="${s.id}">${new Date(s.start).toLocaleString()} — ${escapeHtml(s.group||'All')}</option>`).join('');
  if(!$('#attDate').value){ $('#attDate').valueAsDate = new Date(); }
}

function renderNextSession(){
  const now = new Date();
  const s = state.sessions.filter(x=> new Date(x.start) > now).sort((a,b)=> new Date(a.start)-new Date(b.start))[0];
  $('#nextSession').innerHTML = s ? `<strong>${new Date(s.start).toLocaleString()}</strong><br><small>${escapeHtml(s.location||'Court')}</small>` : 'No upcoming sessions';
}

function renderAttendanceList(){
  $('#attList').innerHTML = state.roster.map(r=>{
    const id = r.child_id;
    const val = state.attendance[id] || 'P';
    return `<li>
      <div><strong>${escapeHtml(r.child_name)}</strong><br><small>${escapeHtml(r.team||'')}</small></div>
      <div>
        <label><input type="radio" name="att_${id}" value="P" ${val==='P'?'checked':''}> P</label>
        <label style="margin-left:8px"><input type="radio" name="att_${id}" value="A" ${val==='A'?'checked':''}> A</label>
      </div>
    </li>`;
  }).join('');
  // wire radios
  $$('#attList input[type=radio]').forEach(inp=>{
    inp.addEventListener('change', e=>{
      const [_, id] = e.target.name.split('_');
      state.attendance[id] = e.target.value;
    });
  });
}

$('#submitAttendance').addEventListener('click', async ()=>{
  const payload = {
    date: $('#attDate').value,
    session_id: $('#attSession').value,
    records: Object.entries(state.attendance).map(([child_id, status])=> ({child_id, status}))
  };
  try{
    await apiPost('attendance', payload);
    $('#attResult').textContent = 'Saved ✅';
    state.attendance = {};
  }catch(e){
    $('#attResult').textContent = 'Save failed (offline or API error).';
  }
});

$('#postMsg').addEventListener('click', async ()=>{
  const text = $('#msg').value.trim();
  if(!text) return;
  try{
    await apiPost('message', {text});
    $('#msg').value = '';
    await syncAll();
  }catch(e){ alert('Post failed'); }
});

function renderMessages(){
  $('#msgList').innerHTML = (state.messages||[]).slice().reverse().map(m=> 
    `<li><div>${escapeHtml(m.text||'')}</div><small>${new Date(m.ts||Date.now()).toLocaleString()}</small></li>`
  ).join('');
}

function renderStats(){
  // simple client-side insights
  const total = state.roster.length;
  $('#statList').innerHTML = `
    <li>Total kids: <strong>${total}</strong></li>
    <li>Upcoming sessions: <strong>${state.sessions.length}</strong></li>
  `;
}

async function apiGet(path){
  const url = API_BASE + "?path=" + encodeURIComponent(path);
  const r = await fetch(url, {method:'GET'});
  if(!r.ok) throw new Error('HTTP '+r.status);
  return r.json();
}

async function apiPost(path, body){
  const r = await fetch(API_BASE+"?path="+encodeURIComponent(path), {
    method:'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });
  if(!r.ok) throw new Error('HTTP '+r.status);
  return r.json();
}

function escapeHtml(s){ return (s||'').replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

// PWA
if('serviceWorker' in navigator){ navigator.serviceWorker.register('service-worker.js'); }
