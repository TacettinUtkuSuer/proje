// Code.gs'i Node içinde, bellek içi sahte Google Tablo/Drive servisleriyle çalıştırır.
// Kullanım: const g = require('./gas-mock')(); g.istek({islem, veri, token}) -> yanıt nesnesi
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');

module.exports = function (codePath) {
  const src = fs.readFileSync(codePath || path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
  function Sheet(name) { this.name = name; this.d = []; }
  Sheet.prototype = {
    getName() { return this.name; }, setName(n) { this.name = n; },
    getLastRow() { let n = 0; this.d.forEach((r, i) => { if (r && r.some(v => v !== '' && v !== undefined)) n = i + 1; }); return n; },
    getLastColumn() { let m = 0; this.d.forEach(r => { if (r) r.forEach((v, i) => { if (v !== '' && v !== undefined) m = Math.max(m, i + 1); }); }); return m; },
    getMaxRows() { return Math.max(1000, this.d.length); }, getMaxColumns() { return 40; }, insertColumnsAfter() { },
    deleteRows(r, n) { this.d.splice(r - 1, n); }, deleteRow(r) { this.d.splice(r - 1, 1); },
    getRange(r, c, nr = 1, nc = 1) {
      const sh = this;
      return {
        getDisplayValues() { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { let v = (sh.d[r - 1 + i] || [])[c - 1 + j]; v = v === undefined ? '' : String(v); if (v[0] === "'") v = v.slice(1); row.push(v); } o.push(row); } return o; },
        setValues(v) { for (let i = 0; i < nr; i++) { sh.d[r - 1 + i] = sh.d[r - 1 + i] || []; for (let j = 0; j < nc; j++) sh.d[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
        clearContent() { for (let i = 0; i < nr; i++) { if (sh.d[r - 1 + i]) for (let j = 0; j < nc; j++) sh.d[r - 1 + i][c - 1 + j] = ''; } return this; },
        setNumberFormat() { return this; }, setFontWeight() { return this; }, setBackground() { return this; },
        createTextFinder(t) { return { matchEntireCell() { return this; }, findNext() { for (let i = 0; i < nr; i++) { if (String((sh.d[r - 1 + i] || [])[c - 1]) === t) return { getRow: () => r + i }; } return null; } }; }
      };
    },
    setFrozenRows() { }, hideColumns() { }
  };
  let dosyaNo = 0;
  const dosyalar = {};
  function SS(ad) { this.sheets = [new Sheet('Sayfa1')]; this.id = 'F' + (dosyaNo++); this.ad = ad || 'Test'; dosyalar[this.id] = this; }
  SS.prototype = {
    getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }, insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; },
    getSheets() { return this.sheets; }, deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }, getId() { return this.id; },
    getName() { return this.ad; }, setSpreadsheetTimeZone() { }, getUrl() { return 'https://docs.google.com/' + this.id; }
  };
  const ana = new SS('Proje Takip - VERİ');
  const props = {}, cache = {}, tetikler = [];
  let NOW = null;
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW ? NOW.getTime() : RealDate.now()); } static now() { return NOW ? NOW.getTime() : RealDate.now(); } }
  const drive = {
    klasor: { ad: 'kok', dosyalar: [], altlar: {} },
  };
  function Klasor(ad) { return { ad, dosyalar: [], altlar: {}, getName() { return ad; } }; }
  const kok = Klasor('kok');
  function klasorApi(k) {
    return {
      getId: () => 'K_' + k.ad,
      getFoldersByName(n) { let v = k.altlar[n] ? [k.altlar[n]] : []; return { hasNext: () => v.length > 0, next: () => klasorApi(v.shift()) }; },
      createFolder(n) { k.altlar[n] = Klasor(n); return klasorApi(k.altlar[n]); },
      getFiles() { const l = k.dosyalar.filter(f => !f.silindi).slice(); return { hasNext: () => l.length > 0, next: () => dosyaApi(l.shift()) }; },
      _k: k
    };
  }
  function dosyaApi(f) {
    return {
      getName: () => f.ad, getId: () => f.id, getDateCreated: () => f.tarih, setTrashed(v) { f.silindi = v; },
      getParents() { let v = [kok]; return { hasNext: () => v.length > 0, next: () => klasorApi(v.shift()) }; },
      moveTo(k) { k._k.dosyalar.push(f); },
      makeCopy(ad, k) { const y = { ad, id: 'C' + (dosyaNo++), tarih: new FakeDate() }; k._k.dosyalar.push(y); return dosyaApi(y); }
    };
  }
  const ctx = {
    console, JSON, Math, Date: FakeDate,
    Utilities: {
      formatDate(d, tz, f) { const x = new RealDate(d.getTime() + 3 * 3600e3); const p = n => String(n).padStart(2, '0'); const ds = x.getUTCFullYear() + '-' + p(x.getUTCMonth() + 1) + '-' + p(x.getUTCDate()); if (f === 'yyyy-MM-dd') return ds; if (f === 'yyyy-MM-dd_HHmm') return ds + '_' + p(x.getUTCHours()) + p(x.getUTCMinutes()); return ds + ' ' + p(x.getUTCHours()) + ':' + p(x.getUTCMinutes()) + ':' + p(x.getUTCSeconds()); },
      computeDigest(a, t) { return [...crypto.createHash('sha256').update(t, 'utf8').digest()].map(b => b > 127 ? b - 256 : b); },
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; }, getProperties: () => ({ ...props }) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() { }, releaseLock() { } }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ana, openById: id => { if (!dosyalar[id]) throw new Error('yok'); return dosyalar[id]; },
      create: ad => new SS(ad), flush() { }
    },
    DriveApp: {
      getFileById: id => { const f = { ad: dosyalar[id] ? dosyalar[id].ad : id, id, tarih: new FakeDate() }; return dosyaApi(f); },
      getFolderById: () => klasorApi(kok), getRootFolder: () => klasorApi(kok)
    },
    ScriptApp: {
      getProjectTriggers: () => tetikler.map(t => ({ getHandlerFunction: () => t })),
      newTrigger: h => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, onWeekDay: () => b, everyWeeks: () => b, everyMinutes: () => b, create: () => { tetikler.push(h); } }; return b; },
      WeekDay: { SUNDAY: 'SUNDAY' }
    },
    ContentService: { createTextOutput: t => ({ setMimeType() { return t; } }), MimeType: { JSON: 1 } }
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx._ss = null;
  return {
    ctx, ana, props, tetikler, kok, dosyalar,
    saat(iso) { NOW = new RealDate(iso); },
    istek(obj) { ctx._ss = null; vm.runInContext('_ss = null', ctx); return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(obj) } })); }
  };
};
