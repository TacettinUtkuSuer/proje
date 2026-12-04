# Proje Takip ve Planlama

Jira / MS Project gibi ağır araçlara gerek kalmadan, **yalnızca proje yöneticilerinin** kullandığı sade ve hızlı
iş takip ve planlama uygulaması. Üst yönetime giden **"MMU Günlük Takip Planı GG.AA.xlsx"** raporunu tek tıkla üretir.

- **Arayüz:** Statik HTML/CSS/JS — GitHub Pages (framework ve derleme adımı yok)
- **Veri:** Gizli Google Tablo
- **API:** Google Apps Script Web App (kimlik doğrulama, kilit, log)

Güncel sürüm: **v0.1.0** (bkz. [CHANGELOG.md](CHANGELOG.md))

## Kurulum

Adım adım rehber: **[docs/KURULUM.md](docs/KURULUM.md)**

Özet: Google Tablo aç → Apps Script'e `apps-script/Code.gs` yapıştır → Tablo menüsünden
*Proje Takip → Kurulumu Çalıştır* → *Yönetici Ekle* → Web Uygulaması olarak dağıt →
URL'yi `js/config.js`'e yaz → GitHub Pages'i aç.

## Kullanım (v0.1.0)

Şu an yalnızca **giriş, bağlantı testi, tema ve çıkış** vardır. Ekranlar fazlar halinde eklenir:

| Faz | Kapsam | Sürüm | Durum |
|---|---|---|---|
| 1 | Apps Script API, Google Tablo şeması, kurulum, dokümanlar | v0.1.0 | ✅ |
| 2 | Ana liste, filtreler, detay çekmecesi, notlar, tema, toast | v0.2.0 | ⏳ |
| 3 | Tarih motoru arayüzü: bağımlılık, zincirleme kayma işaretleri, ilk plan farkı | v0.3.0 | ⏳ |
| 4 | Tanımlar ekranı + Excel export (yönetici formatı) | v0.4.0 | ⏳ |
| 5 | Gantt, arşiv, otomatik Drive yedeği, lokal yedek/geri yükleme | v1.0.0 | ⏳ |

> Tarih hesaplama, bağımlılık, döngü kontrolü, zincirleme kayma ve ilk plan kilidi **v0.1.0'da API tarafında hazırdır**.

## Dosya Yapısı

```
index.html            Tek sayfa uygulama
assets/style.css      Tema (koyu varsayılan / açık)
js/config.js          API adresi ve sürüm
js/api.js             Apps Script ile iletişim (text/plain POST)
js/app.js             Arayüz mantığı
apps-script/Code.gs   Backend (Google Apps Script'e yapıştırılır)
docs/KURULUM.md       Kurulum rehberi
ARCHITECTURE.md       Mimari, güvenlik, akışlar, iş kuralları
DATA_SCHEMA.md        Sekme/sütun şemaları ve şema geçmişi
CHANGELOG.md          Sürüm geçmişi
```

## Geliştirici / AI için

Projeye devam etmeden önce sırasıyla oku: `ARCHITECTURE.md` → `DATA_SCHEMA.md` → `CHANGELOG.md`.
Kurallar: geriye dönük uyumluluk (sütun silme/yeniden adlandırma yok, sadece sona ekleme),
fiziksel silme yok, her sürümde `APP_VERSION` (Code.gs) + `VERSION` (config.js) + CHANGELOG güncellenir.
Kullanıcı mesajının başında `CODE` yoksa dosya değiştirilmez.
