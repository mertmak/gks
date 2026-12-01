const test = require('node:test');
const assert = require('node:assert/strict');

test('dashboard alerts', { skip: process.env.RUN_DB_TESTS !== 'true' }, async t => {
    await require('../test-support/database').createTestDatabase(t);
    const { sql, connectDB } = require('../db');
    await connectDB();
    const business = require('../config/business');
    const day = n => new Date(+new Date(`${business.date()}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    // Same rule as the route: before 03:00 the night check is yesterday's.
    const nightDay = business.time() >= '03:00' ? day(0) : day(-1);
    const prev = new Date(+new Date(`${nightDay}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    await sql.query(`
      INSERT INTO Yoneticiler(Kullanici_Adi,Sifre_Hash,Rol) VALUES('alert-viewer','x','user');
      INSERT INTO Users(Ad_Soyad,RFID_Kart_No,Sicil_No,Departman,Durum) VALUES('Kayıp','al-1','al-1','Üretim',true),('Unutkan','al-2','al-2','Üretim',true),('Gececi','al-3','al-3','Üretim',true);
      INSERT INTO Vardiyalar(Vardiya_Adi,Mesai_Baslangic,Mesai_Bitis,Calisma_Gunleri) VALUES('Gündüz','08:00','17:00','0,1,2,3,4,5,6'),('Gece','22:00','06:00','0,1,2,3,4,5,6'),('Kısa','08:00','12:00','0,1,2,3,4,5,6');
      INSERT INTO Personel_Vardiya(User_ID,Vardiya_ID,Baslangic_Tarihi)
        SELECT U.ID,V.ID,'${day(-20)}' FROM Users U JOIN Vardiyalar V ON V.Vardiya_Adi=CASE U.Ad_Soyad WHEN 'Gececi' THEN 'Gece' WHEN 'Unutkan' THEN 'Kısa' ELSE 'Gündüz' END;
      INSERT INTO Doors(Kapi_Adi,Kapi_Turu) VALUES('Giriş','Ana Giriş');
      INSERT INTO Logs(RFID_Kart_No,Door_ID,Zaman,Basarili_Mi) VALUES
        ('al-2',(SELECT ID FROM Doors),'${prev} 08:00',true),('al-3',(SELECT ID FROM Doors),'${prev} 22:00',true);`);
    const account = (await sql.query('SELECT ID,Rol,Kullanici_Adi,Token_Version FROM Yoneticiler')).recordset[0];
    const token = require('jsonwebtoken').sign({ id: account.ID, role: account.Rol, kullanici_adi: account.Kullanici_Adi, version: account.Token_Version }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const { app } = require('../server');
    const server = require('http').createServer(app);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    t.after(() => new Promise(r => server.close(r)));
    // Kısa's event window closes at 22:00 the same day, so the forgotten exit is final before the night check.
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/alerts`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    const data = await res.json();
    const names = list => list.map(p => p.Ad_Soyad);
    const kayip = data.devamsizlik.kisiler.find(p => p.Ad_Soyad === 'Kayıp');
    assert.ok(kayip.Gun >= 13, `streak ${kayip.Gun}`);
    assert.equal(kayip.Baslangic, day(-14));
    assert.ok(!names(data.devamsizlik.kisiler).includes('Unutkan'));
    assert.deepEqual(data.cikisYok.kayitlar.filter(r => r.Ad_Soyad === 'Unutkan').map(r => r.Tarih), [prev]);
    assert.deepEqual([data.geceIceride.tarih, names(data.geceIceride.kisiler)], [nightDay, ['Unutkan']]);
});
