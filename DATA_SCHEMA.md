# Veri Şeması (Google Sheets)

**Şema sürümü: 2** (uygulama v1.2.0 — `Kisiler` sekmesine `aciklama`, `takmaAdlar` eklendi; `baslangicTipi = YOK`)

## Genel kurallar (geriye dönük uyumluluk)

- Kod sütunları **başlık adına göre** okur; sütun sırası kodu etkilemez ama yine de **değiştirmeyin**.
- Sütun **silinmez, yeniden adlandırılmaz**. Yeni alan gerekiyorsa sadece **sona** eklenir
  (Kurulumu Çalıştır menüsü eksik sütunları otomatik ekler).
- Eski satırlarda yeni alan boşsa kod **varsayılan değeri** kullanır (aşağıdaki tablolarda "Varsayılan").
- Tüm hücreler **düz metin** (`@`) formatındadır. Tarih: `yyyy-aa-gg`, zaman: `yyyy-aa-gg SS:dd:ss` (İstanbul, UTC+3).
- `=`, `+`, `-`, `@` ile başlayan metinler formül olmasın diye başına `'` eklenerek yazılır (Sheets göstermez).
- Fiziksel silme yok: tanımlarda `aktif = HAYIR`, işlerde `durum` kullanılır.
- Liste alanları (`sorumlular`, `takipEdenler`) virgülle ayrılmış **Kişi ID**'leridir: `3,7`.

## Ana dosya sekmeleri

