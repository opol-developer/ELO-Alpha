import { createSession, open, seal, type Doc, type Session, type Vault } from './elo';
import QRCode from 'qrcode';
import { all, put, del, type Rec } from './db';
import { connect, disconnect, upload, download as pull, type Provider } from './cloud';

const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
const MIME: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const TEXT = ['html', 'htm', 'txt', 'md'];
let vault: Vault, session: Session | null = null, dirty = false, url = '';
let rec: Rec, timer = 0, copied: string[] = [];
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
const btn = (t: string, f: () => unknown) => { const b = document.createElement('button'); b.textContent = t; b.onclick = run(async () => { await f(); }); return b; };
const download = (data: BlobPart, name: string) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data])); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
async function flush() { clearTimeout(timer); if (!dirty || !session) return; rec.bytes = seal(vault, session); await put(rec); dirty = false; }
function changed() { dirty = true; clearTimeout(timer); timer = window.setTimeout(flush, 600); }

const ext = (n: string) => n.split('.').pop()!.toLowerCase();
const bytes = (b: string) => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const run = (f: () => Promise<void> | void) => async () => {
  $('msg').textContent = 'Đang xử lý…';
  try { await f(); $('msg').textContent = ''; } catch (e) { $('msg').textContent = (e as Error).message; }
};

function show() {
  $('gate').hidden = true; $('app').hidden = false; $<HTMLInputElement>('pw').value = '';
  $('list').replaceChildren(...vault.docs.map((d, i) => {
    const li = document.createElement('li'), a = document.createElement('button'), x = document.createElement('button');
    a.textContent = d.name; a.onclick = () => view(d);
    x.textContent = 'Xóa'; x.onclick = () => { if (confirm(`Xóa ${d.name}?`)) { vault.docs.splice(i, 1); changed(); clear(); show(); } };
    li.append(a, x); return li;
  }));
}
function clear() { URL.revokeObjectURL(url); $('view').replaceChildren(); }
function view(d: Doc) {
  clear();
  const e = ext(d.name), box = $('view');
  for (const f of vault.settings?.fields ?? []) {
    const i = document.createElement('input');
    i.placeholder = f; i.value = d.meta?.[f] ?? '';
    i.oninput = () => { (d.meta ??= {})[f] = i.value; changed(); };
    box.append(i);
  }
  if (TEXT.includes(e)) {
    const t = document.createElement('textarea');
    t.value = new TextDecoder().decode(bytes(d.data));
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', '');
    const render = () => { frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">` + t.value; };
    t.oninput = () => { d.data = b64(new TextEncoder().encode(t.value)); changed(); if (e.startsWith('htm')) render(); };
    const canvas = document.createElement('canvas');
    box.append(t, btn('QR đoạn đã chọn', async () => {
      const text = t.value.slice(t.selectionStart, t.selectionEnd);
      if (!text || new TextEncoder().encode(text).length > 1000) throw new Error('Hãy bôi chọn tối đa 1000 byte');
      if (confirm('Ai nhìn thấy QR đều đọc được. Tạo?')) await QRCode.toCanvas(canvas, text);
    }), canvas);
    if (e.startsWith('htm')) { render(); box.append(frame); }
    return;
  }
  url = URL.createObjectURL(new Blob([bytes(d.data)], { type: MIME[e] }));
  const el = document.createElement(e === 'pdf' ? 'iframe' : 'img');
  el.src = url; box.append(el);
}

async function home() {
  $('list').replaceChildren(); clear(); $('app').hidden = true; $('gate').hidden = false;
  $('vaults').replaceChildren(...(await all()).map(r => {
    const li = document.createElement('li');
    li.append(btn('Mở ' + r.name, async () => {
      ({ vault, session } = await open(r.bytes, $('pw').value)); rec = r; show();
    }), btn('Xóa', async () => { if (confirm(`Xóa vault ${r.name} trên máy này?`)) { await del(r.id); await home(); } }));
    return li;
  }));
}
async function add(name: string, bytes: Uint8Array, etag?: string) { await put({ id: newId(), name, bytes, etag }); await home(); }

$('create').onclick = run(async () => {
  const s = await createSession($('pw').value);
  await add($('vname').value.trim() || 'Personal', seal({ docs: [] }, s)); $('pw').value = '';
});
$('file').onchange = run(async () => {
  const f = $('file').files?.[0]; $('file').value = '';
  if (f) await add(f.name.replace(/\.elo$/, ''), new Uint8Array(await f.arrayBuffer()));
});
$('add').onchange = run(async () => {
  for (const f of $('add').files ?? []) {
    if (!TEXT.includes(ext(f.name)) && !MIME[ext(f.name)]) throw new Error(`Không hỗ trợ: ${f.name}`);
    vault.docs.push({ name: f.name, data: b64(new Uint8Array(await f.arrayBuffer())) }); changed();
  }
  $('add').value = ''; show();
});

const provider = () => $('provider').value as Provider;
const cloudName = () => Array.from(session!.id, b => b.toString(16).padStart(2, '0')).join('') + '.elo';
$('tools').append(
  btn('Xuất .elo', async () => { await flush(); download(seal(vault, session!), rec.name + '.elo'); }),
  btn('Tạo backup', async () => {
    if (!confirm('File backup mở được vault mà không cần Master Key. Cất thật kỹ.')) return;
    const res = await fetch('recovery.js'); if (!res.ok) throw new Error('Thiếu recovery.js');
    const js = (await res.text()).replace(/<\/script/gi, '<\\/script');
    download(`<!doctype html><meta charset="utf-8"><title>ELO backup</title><p>Chọn file .elo</p><input type="file"><ul></ul><script>const ELO_KEY="${b64(session!.key)}";${js}</script>`, 'elo-backup.html');
  }),
  btn('Đổi Master Key', async () => {
    const pw = $('newpw').value, next = await createSession(pw);
    session = { ...next, id: session!.id, keyVersion: session!.keyVersion + 1 };
    $('newpw').value = ''; dirty = true; await flush(); alert('Đã đổi. Hãy tạo backup mới.');
  }),
  btn('Thêm trường', () => {
    const n = prompt('Tên trường')?.trim(); if (!n) return;
    const set = (vault.settings ??= { version: 1, fields: [] });
    if (!set.fields.includes(n)) { set.fields.push(n); changed(); }
  }),
  btn('Copy trường', () => { copied = [...(vault.settings?.fields ?? [])]; }),
  btn('Dán trường', () => { vault.settings = { version: 1, fields: [...new Set([...(vault.settings?.fields ?? []), ...copied])] }; changed(); }),
  btn('Kết nối cloud', async () => { await connect(provider(), $('server').value); alert('Đã kết nối'); }),
  btn('Upload', async () => {
    await flush();
    rec.etag = await upload(provider(), cloudName(), rec.bytes, rec.etag);
    await put(rec); alert('✓ Synced');
  }),
  btn('Tải bản cloud', async () => {
    await flush();
    const got = await pull(provider(), cloudName());
    await put({ id: newId(), name: rec.name + ' (cloud)', ...got });
    alert('Đã lưu thành vault riêng, bản local giữ nguyên.');
  }),
  btn('Lock', async () => { await flush(); session?.key.fill(0); session = null; disconnect(); vault = { docs: [] }; await home(); }),
);
onbeforeunload = e => { if (dirty) e.preventDefault(); };
run(home)();
// URL Worker không phải bí mật
$('server').value = localStorage.getItem('elo-worker') ?? import.meta.env.VITE_WORKER_URL ?? '';
$('server').onchange = () => localStorage.setItem('elo-worker', $('server').value);
