# Kurulum Rehberi (Adım Adım)

Bu rehberi baştan sona bir kez uygulamanız yeterlidir. Toplam süre ~20 dakika.
Güncelleme yaparken ne yapacağınız en alttaki **"Güncelleme Nasıl Yapılır?"** bölümündedir.

---

## A. Google Tablo'yu oluşturma

1. https://sheets.google.com adresine gidin (projeyi yönetecek Google hesabıyla).
2. **Boş** yeni bir tablo açın.
3. Sol üstteki "Adsız e-tablo" yazısına tıklayıp adını verin: ör. `Proje Takip - VERİ`.
4. (Önerilir) Google Drive'da `Proje Takip` adlı bir klasör açıp bu tabloyu içine taşıyın.
   Log dosyaları (`... - LOG 2026`) otomatik olarak **aynı klasöre** oluşturulur.
5. Tabloyu **kimseyle paylaşmayın**. Uygulama tabloya sadece Apps Script üzerinden erişir.

## B. Apps Script kodunu yapıştırma

1. Tablo açıkken üst menüden **Uzantılar → Apps Script**'e tıklayın. Yeni sekmede editör açılır.
2. Sol üstte proje adı "Adsız proje" yazar; tıklayıp `Proje Takip API` yapın.
3. Soldaki dosya listesinde `Kod.gs` (veya `Code.gs`) dosyası açıktır. İçindeki **her şeyi silin**.
4. Bu depodaki [`apps-script/Code.gs`](../apps-script/Code.gs) dosyasını açın.
   GitHub'da dosyanın sağ üstündeki **"Copy raw file"** (kopyala) simgesine basın.
5. Editöre yapıştırın ve **Ctrl + S** (Mac: Cmd + S) ile kaydedin.
6. Sol menüde ⚙️ **Proje Ayarları**'na tıklayın:
   - **Saat dilimi**: `(GMT+03:00) İstanbul` seçin.
   - "appsscript.json manifest dosyasını düzenleyicide göster" kutusu **işaretsiz** kalabilir.

## C. Kurulumu çalıştırma (sekmeler + ilk yönetici)

1. **Google Tablo sekmesine geri dönün** ve sayfayı **yenileyin (F5)**.
2. Birkaç saniye sonra menüde **Proje Takip** adlı yeni bir menü belirir.
3. **Proje Takip → 1) Kurulumu Çalıştır / Güncelle**'ye tıklayın.
4. İlk seferde **yetkilendirme** penceresi açılır:
   1. "Yetkilendirme gerekli" → **Devam**.
   2. Google hesabınızı seçin.
   3. "Google bu uygulamayı doğrulamadı" uyarısı çıkarsa: sol alttaki **Gelişmiş** →
      **Proje Takip API (güvenli değil) sayfasına git** → **İzin ver**.
      (Bu uyarı, kodu sizin yazdığınız/eklediğiniz için normaldir.)
5. Yetki verildikten sonra menüye **tekrar** tıklayın: **Proje Takip → 1) Kurulumu Çalıştır**.
   "Kurulum tamamlandı" mesajı ve oluşturulan sekmelerin listesi görünür.
   Sekmeler: `Isler, Notlar, Ekipmanlar, KodAnlamlari, Kapsamlar, Kisiler, Kullanicilar, Tatiller`.
   Aynı adımda üç **zamanlayıcı (Trigger)** otomatik kurulur:
   - `gunlukArsiv` — her gece 02:00-03:00 (1 aydan eski Bitti/İptal işleri arşive taşır)
   - `haftalikYedek` — her Pazar 03:00-04:00 (tablonun kopyasını Drive'da `Yedekler` klasörüne alır)
   - `logKuyrugunuTasi` — 10 dakikada bir (kayıt sırasında `LogKuyruk` sekmesine yazılan logları yıllık LOG dosyasına taşır; taşınamazsa kuyrukta bekler, kaybolmaz)
   Kontrol: Apps Script editöründe sol menüdeki ⏰ **Tetikleyiciler (Triggers)** sayfasında bu üç satırı görmelisiniz.
   Elle kurmanız gerekmez; silinirse "Kurulumu Çalıştır" yeniden kurar.
6. **Proje Takip → 2) Yönetici Ekle / Şifre Sıfırla**:
   - Kullanıcı adı: ör. `utku` (Türkçe karakter ve boşluk yok)
   - Ad Soyad: ör. `Utku Suer`
   - Şifre: en az 6 karakter
   Diğer yöneticileri de aynı yolla (veya ileride Ayarlar ekranından) ekleyebilirsiniz.
   Şifresini unutan biri için aynı menüye aynı kullanıcı adını yazıp yeni şifre girmeniz yeterlidir.

> Sekme ve sütun adlarını **elle değiştirmeyin**, sütunları **silmeyin/kaydırmayın**.
> Tabloya elle veri girmeniz gerekmez; her şey uygulamadan yapılır.

## D. Web Uygulaması olarak yayınlama

1. Apps Script editöründe sağ üstte **Dağıt (Deploy) → Yeni dağıtım (New deployment)**.
2. "Tür seçin" yanındaki ⚙️ simgesine tıklayın → **Web uygulaması**.
3. Ayarlar:
   - **Açıklama**: `v1.0.0`
   - **Şu kullanıcı olarak çalıştır (Execute as)**: **Ben** (kendi hesabınız)
   - **Erişimi olanlar (Who has access)**: **Herkes (Anyone)**
     > Bu, tablonuzu herkese açmaz. Herkes yalnızca API adresine istek atabilir;
     > geçerli kullanıcı adı/şifre olmadan hiçbir veri okunamaz/yazılamaz.
