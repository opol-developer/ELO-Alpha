import { chacha20poly1305 } from '@noble/ciphers/chacha';
declare const ELO_KEY: string;
const input = document.querySelector('input')!, out = document.querySelector('ul')!;
input.onchange = async () => {
  out.textContent = '';
  try {
    const f = new Uint8Array(await input.files![0].arrayBuffer());
    const key = Uint8Array.from(atob(ELO_KEY), c => c.charCodeAt(0));
    const plain = chacha20poly1305(key, f.slice(41, 53), f.slice(0, 53)).decrypt(f.slice(53));
    for (const d of JSON.parse(new TextDecoder().decode(plain)).docs) {
      const li = document.createElement('li'), a = document.createElement('a');
      a.textContent = a.download = d.name;
      a.href = 'data:application/octet-stream;base64,' + d.data;
      li.append(a); out.append(li);
    }
  } catch { out.textContent = 'Backup không khớp (có thể đã đổi Master Key) hoặc file hỏng.'; }
};
