// Memuat prices/fundamentals.json sekali dan dipakai bersama oleh Screener dan Bandingkan.
import { fundamentalsUrl } from '../engine/screener.js';

let cache = null;
export function loadFundamentals(repo) {
  if (!cache) {
    cache = fetch(`${fundamentalsUrl(repo)}?t=${Math.floor(Date.now() / 3600000)}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch((e) => {
        cache = null; // coba lagi lain kali
        throw e;
      });
  }
  return cache;
}

export const NO_DATA_HINT = 'Data dibuat otomatis oleh workflow "harga-saham" setiap hari bursa pukul 17.30 WIB; setelah pembaruan situs, tunggu sampai workflow pertama selesai (±20 menit).';
