/** Ortak yardımcılar ve tarih fonksiyonları (tarihler hep "yyyy-aa-gg" metin). */
window.PT = window.PT || {};
(function (PT) {
  PT.esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  PT.$ = function (sel, kok) { return (kok || document).querySelector(sel); };
  PT.$$ = function (sel, kok) { return Array.prototype.slice.call((kok || document).querySelectorAll(sel)); };
  PT.idListe = function (s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); };
  PT.yerel = {
    al: function (k, v) { try { var x = localStorage.getItem(k); return x === null ? v : JSON.parse(x); } catch (e) { return v; } },
    yaz: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    sil: function (k) { localStorage.removeItem(k); }
  };

  // ---------------- Tarih ----------------
  var T = {};
  T.GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  T.AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  T.gunMs = function (s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); };
  T.msGun = function (ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  T.gunEkle = function (s, n) { return T.msGun(T.gunMs(s) + n * 86400000); };
  T.gecerli = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && T.msGun(T.gunMs(s)) === s; };
  T.haftaGunu = function (s) { return new Date(T.gunMs(s)).getUTCDay(); };
  T.fark = function (a, b) { return Math.round((T.gunMs(b) - T.gunMs(a)) / 86400000); }; // b - a (gün)
  T.tr = function (s) { if (!T.gecerli(s)) return ''; var p = s.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; };
  T.kisa = function (s) { if (!T.gecerli(s)) return ''; var p = s.split('-'); return p[2] + '.' + p[1]; };
  T.zaman = function (z) { // "yyyy-aa-gg SS:dd:ss" -> "gg.aa SS:dd"
    if (!z) return ''; var p = String(z).split(' '); return T.kisa(p[0]) + (p[1] ? ' ' + p[1].slice(0, 5) : '');
  };
  T.bugun = function () { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date()); };
  T.zamanMs = function (s) { if (!s) return 0; var t = Date.parse(String(s).replace(' ', 'T') + '+03:00'); return isNaN(t) ? 0 : t; };

  // ---- Tarih motoru (Code.gs ile AYNI mantık; sunucu her zaman son sözü söyler) ----
  T.tatilSet = function (tatiller) {
    var s = {};
    (tatiller || []).forEach(function (t) {
      if (t.aktif === 'HAYIR' || String(t.calisilacak).toUpperCase() === 'EVET') return;
      if (T.gecerli(t.tarih)) s[t.tarih] = true;
    });
    return s;
  };
  T.calismaGunu = function (s, tip, ts) {
    if (tip === 'TAKVIM') return true;
    var h = T.haftaGunu(s);
    return h !== 0 && h !== 6 && !ts[s];
  };
  T.ilkCalisma = function (s, tip, ts) {
    var d = s, n = 0;
    while (!T.calismaGunu(d, tip, ts)) { d = T.gunEkle(d, 1); if (++n > 3700) throw new Error('Çalışma günü bulunamadı'); }
    return d;
  };
  T.bitisHesapla = function (bas, sure, tip, ts) {
    var b = T.ilkCalisma(bas, tip, ts), d = b, n = Math.max(1, parseInt(sure, 10) || 0);
    for (var i = 1; i < n; i++) d = T.ilkCalisma(T.gunEkle(d, 1), tip, ts);
    return { baslangic: b, bitis: d };
  };
  T.onculden = function (onculBitis, bekleme, tip, ts) {
    var d = T.ilkCalisma(T.gunEkle(onculBitis, 1), tip, ts);
    var b = Math.max(0, parseInt(bekleme, 10) || 0);
    for (var i = 0; i < b; i++) d = T.ilkCalisma(T.gunEkle(d, 1), tip, ts);
    return d;
  };
  /** is nesnesinin tarihlerini hesaplar (yerinde). Hata durumunda Error fırlatır. */
  T.hesapla = function (is, isMap, ts) {
    var bas;
    if (is.baslangicTipi === 'YOK') { is.baslangic = ''; is.bitis = ''; return is; } // Planlanacak (tarihsiz)
    if (is.baslangicTipi === 'ONCUL') {
      var o = isMap[is.onculId];
      if (!o) throw new Error('Öncül iş bulunamadı: ' + (is.onculId || '-'));
      if (!T.gecerli(o.bitis)) throw new Error('Öncül işin bitiş tarihi yok.');
      bas = T.onculden(o.bitis, is.bekleme, is.gunTipi, ts);
    } else {
      if (!T.gecerli(is.baslangic)) throw new Error('Geçerli bir başlangıç tarihi girin.');
      bas = is.baslangic;
    }
    var r = T.bitisHesapla(bas, is.sure, is.gunTipi, ts);
    is.baslangic = r.baslangic; is.bitis = r.bitis;
    return is;
  };
  T.dongu = function (id, yeniOncul, isMap) {
    var d = yeniOncul, n = 0;
    while (d) {
      if (String(d) === String(id)) return true;
      var o = isMap[d];
      if (!o || o.baslangicTipi !== 'ONCUL') return false;
      d = o.onculId;
      if (++n > 100000) return true;
    }
    return false;
  };
  /** Kök iş değişince zincirde tarihi değişecek işlerin id listesi (isMap kopyası üzerinde çalışır). */
  T.zincir = function (kokId, isMap, ts) {
    var bagli = {};
    Object.keys(isMap).forEach(function (k) {
      var x = isMap[k];
      if (x.baslangicTipi === 'ONCUL' && x.onculId) (bagli[x.onculId] = bagli[x.onculId] || []).push(k);
    });
    var sonuc = [], kuyruk = [String(kokId)], gorulen = {};
    while (kuyruk.length) {
      var s = kuyruk.shift();
      (bagli[s] || []).forEach(function (id) {
        if (gorulen[id]) return; gorulen[id] = true;
        var is = isMap[id];
        if (is.durum !== 'BITTI' && is.durum !== 'IPTAL') {
          var eb = is.baslangic, ebt = is.bitis;
          try { T.hesapla(is, isMap, ts); } catch (e) { return; }
          if (is.baslangic !== eb || is.bitis !== ebt) sonuc.push(id);
        }
        kuyruk.push(id);
      });
    }
    return sonuc;
  };
  PT.T = T;

  // ---------------- Durumlar ----------------
  PT.DURUM = {
    BASLANMADI: { ad: 'Başlanmadı', sinif: 'd-baslanmadi' },
    DEVAM: { ad: 'Devam Ediyor', sinif: 'd-devam' },
    BITTI: { ad: 'Bitti', sinif: 'd-bitti' },
    GECIKTI: { ad: 'Süresi Geçti', sinif: 'd-gecikti' },
    ASKIDA: { ad: 'Askıda', sinif: 'd-askida' },
    IPTAL: { ad: 'İptal', sinif: 'd-iptal' }
  };
  PT.DURUM_SIRA = ['BASLANMADI', 'DEVAM', 'BITTI', 'ASKIDA', 'IPTAL'];
  /** Görünen durum: süresi geçmiş ve bitmemişse GECIKTI */
  PT.gorunenDurum = function (is, bugun) {
    if ((is.durum === 'BASLANMADI' || is.durum === 'DEVAM' || !is.durum) && is.bitis && is.bitis < (bugun || T.bugun())) return 'GECIKTI';
    return is.durum || 'BASLANMADI';
  };
  PT.rozet = function (kod) {
    var d = PT.DURUM[kod] || PT.DURUM.BASLANMADI;
    return '<span class="rozet ' + d.sinif + '">' + PT.esc(d.ad) + '</span>';
  };
})(window.PT);