### `Isler`
| Sütun | Açıklama | Varsayılan |
|---|---|---|
| id | 6 haneli sayı, 0 ile başlamaz (100001…) | — |
| tanim | İş tanımı (Excel'e yazılan metin) | — |
| ekipmanId | `Ekipmanlar.id` | boş |
| kod | Kod/Faz metni (`P1`, `P1&P2`…) — `KodAnlamlari` ile eşleşir | boş |
| kapsamId | `Kapsamlar.id` | boş |
| ustIsId | Üst iş ID (hiyerarşi, en fazla 3 seviye) | boş |
| sorumlular | Kişi ID listesi | boş |
| takipEdenler | Kişi ID listesi | boş |
| sure | Gün sayısı (1–3650) | 1 |
| gunTipi | `IS` (hafta içi, tatil hariç) / `TAKVIM` (her gün) | IS |
| baslangicTipi | `TARIH` (elle) / `ONCUL` (öncül işin bitişine göre) / `YOK` (Planlanacak: tarih yok; `baslangic`, `bitis`, ilk plan boş) | TARIH |
| baslangic | Hesaplanmış/girilmiş başlangıç | — |
| onculId | Öncül iş ID (`baslangicTipi = ONCUL` ise) | boş |
| bekleme | Öncül bittikten sonra beklenecek gün (aynı gün tipinde) | 0 |
| bitis | Hesaplanmış bitiş | — |
| ilkBaslangic | İlk plan başlangıcı (baseline) — oluşturmadan 8 saat sonra kilitlenir | = baslangic |
| ilkBitis | İlk plan bitişi (baseline) | = bitis |
| durum | `BASLANMADI` / `DEVAM` / `BITTI` / `ASKIDA` / `IPTAL` | BASLANMADI |
| durumZamani | Son durum değişikliği zamanı (arşiv için) | — |
| gercekBitis | "Bitti" yapıldığı gün (8 saat içinde düzeltilebilir) | boş |
| gercekBitisZamani | Gerçek bitişin girildiği zaman | boş |
| olusturan, olusturmaZamani | Kim / ne zaman oluşturdu | — |
| guncelleyen, guncellemeZamani | Son değiştiren / zaman | — |
| rev | Satır sürümü (her kayıtta +1, çakışma kontrolü) | 0 |

> **"Süresi Geçti" saklanmaz**: `bitis < bugün` ve durum `BITTI/IPTAL/ASKIDA` değilse arayüz hesaplar.

### `Notlar` (sadece ekleme)
`id` (12 hane hex), `isId`, `zaman`, `kullanici` (kullanıcı adı), `metin`

### `Ekipmanlar`
`id` (1,2,3…), `ad`, `grup` (Excel'de çift çizgiyle ayrılan sistem grubu, ör. `ANA`, `ASD`, `WS`), `sira` (Excel sütun sırası), `aktif` (EVET/HAYIR)

### `KodAnlamlari`
`id`, `ekipmanId`, `kod` (`P1`…), `anlam` (Excel 3. satıra yazılır), `sira`, `aktif`.
Aynı ekipmanda aynı kod (büyük/küçük harf duyarsız) iki kez aktif olamaz.

### `Kapsamlar`
`id`, `ad`, `sira`, `aktif`

### `Kisiler` (sisteme giriş yapamaz; sorumlu/takip eden olarak atanır)
`id`, `ad`, `aktif`, `aciklama` (soyad/birim; aynı isimli kişileri ayırır), `takmaAdlar` (virgülle; Excel'deki yazılışlar, lakaplar)

Aynı `ad` birden çok aktif kişide olabilir; `ad` + `aciklama` birlikte benzersizdir. Raporda ve listede aynı adlı kişiler `Ad (Açıklama)` görünür.

### `Kullanicilar` (sistem yöneticileri)
`kullaniciAdi` (benzersiz, `A-Z a-z 0-9 . _ -`), `adSoyad`, `salt` (gizli sütun), `sifreHash` (gizli sütun), `aktif`, `olusturmaZamani`

### `Tatiller`
`tarih` (benzersiz), `ad`, `tip` (`RESMI` / `ARIFE`), `calisilacak` (`EVET` ise o gün iş günü sayılır), `aktif`

### `LogKuyruk` (geçici log kuyruğu — v1.3.0)
Sütunlar log dosyasıyla aynı (`zaman` … `yeniDeger`). Kayıt anında loglar buraya eklenir. 10 dakikada bir, gece arşivinde veya menüden "Logları Şimdi Aktar" ile yıllık LOG dosyasına taşınır ve **ancak yazıldıktan sonra** silinir.
Bu sekme `SEMA` dışındadır: JSON yedeğe ve geri yüklemeye girmez; elle düzenlenmemelidir. Normalde boş veya birkaç satırdır.

## Log dosyaları (ayrı Google Tablo, yıllık)

Dosya adı: `<ana dosya adı> - LOG <yıl>` (ana dosyayla aynı klasörde). Sekmeler `Log`, `Log_2`, … (50.000 satırda bir).

`zaman`, `kullanici`, `islem` (`EKLE`/`GUNCELLE`/`ZINCIR`/`NOT`/`SIFRE`/`ARSIV`/`GERI_YUKLEME`/`ICE_AKTAR`), `tablo`, `kayitId`, `alan`, `eskiDeger`, `yeniDeger`

Şifre/salt değerleri loga yazılmaz.

## Arşiv dosyaları (ayrı Google Tablo, yıllık)

Dosya adı: `<ana dosya adı> - ARSIV <yıl>` (arşivlendiği yıl; ana dosyayla aynı klasörde).
- `Isler` (`Isler_2`, … 50.000 satırda bir): ana `Isler` başlıklarının tamamı + **`arsivZamani`** (sona eklenir).
- `Notlar` (`Notlar_2`, …): ana `Notlar` başlıkları.
Arşive taşınan satırlar ana sekmeden silinir (tek fiziksel silme istisnası; veri arşivde korunur, log'a `ARSIV` yazılır).

## Yedekler

- Drive: ana dosyanın klasöründe `Yedekler/` → `<ana dosya adı> - YEDEK yyyy-aa-gg_SSdd <ETİKET>` (`HAFTALIK`, `ELLE`, `GERI_YUKLEME_ONCESI`, `ICE_AKTARMA_ONCESI`). En yeni 12 tutulur.
- JSON (bilgisayara): `{ meta: {uygulama:"Proje Takip", surum, semaSurumu, zaman, kullanici}, ozellikler: {IS_ID_SAYAC}, sekmeler: {Isler:[...], Notlar:[...], ...} }`

## Script Properties (Apps Script → Proje Ayarları → Komut dosyası özellikleri)

| Anahtar | Anlam |
|---|---|
| SS_ID | Ana Google Tablo ID |
| IS_ID_SAYAC | Son verilen iş ID |
| VERI_SURUMU | Her yazmada +1 (istemci önbelleği tazeliği) |
| TATIL_YUKLENDI | İlk tatil yüklemesi yapıldı mı |
| LOG_DOSYA_<yıl>, LOG_SEKME_<yıl> | Log dosyası ID ve aktif sekme |
| ARSIV_DOSYA_<yıl> | Arşiv dosyası ID |
| OTURUM_<token> | Oturum kaydı `{k: kullanıcı, b: bitiş ms}` |

## Şema geçmişi

| Şema | Uygulama | Değişiklik |
|---|---|---|
| 1 | v0.1.0 | İlk şema |
| 1 | v1.0.0 | Ana sekmeler aynı; arşiv dosyaları (`arsivZamani` sütunu) ve yedek biçimi eklendi |
| 1 | v1.1.0 | Değişiklik yok (içe aktarma mevcut sütunlara yazar) |
| 2 | v1.2.0 | `Kisiler`: `aciklama`, `takmaAdlar` (sona eklendi; eksikse sunucu ilk kullanımda kendisi ekler). `Isler.baslangicTipi` yeni değer `YOK` |
| 2 | v1.3.0 | Ana sekmeler aynı. Yeni yardımcı sekme `LogKuyruk` (şema dışı, geçici) |