4. **Dağıt**'a basın. Yetki isterse C.4'teki adımları tekrarlayın.
5. Çıkan **Web uygulaması URL'sini** kopyalayın. `https://script.google.com/macros/s/.../exec` biçimindedir.
6. Test: Bu adresi tarayıcıda açın. `{"ok":true,"uygulama":"Proje Takip API","surum":"1.0.0"}` görmelisiniz.

## E. API adresini web sitesine yazma

1. GitHub'da depoda [`js/config.js`](../js/config.js) dosyasını açın → sağ üstteki ✏️ (Edit) simgesi.
2. `API_URL: ''` satırındaki tırnakların arasına D.5'teki adresi yapıştırın:
   ```js
   API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
   ```
3. **Commit changes** → `main` dalına kaydedin.

> Bu adım atlanırsa giriş ekranı API adresini sorar; ancak o zaman her bilgisayarda ayrı ayrı girmek gerekir.

## F. GitHub Pages'i açma

1. GitHub'da depo → **Settings** → soldan **Pages**.
2. **Source**: `Deploy from a branch`.
3. **Branch**: `main` ve klasör `/ (root)` → **Save**.
4. 1-2 dakika sonra sayfanın üstünde adres görünür: `https://<kullanici-adiniz>.github.io/proje/`.
5. Bu adresi açın, C.6'da oluşturduğunuz kullanıcıyla giriş yapın. İş listesi ekranı ve
   sağ altta sürüm numarası (`v1.0.0`) görünmelidir.
6. **Tanımlar** sekmesinden ekipmanları, kod anlamlarını, kapsamları ve proje kişilerini girin (README → Kullanım).

> **Not:** GitHub Pages, ücretsiz hesapta yalnızca **herkese açık (public)** depolarda çalışır.
> Depo public olsa bile içinde hiçbir şifre veya veri yoktur; veriler gizli Google Tablo'nuzdadır.
> Depoyu gizli tutmak isterseniz GitHub Pro gerekir.

---

## Güncelleme Nasıl Yapılır? (Her yeni sürümde)

Sürüm notları `CHANGELOG.md` dosyasında "Kurulum gerekiyor mu?" satırında belirtilir.

**Apps Script değiştiyse:**
1. Apps Script editöründe `Code.gs` içeriğini silip depodaki yeni `apps-script/Code.gs` içeriğini yapıştırın, kaydedin.
2. **Dağıt → Dağıtımları yönet** → mevcut dağıtımın yanındaki ✏️ (Düzenle).
3. **Sürüm**: `Yeni sürüm` seçin → **Dağıt**. (URL **değişmez**, `config.js`'e dokunmanız gerekmez.)
   > ⚠️ "Yeni dağıtım" yaparsanız URL değişir; her zaman **"Dağıtımları yönet → Düzenle"** kullanın.
4. Google Tablo'da sayfayı yenileyin (F5) ve **Proje Takip → 1) Kurulumu Çalıştır / Güncelle** (yeni sütunları ve zamanlayıcıları ekler; mevcut veriye dokunmaz).
   Yeni bir izin gerekiyorsa (ör. v1.0.0'daki zamanlayıcılar) yetkilendirme penceresi tekrar açılır; C.4'teki gibi izin verin.

**Web sitesi değiştiyse:** Hiçbir şey yapmanız gerekmez; GitHub Pages `main` dalından otomatik yayınlar.
Tarayıcıda eski sürüm görünürse **Ctrl + F5** ile yenileyin.

---

## Sorun Giderme

| Belirti | Çözüm |
|---|---|
| Menüde "Proje Takip" yok | Tabloyu yenileyin (F5). Hâlâ yoksa Apps Script'te kodun kaydedildiğini kontrol edin. |
| "Sunucuya ulaşılamadı" | `config.js`'teki adres `/exec` ile bitmeli. Dağıtımda erişim "Herkes" olmalı. |
| "Kurulum yapılmamış" | Tabloda **Proje Takip → 1) Kurulumu Çalıştır**. |
| Kod güncellendi ama değişiklik yok | Dağıtımı **Yeni sürüm** ile güncellediğinizden emin olun (yukarıdaki 2-3. adım). |
| Kullanıcı şifresini unuttu | Tabloda **Proje Takip → 2) Yönetici Ekle / Şifre Sıfırla** ile aynı kullanıcı adına yeni şifre verin. |
| Excel indirilmiyor | Excel kütüphanesi internetten (cdn.jsdelivr.net) yüklenir; şirket ağı engelliyorsa BT'den bu adrese izin isteyin. |
| Yanlış geri yükleme yapıldı | Drive → `Yedekler` klasöründeki `GERI_YUKLEME_ONCESI` dosyasını açın; içeriği ana tabloya kopyalayın veya o dosyayı yeni ana tablo yapın. |
| Arşivlenen bir işi tekrar görmek | Uygulamada **Tanımlar → Arşiv** (yıl seçin). Veriler Drive'da `... - ARSIV <yıl>` dosyasındadır. |
