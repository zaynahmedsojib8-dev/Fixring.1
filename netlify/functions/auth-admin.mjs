// Admin / support dashboard for the Zynx account database.
//
//   GET    /api/admin/users            -> HTML dashboard page (browser)
//   GET    /api/admin/users  (header)  -> JSON user list (X-Admin-Key: <ADMIN_KEY>)
//   GET    /api/admin/users?email=x    -> one user record (helps support)
//   DELETE /api/admin/users?email=x    -> delete a user record
//
// Set ADMIN_KEY in the Netlify environment. Never expose it in the app.
import {
  adminConfigured, isAdmin, json, kvDelete, kvGet, kvListKeys, normalizeEmail, preflight,
} from '../lib/authLib.mjs';

const DASHBOARD_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Zynx Player — User Database (Admin)</title>
<style>
body{font-family:system-ui,Arial,sans-serif;background:#16070e;color:#fff;margin:0;padding:20px}
.wrap{max-width:980px;margin:auto}
h1{font-size:22px;margin:0 0 4px}.sub{color:#c9a7b4;font-size:13px;margin:0 0 18px}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
input{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);border-radius:10px;color:#fff;padding:10px 12px;font-size:14px}
input#q{flex:1;min-width:180px}
button{background:linear-gradient(135deg,#e11d48,#c52b45);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-weight:800;cursor:pointer}
button.ghost{background:rgba(255,255,255,.1)}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:10px;border-bottom:1px solid rgba(255,255,255,.12);vertical-align:top}
th{color:#e8a7b8;font-size:11px;text-transform:uppercase;letter-spacing:.06em}
td small{color:#c9a7b4;display:block;max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.del{background:rgba(244,63,94,.18);border:1px solid rgba(244,63,94,.5);color:#fda4af;padding:6px 10px}
pre{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:12px;padding:14px;overflow:auto;font-size:12px}
.msg{color:#fda4af;font-size:13px;min-height:18px}
</style></head><body><div class="wrap">
<h1>Zynx Player — User Database</h1>
<p class="sub">Separate account base (Netlify Blobs). Enter your ADMIN_KEY to view everyone who logged in with Gmail. Use it to help a user: find their email, last login, device, then delete/reset the record if needed.</p>
<div class="bar">
<input id="key" type="password" placeholder="ADMIN_KEY" autocomplete="current-password">
<input id="q" type="search" placeholder="Search name or email…">
<button id="load">Load users</button>
</div>
<p class="msg" id="msg"></p>
<div id="out"></div>
<script>
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>t?new Date(t).toLocaleString():'—';
let KEY=sessionStorage.getItem('zynx-admin-key')||''; if(KEY)$('key').value=KEY;
async function load(){
  KEY=$('key').value.trim(); sessionStorage.setItem('zynx-admin-key',KEY);
  $('msg').textContent='Loading…';
  try{
    const q=$('q').value.trim();
    const res=await fetch('/.netlify/functions/auth-admin'+(q?'?q='+encodeURIComponent(q):''),{headers:{'X-Admin-Key':KEY}});
    const data=await res.json().catch(()=>({}));
    if(!res.ok){$('msg').textContent=data.message||data.error||('Error '+res.status);$('out').innerHTML='';return;}
    $('msg').textContent=data.count+' user(s) in the database';
    if(!data.users.length){$('out').innerHTML='<p>No users yet.</p>';return;}
    let h='<table><tr><th>User</th><th>Joined</th><th>Last login</th><th>Logins</th><th>Device / IP</th><th></th></tr>';
    for(const u of data.users){
      h+='<tr><td><strong>'+esc(u.name)+'</strong><small>'+esc(u.email)+'</small><small>ID '+esc(u.id)+'</small></td>'
        +'<td>'+esc(fmt(u.createdAt))+'</td><td>'+esc(fmt(u.lastLoginAt))+'</td><td>'+esc(u.loginCount||0)+'</td>'
        +'<td><small>'+esc(u.lastUserAgent||'')+'</small><small>'+esc(u.lastIp||'')+'</small></td>'
        +'<td><button class="del" data-del="'+esc(u.email)+'">Delete</button></td></tr>';
    }
    $('out').innerHTML=h+'</table><pre id="detail" hidden></pre>';
    document.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',async()=>{
      if(!confirm('Delete this user record? '+b.dataset.del))return;
      const r=await fetch('/.netlify/functions/auth-admin?email='+encodeURIComponent(b.dataset.del),{method:'DELETE',headers:{'X-Admin-Key':KEY}});
      const d=await r.json().catch(()=>({})); $('msg').textContent=r.ok?'Deleted.':(d.message||d.error||r.status); if(r.ok)load();
    }));
  }catch(e){$('msg').textContent=String(e);}
}
$('load').addEventListener('click',load);
$('q').addEventListener('keydown',e=>{if(e.key==='Enter')load();});
if(KEY)load();
<\/script></div></body></html>`;

export const handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  const method = (event.httpMethod || '').toUpperCase();
  const accept = String(event.headers?.accept || event.headers?.Accept || '');

  if (method === 'GET' && !isAdmin(event) && accept.includes('text/html')) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: DASHBOARD_HTML,
    };
  }

  if (!adminConfigured()) {
    return json(503, { error: 'admin_not_configured', message: 'ADMIN_KEY is not set on the server (Netlify env).' });
  }
  if (!isAdmin(event)) {
    return json(401, { error: 'unauthorized', message: 'Valid X-Admin-Key header required.' });
  }

  const q = event.queryStringParameters || {};
  const email = (q.email || '').trim().toLowerCase();

  if (method === 'GET') {
    if (email) {
      const user = await kvGet(`user:${email}`);
      if (!user) return json(404, { error: 'user_not_found', message: `No record for ${email}` });
      return json(200, { ok: true, user });
    }
    const keys = await kvListKeys('user:');
    const users = (await Promise.all(keys.map((k) => kvGet(k)))).filter(Boolean);
    const needle = String(q.q || '').trim().toLowerCase();
    const filtered = needle
      ? users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(needle))
      : users;
    filtered.sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0));
    return json(200, { ok: true, count: filtered.length, total: users.length, users: filtered });
  }

  if (method === 'DELETE') {
    if (!normalizeEmail(email)) return json(400, { error: 'invalid_email', message: 'Pass ?email=<user email> to delete.' });
    await kvDelete(`user:${email}`);
    return json(200, { ok: true, deleted: email });
  }

  return json(405, { error: 'method_not_allowed' });
};
