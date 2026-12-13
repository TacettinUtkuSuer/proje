// Backend testi: Code.gs sahte (bellek içi) Google Tablo ile çalıştırılır. Çalıştırma: node tests/backend.test.js
const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),assert=require('assert');
const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'../apps-script/Code.gs'),'utf8');
// ---- mocks ----
function Sheet(name){this.name=name;this.d=[];}
Sheet.prototype={getName(){return this.name},setName(n){this.name=n},
 getLastRow(){let n=0;this.d.forEach((r,i)=>{if(r&&r.some(v=>v!==''))n=i+1});return n},
 getLastColumn(){let m=0;this.d.forEach(r=>{if(r)r.forEach((v,i)=>{if(v!=='')m=Math.max(m,i+1)})});return m},
 getMaxRows(){return Math.max(1000,this.d.length)},getMaxColumns(){return 26},insertColumnsAfter(){},
 getRange(r,c,nr=1,nc=1){const sh=this;return{
  getDisplayValues(){const o=[];for(let i=0;i<nr;i++){const row=[];for(let j=0;j<nc;j++){let v=(sh.d[r-1+i]||[])[c-1+j];v=v===undefined?'':String(v);if(v[0]==="'")v=v.slice(1);row.push(v)}o.push(row)}return o},
  setValues(v){for(let i=0;i<nr;i++){sh.d[r-1+i]=sh.d[r-1+i]||[];for(let j=0;j<nc;j++)sh.d[r-1+i][c-1+j]=v[i][j]}return this},
  setNumberFormat(){return this},setFontWeight(){return this},setBackground(){return this},
  createTextFinder(t){return{matchEntireCell(){return this},findNext(){for(let i=0;i<nr;i++){if(String((sh.d[r-1+i]||[])[c-1])===t)return{getRow:()=>r+i}}return null}}}}},
 setFrozenRows(){},hideColumns(){}};
function SS(){this.sheets=[new Sheet('Sayfa1')];}
SS.prototype={getSheetByName(n){return this.sheets.find(s=>s.name===n)||null},insertSheet(n){const s=new Sheet(n);this.sheets.push(s);return s},getSheets(){return this.sheets},deleteSheet(s){this.sheets=this.sheets.filter(x=>x!==s)},getId(){return 'SSID'},getName(){return 'Test'},setSpreadsheetTimeZone(){}};
const ss=new SS(), logSS=new SS();
const props={};const cache={};
let NOW=new Date('2026-12-04T09:00:00Z');
const ctx={console,JSON,Math,Date:class extends Date{constructor(...a){a.length?super(...a):super(NOW)}static now(){return NOW.getTime()}},
 Utilities:{formatDate(d,tz,f){const x=new Date(d.getTime()+3*3600e3);const p=n=>String(n).padStart(2,'0');const ds=x.getUTCFullYear()+'-'+p(x.getUTCMonth()+1)+'-'+p(x.getUTCDate());return f==='yyyy-MM-dd'?ds:ds+' '+p(x.getUTCHours())+':'+p(x.getUTCMinutes())+':'+p(x.getUTCSeconds())},
  computeDigest(a,t){return [...crypto.createHash('sha256').update(t,'utf8').digest()].map(b=>b>127?b-256:b)},getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1}},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{props[k]=v},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props})})},
 CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>{cache[k]=v},remove:k=>{delete cache[k]}})},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:id=>id==='SSID'?ss:logSS,create:()=>{const s=logSS;return Object.assign(s,{getId:()=>'LOGID'})},flush(){}},
 DriveApp:{getFileById:()=>({getParents:()=>({hasNext:()=>false})})},
 ScriptApp:{getProjectTriggers:()=>[],newTrigger:()=>{const b={timeBased:()=>b,everyDays:()=>b,atHour:()=>b,onWeekDay:()=>b,everyMinutes:()=>b,create:()=>{}};return b},WeekDay:{SUNDAY:1}},
 ContentService:{createTextOutput:t=>({setMimeType(){return t}}),MimeType:{JSON:1}}};
