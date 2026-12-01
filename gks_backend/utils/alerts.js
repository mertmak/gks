// Dashboard alerts from calculateAttendance rows. A day counts only once its event window
// has closed (shiftWindow.to <= now), so a shift still in progress never raises an alert.
const { shiftWindow } = require('./attendance');

const ABSENCE_MIN_DAYS = 3;
const NIGHT_CHECK = '03:00';
// Days that neither break nor extend an absence streak.
const NEUTRAL = new Set(['Hafta Tatili', 'Resmi Tatil', 'Vardiya Yok']);
const person = r => ({ User_ID: r.User_ID, Ad_Soyad: r.Ad_Soyad, Sicil_No: r.Sicil_No, Departman: r.Departman });
const closed = (r, now) => r.Vardiya_Adi && +shiftWindow(r).to <= +now;

// Ongoing streaks of at least `min` consecutive absent work days.
function absenceStreaks(rows, now, min = ABSENCE_MIN_DAYS) {
    const streaks = new Map();
    for (const r of [...rows].sort((a, b) => a.TarihStr.localeCompare(b.TarihStr))) {
        if (NEUTRAL.has(r.Durum) || (r.Vardiya_Adi && !closed(r, now))) continue;
        if (r.Durum !== 'Devamsız') { streaks.delete(r.User_ID); continue; }
        const s = streaks.get(r.User_ID) ?? { ...person(r), Gun: 0, Baslangic: r.TarihStr };
        s.Gun++; s.Son = r.TarihStr;
        streaks.set(r.User_ID, s);
    }
    return [...streaks.values()].filter(s => s.Gun >= min).sort((a, b) => b.Gun - a.Gun || a.Ad_Soyad.localeCompare(b.Ad_Soyad, 'tr'));
}

// Closed shifts with an entry but no exit read, newest first.
const missingExits = (rows, now) => rows
    .filter(r => r.Durum.includes('Çıkış Yok') && closed(r, now))
    .map(r => ({ ...person(r), Tarih: r.TarihStr, Ilk_Giris: r.Ilk_Giris }))
    .sort((a, b) => b.Tarih.localeCompare(a.Tarih) || a.Ad_Soyad.localeCompare(b.Ad_Soyad, 'tr'));

// People inside at `asOf` whose shift (any of `rows`) does not cover that moment.
function offShiftInside(inside, rows, asOf) {
    const onDuty = new Set(rows.filter(r => r.Vardiya_Adi && !r.Izin_Durumu).filter(r => { const w = shiftWindow(r); return +w.start <= +asOf && +asOf <= +w.end; }).map(r => r.User_ID));
    return [...inside.keys()].filter(id => !onDuty.has(id));
}

module.exports = { absenceStreaks, missingExits, offShiftInside, ABSENCE_MIN_DAYS, NIGHT_CHECK };
