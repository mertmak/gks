const test=require('node:test');const assert=require('node:assert/strict');
const {absenceStreaks,missingExits,offShiftInside}=require('../utils/alerts');
const row=(User_ID,TarihStr,Durum,extra={})=>({User_ID,Ad_Soyad:'K'+User_ID,TarihStr,Tarih:TarihStr,Durum,Vardiya_Adi:'Gündüz',Mesai_Baslangic:'08:00',Mesai_Bitis:'17:00',...extra});
const now=new Date('2026-10-09T12:00:00Z');
test('ongoing absence streaks skip weekends and reset on attendance',()=>{
 const rows=[
  // 1: Thu–Fri absent, weekend, Mon–Wed absent → 5 days since 10-01
  ...['01','02'].map(d=>row(1,'2026-10-'+d,'Devamsız')),...['03','04'].map(d=>row(1,'2026-10-'+d,'Hafta Tatili')),...['05','06','07'].map(d=>row(1,'2026-10-'+d,'Devamsız')),
  // 2: absent twice, came, then absent twice → no alert
  row(2,'2026-10-02','Devamsız'),row(2,'2026-10-05','Devamsız'),row(2,'2026-10-06','Normal'),row(2,'2026-10-07','Devamsız'),row(2,'2026-10-08','Devamsız'),
  // 3: three absent days but today (still open) is not counted; leave breaks the streak
  row(3,'2026-10-05','Yıllık İzin'),row(3,'2026-10-07','Devamsız'),row(3,'2026-10-08','Devamsız'),row(3,'2026-10-09','Devamsız'),
 ];
 assert.deepEqual(absenceStreaks(rows,now).map(s=>[s.User_ID,s.Gun,s.Baslangic,s.Son]),[[1,5,'2026-10-01','2026-10-07']]);
 assert.deepEqual(absenceStreaks(rows,new Date('2026-10-10T12:00:00Z')).map(s=>[s.User_ID,s.Gun]),[[1,5],[3,3]]);
});
test('missing exits only for closed shifts',()=>{
 const rows=[row(1,'2026-10-08','Çıkış Yok',{Ilk_Giris:'x'}),row(2,'2026-10-07','Geç Kaldı / Çıkış Yok'),row(3,'2026-10-09','Çıkış Yok'),
  row(4,'2026-10-08','Çıkış Yok',{Mesai_Baslangic:'22:00',Mesai_Bitis:'06:00'})];
 // 4's night shift window (centered on 22:00–06:00) closes at 10-09 13:00, after `now`.
 assert.deepEqual(missingExits(rows,now).map(r=>[r.User_ID,r.Tarih]),[[1,'2026-10-08'],[2,'2026-10-07']]);
});
test('inside at night without a covering shift',()=>{
 const asOf=new Date('2026-10-09T03:00:00Z');
 const inside=new Map([[1,{}],[2,{}],[3,{}],[4,{}]]);
 const rows=[row(1,'2026-10-08','Normal'),row(2,'2026-10-08','Çıkış Yok',{Mesai_Baslangic:'22:00',Mesai_Bitis:'06:00'}),
  row(3,'2026-10-09','Normal',{Mesai_Baslangic:'00:00',Mesai_Bitis:'08:00'}),row(4,'2026-10-08','Yıllık İzin',{Izin_Durumu:'Yıllık İzin',Mesai_Baslangic:'22:00',Mesai_Bitis:'06:00'})];
 assert.deepEqual(offShiftInside(inside,rows,asOf),[1,4]);
});