vm.createContext(ctx);vm.runInContext(src,ctx);
const C=ctx;
// ---- date engine ----
const ts={'2026-12-08':true};
let r=C.bitisHesapla_('2026-12-04',3,'IS',ts); // Fri, Mon(7), skip Tue8 holiday -> Wed 9
assert.deepStrictEqual({...r},{baslangic:'2026-12-04',bitis:'2026-12-09'});
r=C.bitisHesapla_('2026-12-05',2,'IS',{}); // Sat -> Mon 7, Tue 8
assert.deepStrictEqual({...r},{baslangic:'2026-12-07',bitis:'2026-12-08'});
r=C.bitisHesapla_('2026-12-05',2,'TAKVIM',{});assert.strictEqual(r.bitis,'2026-12-06');
assert.strictEqual(C.onculdenBaslangic_('2026-12-04',0,'IS',{}),'2026-12-07');
assert.strictEqual(C.onculdenBaslangic_('2026-12-04',2,'IS',{}),'2026-12-09');
assert.strictEqual(C.tarihGecerli_('2026-02-30'),false);
// ---- setup + users ----
C.kurulum_();
assert.ok(ss.getSheetByName('Isler')&&!ss.getSheetByName('Sayfa1'));
const tat=C.satirlariOku_(C.tablo_('Tatiller'));console.log('tatil sayısı',tat.length);
C.kullaniciYaz_('ahmet','Ahmet Y','sifre123','EVET','kurulum');
const P=(islem,veri,token)=>JSON.parse(JSON.stringify(C.istekIsle_({islem,veri,token})));
const E=(islem,veri,token)=>{try{C.istekIsle_({islem,veri,token});return null}catch(e){return e.kod}};
assert.strictEqual(E('giris',{kullaniciAdi:'ahmet',sifre:'yanlis'}),'GIRIS_HATALI');
const tok=P('giris',{kullaniciAdi:'ahmet',sifre:'sifre123'}).token;
assert.strictEqual(E('hepsiniGetir',{},'xx'),'OTURUM_YOK');
// ---- tasks ----
const a=P('isKaydet',{is:{tanim:'=A işi',baslangic:'2026-12-04',sure:3}},tok).is;
assert.strictEqual(a.id,'100001');assert.strictEqual(a.bitis,'2026-12-08');
const b=P('isKaydet',{is:{tanim:'B',baslangicTipi:'ONCUL',onculId:a.id,sure:2,sorumlular:['1','2','1']}},tok).is;
assert.strictEqual(b.baslangic,'2026-12-09');assert.strictEqual(b.bitis,'2026-12-10');assert.strictEqual(b.sorumlular,'1,2');
const c=P('isKaydet',{is:{tanim:'C',baslangicTipi:'ONCUL',onculId:b.id,sure:1,ustIsId:a.id}},tok).is;
assert.strictEqual(c.baslangic,'2026-12-11');
// cycle
assert.strictEqual(E('isKaydet',{is:{id:a.id,baslangicTipi:'ONCUL',onculId:c.id},baseRev:'1'},tok),'DONGU');
// hierarchy depth: d under c (c under a) => level3 ok, e under d => level 4 fail
const d=P('isKaydet',{is:{tanim:'D',baslangic:'2026-12-04',ustIsId:c.id}},tok).is;
assert.strictEqual(E('isKaydet',{is:{tanim:'E',baslangic:'2026-12-04',ustIsId:d.id}},tok),'HIYERARSI');
// conflict
assert.strictEqual(E('isKaydet',{is:{id:a.id,sure:5},baseRev:'0'},tok),'CAKISMA');
// cascade: A sure 5 -> A ends 12-10, B 12-11..12-14, C 12-15
let res=P('isKaydet',{is:{id:a.id,sure:5},baseRev:'1'},tok);
assert.strictEqual(res.degisenler.length,3);
const all=()=>Object.fromEntries(P('hepsiniGetir',{},tok).isler.map(x=>[x.id,x]));
let m=all();assert.strictEqual(m[b.id].bitis,'2026-12-14');assert.strictEqual(m[c.id].baslangic,'2026-12-15');
assert.strictEqual(m[a.id].tanim,'=A işi');
// baseline lock after 8h
NOW=new Date('2026-12-04T20:00:00Z');
P('isKaydet',{is:{id:a.id,sure:6},baseRev:m[a.id].rev},tok);
m=all();assert.strictEqual(m[a.id].ilkBitis,'2026-12-10');assert.strictEqual(m[a.id].bitis,'2026-12-11');assert.strictEqual(m[c.id].ilkBaslangic,'2026-12-15');assert.strictEqual(m[c.id].baslangic,'2026-12-16');
// status done + actual finish lock
P('durumDegistir',{id:b.id,durum:'BITTI',baseRev:m[b.id].rev},tok);m=all();
assert.strictEqual(m[b.id].gercekBitis,'2026-12-04');
P('durumDegistir',{id:b.id,durum:'BITTI',gercekBitis:'2026-12-03',baseRev:m[b.id].rev},tok);m=all();
assert.strictEqual(m[b.id].gercekBitis,'2026-12-03');
NOW=new Date('2026-12-05T08:00:00Z');
assert.strictEqual(E('durumDegistir',{id:b.id,durum:'BITTI',gercekBitis:'2026-12-02',baseRev:m[b.id].rev},tok),'KILITLI');
// notes, defs
P('notEkle',{isId:a.id,metin:'Parçalar geldi'},tok);
assert.strictEqual(E('notEkle',{isId:'999999',metin:'x'},tok),'BULUNAMADI');
const ek=P('tanimKaydet',{tur:'ekipman',kayit:{ad:'KOMPRESÖR',grup:'ANA',sira:'1'}},tok).kayit;
P('tanimKaydet',{tur:'kod',kayit:{ekipmanId:ek.id,kod:'P1',anlam:'Test sistemine takılacak'}},tok);
assert.strictEqual(E('tanimKaydet',{tur:'kod',kayit:{ekipmanId:ek.id,kod:'p1',anlam:'x'}},tok),'CIFT_KAYIT');
assert.strictEqual(E('tanimKaydet',{tur:'ekipman',kayit:{ad:'kompresör'}},tok),'CIFT_KAYIT');
P('tanimKaydet',{tur:'tatil',kayit:{tarih:'2026-10-29',calisilacak:'EVET'}},tok);
// users
assert.strictEqual(E('kullaniciKaydet',{kullaniciAdi:'ahmet',aktif:'HAYIR'},tok),'YETKI');
P('kullaniciKaydet',{kullaniciAdi:'mehmet',adSoyad:'Mehmet',sifre:'123456'},tok);
P('sifreDegistir',{eskiSifre:'sifre123',yeniSifre:'yeni1234'},tok);
assert.ok(P('giris',{kullaniciAdi:'ahmet',sifre:'yeni1234'}).token);
P('cikis',{},tok);assert.strictEqual(E('ben',{},tok),'OTURUM_YOK');
const g=all; 
console.log('log satırları',logSS.sheets[0].getLastRow()-1,'veriSurumu',props.VERI_SURUMU);
console.log('doPost hata',C.doPost({postData:{contents:'{bad'}}));
// rerun setup idempotent
C.kurulum_();
console.log('TÜM TESTLER GEÇTİ');
