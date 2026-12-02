// "Yang baru" / "What's new": a small pop-up that lists the big changes, new features and improvements, once per device.
//
// HOW TO ADD ONE: put a new entry at the TOP of NEWS whenever something notable ships (a new feature, a big improvement, a change in how something works).
// Not for small fixes. The key is the date and a number (so keys sort in time order); the text is one or two plain sentences, in both languages.
// A device that has seen up to a key is not shown it again. A first visit sees the tour instead of this list.
import { esc } from './format.js';
import { closeModal, openModal } from './modal.js';
import { $, T } from './state.js';

export const NEWS = [
  {
    key: '2026-12-02-1',
    title: { id: 'Bisa dibuka tanpa sinyal', en: 'Opens without signal' },
    body: {
      id: 'Aplikasi di layar utama sekarang terbuka tanpa sinyal dan menampilkan data terakhir. Pesan gagal juga lebih jelas, dan tampilan lebih pas di layar kecil dan teks besar.',
      en: 'The app on your Home Screen now opens without signal and shows the last data. Failure messages are clearer, and small screens and large text fit better.',
    },
  },
  {
    key: '2026-12-01-3',
    title: { id: 'Pilih sendiri: langganan atau bukan', en: 'You choose: subscription or not' },
    body: {
      id: 'Buka satu transaksi lalu pilih "Ya, langganan" atau "Bukan langganan". Pilihan ini berlaku untuk semua pembayaran dengan nama yang sama, di daftar langganan dan di kalender.',
      en: 'Open a transaction and choose "Yes, a subscription" or "Not a subscription". It applies to every payment with the same name, in the subscriptions list and in the calendar.',
    },
  },
  {
    key: '2026-12-01-2',
    title: { id: 'Langganan lebih tepat', en: 'More accurate subscriptions' },
    body: {
      id: 'Pembayaran kecil dan transfer ke orang tidak lagi dianggap langganan hanya karena berulang tiap bulan. Tagihan, pulsa dan internet, langganan, dan iuran tetap terdeteksi.',
      en: 'Small payments and transfers to people are no longer taken for subscriptions just because they repeat each month. Bills, phone and internet, subscriptions and dues are still found.',
    },
  },
  {
    key: '2026-12-01-1',
    title: { id: 'Rekening dolar', en: 'Dollar accounts' },
    body: {
      id: 'Rekening bisa disimpan dalam dolar AS (Pengaturan → Rekening → Mata uang). Nilainya mengikuti kurs setiap hari, tanpa perlu menyesuaikan sendiri.',
      en: 'An account can now be held in US dollars (Settings → Accounts → Currency). Its value follows the exchange rate every day, with nothing to adjust by hand.',
    },
  },
  {
    key: '2026-11-30-1',
    title: { id: 'Transfer dihapus dua sisi', en: 'Transfers change on both sides' },
    body: {
      id: 'Menghapus atau mengabaikan satu sisi transfer sekarang berlaku juga untuk sisi lainnya, jadi saldo tidak lagi tersisa sepihak.',
      en: 'Deleting or ignoring one side of a transfer now does the same to the other side, so a balance is never left with one side only.',
    },
  },
  {
    key: '2026-11-16-1',
    title: { id: 'Notifikasi di iPhone', en: 'Notifications on iPhone' },
    body: {
      id: 'Pasang aplikasi di layar utama dari Safari, buka dari ikonnya, lalu hidupkan notifikasi di Pengaturan → Otomatis → Notifikasi di HP.',
      en: 'Add the app to the Home Screen from Safari, open it from the icon, then turn notifications on in Settings → Automatic → Phone notifications.',
    },
  },
];

const KEY = 'cashflow.news.v1';
const read = () => { try { const j = JSON.parse(window.localStorage.getItem(KEY) || 'null'); return j && typeof j.seen === 'string' ? j.seen : null; } catch (e) { return null; } };
const write = (key) => { try { window.localStorage.setItem(KEY, JSON.stringify({ seen: key })); } catch (e) { /* shown again next time */ } };
const newest = () => NEWS.reduce((m, n) => (n.key > m ? n.key : m), '');
const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'id');

/** The entries this device has not seen yet, newest first. */
export const unseenNews = () => { const seen = read(); return NEWS.filter((n) => seen === null || n.key > seen).sort((a, b) => b.key.localeCompare(a.key)); };

/** Shows the pop-up with these entries (the unseen ones by default). */
export function showNews(items = unseenNews()) {
  const l = lang();
  $('#modal').innerHTML = `<div class="sheet news"><p class="eyebrow">${esc(T.newsTitle)}</p>
    ${items.map((n) => `<div class="news-item"><h3>${esc(n.title[l])}</h3><p class="lead">${esc(n.body[l])}</p></div>`).join('')}
    <div class="actions"><button class="btn primary" type="button" data-action="newsok">${esc(T.newsOk)}</button></div></div>`;
  openModal();
}

/** Once the first screen is up: a person who already uses the app sees what is new (at most 3 entries); on a first visit the tour comes instead. */
export function maybeNews(firstVisit) {
  const items = unseenNews();
  if (!items.length) return;
  if (firstVisit) { write(newest()); return; }
  if ($('#modal').classList.contains('open')) return;
  showNews(items.slice(0, 3));
}

/** "Mengerti": everything up to the newest entry counts as seen. */
export function dismissNews() { write(newest()); closeModal(); }
