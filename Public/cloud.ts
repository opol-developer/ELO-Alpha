export type Provider = 'google' | 'dropbox';
const tokens: Partial<Record<Provider, string>> = {};
export const disconnect = () => { delete tokens.google; delete tokens.dropbox; };

export function connect(p: Provider, worker: string): Promise<void> {
  const origin = new URL(worker).origin, state = crypto.randomUUID();
  if (!window.open(`${origin}/${p}/start?state=${state}`, 'elo-auth', 'width=500,height=650'))
    return Promise.reject(new Error('Trình duyệt chặn popup'));
  return new Promise((ok, no) => {
    const done = () => { removeEventListener('message', on); clearTimeout(timer); };
    const on = (e: MessageEvent) => {
      if (e.origin !== origin || e.data?.state !== state) return;
      tokens[p] = e.data.token; done(); ok();
    };
    const timer = setTimeout(() => { done(); no(new Error('Hết thời gian đăng nhập')); }, 120000);
    addEventListener('message', on);
  });
}

async function call(p: Provider, url: string, init: RequestInit = {}, headers: Record<string, string> = {}) {
  if (!tokens[p]) throw new Error('Chưa kết nối ' + p);
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${tokens[p]}`, ...headers } });
  if (res.status === 401) { delete tokens[p]; throw new Error('Phiên hết hạn, hãy kết nối lại'); }
  return res;
}
const json = { 'Content-Type': 'application/json' };
const check = (r: Response) => { if (!r.ok) throw new Error('Cloud lỗi ' + r.status); return r; };

async function find(p: Provider, name: string): Promise<{ id: string; rev: string } | null> {
  if (p === 'google') {
    const q = encodeURIComponent(`name='${name}' and trashed=false`);
    const { files } = await check(await call(p, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,headRevisionId)`)).json();
    return files[0] ? { id: files[0].id, rev: files[0].headRevisionId } : null;
  }
  const res = await call(p, 'https://api.dropboxapi.com/2/files/get_metadata', { method: 'POST', body: JSON.stringify({ path: '/' + name }) }, json);
  if (res.status === 409) return null;
  const m = await check(res).json();
  return { id: m.id, rev: m.rev };
}

const conflict = () => new Error('Cloud có bản khác. Bấm "Tải bản cloud" để so sánh.');

export async function upload(p: Provider, name: string, bytes: Uint8Array, known?: string): Promise<string> {
  const cur = await find(p, name);
  if (cur && `${p}:${cur.rev}` !== known) throw conflict();
  if (p === 'dropbox') {
    const arg = { path: '/' + name, mode: cur ? { '.tag': 'update', update: cur.rev } : 'add', strict_conflict: true };
    const res = await call(p, 'https://content.dropboxapi.com/2/files/upload', { method: 'POST', body: bytes }, { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify(arg) });
    if (res.status === 409) throw conflict();
    return `${p}:${(await check(res).json()).rev}`;
  }
  let id = cur?.id;
  if (!id) id = (await check(await call(p, 'https://www.googleapis.com/drive/v3/files', { method: 'POST', body: JSON.stringify({ name }) }, json)).json()).id;
  const res = await call(p, `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&fields=headRevisionId`, { method: 'PATCH', body: bytes }, { 'Content-Type': 'application/octet-stream' });
  return `${p}:${(await check(res).json()).headRevisionId}`;
}

export async function download(p: Provider, name: string) {
  const cur = await find(p, name);
  if (!cur) throw new Error('Cloud chưa có vault này');
  const res = p === 'google'
    ? await call(p, `https://www.googleapis.com/drive/v3/files/${cur.id}?alt=media`)
    : await call(p, 'https://content.dropboxapi.com/2/files/download', { method: 'POST' }, { 'Dropbox-API-Arg': JSON.stringify({ path: '/' + name }) });
  return { bytes: new Uint8Array(await check(res).arrayBuffer()), etag: `${p}:${cur.rev}` };
}
