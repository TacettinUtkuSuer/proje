# Değişiklik Geçmişi

Biçim: her sürümde **Kurulum gerekiyor mu?** satırı kullanıcının ne yapması gerektiğini söyler
(bkz. docs/KURULUM.md → "Güncelleme Nasıl Yapılır?").

## v0.1.0 — 2026-12-04 — Faz 1: Altyapı

**Kurulum gerekiyor mu?** Evet — ilk kurulum (docs/KURULUM.md baştan sona).

### Eklenenler
- **Apps Script API** (`apps-script/Code.gs`)
  - İşlemler: `surum, giris, cikis, ben, veriSurumu, hepsiniGetir, isKaydet, durumDegistir, notEkle, tanimKaydet, kullaniciKaydet, sifreDegistir`
  - Tüm POST istekleri `text/plain` JSON (CORS ön kontrolü yok).
  - `LockService` ile yazma kilidi, sadece değişen satırın yazılması.
  - Satır sürümü (`rev`) ile çakışma kontrolü; `zorla: true` ile bilerek üzerine yazma.
  - Şifreler: kullanıcıya özel salt + SHA-256 (300 tur). Oturum anahtarı 30 gün geçerli.
  - İş ID: 6 haneli, sıralı, 0 ile başlamaz (100001'den başlar).
  - Tarih motoru: İş günü / Takvim günü, Türkiye resmi tatilleri (arife dahil, "çalışılacak" ile istisna),
    öncül iş + bekleme, döngü engeli, 3 seviye hiyerarşi kontrolü, zincirleme kayma.
  - İlk plan (baseline) oluşturmadan 8 saat sonra kilitlenir; gerçek bitiş "Bitti"den 8 saat sonra kilitlenir.
  - Değişiklik logu: alan bazlı (eski → yeni), her yıl ayrı Google Tablo dosyası, 50.000 satırda yeni sekme.
  - Google Tablo menüsü: Kurulumu Çalıştır, Yönetici Ekle/Şifre Sıfırla, Resmi Tatilleri Yükle, Sürüm Bilgisi.
  - 2026-2030 resmi tatilleri otomatik yüklenir (dini bayramlar Diyanet'e göre kontrol edilmeli).
- **Web arayüzü (asgari):** giriş, bağlantı özeti, koyu/açık tema, çıkış, toast bildirimleri, sürüm gösterimi.
- **Dokümanlar:** README, ARCHITECTURE, DATA_SCHEMA, CHANGELOG, docs/KURULUM.
