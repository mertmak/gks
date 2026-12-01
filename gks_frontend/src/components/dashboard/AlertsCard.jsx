import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { socket } from '../../api/socket';

const SHOWN = 5;
const day = value => new Date(`${value}T00:00:00Z`).toLocaleDateString('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const clock = value => value ? new Date(value).toLocaleTimeString('tr-TR', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) : '-';
// Attendance changes with leaves, shifts and personnel edits, not with every card read.
const EVENTS = ['system_updated', 'leaves_updated', 'shifts_updated', 'holidays_updated', 'connect'];

function Section({ title, hint, items, empty, render }) {
  return (
    <section className="min-w-0">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
        {title}
        <span className={`badge ${items.length ? 'bg-warning-soft text-warning border-warning-line' : 'bg-surface-2 text-muted border-line'}`}>{items.length}</span>
      </h3>
      <p className="text-xs text-muted mt-0.5">{hint}</p>
      {items.length ? (
        <ul className="mt-3 space-y-1.5 text-sm">
          {items.slice(0, SHOWN).map(render)}
          {items.length > SHOWN && <li className="text-xs text-muted">+{items.length - SHOWN} kişi daha</li>}
        </ul>
      ) : <p className="mt-3 text-sm text-muted">{empty}</p>}
    </section>
  );
}

const Person = ({ p, children }) => (
  <li className="flex flex-wrap items-baseline justify-between gap-x-3">
    <span className="text-ink">{p.Ad_Soyad} <span className="text-xs text-muted">{p.Departman}</span></span>
    <span className="shrink-0 text-xs text-muted tabular-nums">{children}</span>
  </li>
);

export default function AlertsCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let pending;
    const load = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const res = await api.get('/dashboard/alerts', { signal: controller.signal });
        if (!controller.signal.aborted) { setData(res.data); setError(''); }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.data?.message || 'Uyarılar yüklenemedi.');
      }
    };
    load();
    EVENTS.forEach(e => socket.on(e, load));
    return () => { pending?.abort(); EVENTS.forEach(e => socket.off(e, load)); };
  }, []);

  return (
    <div className="card">
      <h2 className="text-base font-bold text-ink">Uyarılar</h2>
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p>
        : !data ? <p className="mt-2 text-sm text-muted" aria-busy="true">Yükleniyor…</p>
        : (
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Section
              title="Art arda devamsızlık"
              hint={`Hâlâ süren, en az ${data.devamsizlik.enAz} iş günü (son 14 gün)`}
              items={data.devamsizlik.kisiler}
              empty="Süren devamsızlık yok."
              render={p => <Person key={p.User_ID} p={p}><Link className="underline hover:text-ink" to={`/puantaj?tarih=${p.Son}`}>{p.Gun} gün · {day(p.Baslangic)}’den beri</Link></Person>}
            />
            <Section
              title="Çıkış okutmayanlar"
              hint={`Girişi olup Ana Çıkış okutmayan vardiyalar (${day(data.cikisYok.baslangic)}’den beri)`}
              items={data.cikisYok.kayitlar}
              empty="Eksik çıkış yok."
              render={r => <Person key={`${r.User_ID}-${r.Tarih}`} p={r}><Link className="underline hover:text-ink" to={`/puantaj?tarih=${r.Tarih}`}>{day(r.Tarih)} · giriş {clock(r.Ilk_Giris)}</Link></Person>}
            />
            <Section
              title="Gece içeride kalanlar"
              hint={`${day(data.geceIceride.tarih)} ${data.geceIceride.saat}’te vardiyası dışında içeride`}
              items={data.geceIceride.kisiler}
              empty="Vardiya dışında içeride kalan yok."
              render={p => <Person key={p.User_ID} p={p}>giriş {day(p.Giris_Zamani.slice(0, 10))} {clock(p.Giris_Zamani)}</Person>}
            />
          </div>
        )}
    </div>
  );
}
