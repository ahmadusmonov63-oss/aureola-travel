// Narx formulasi (pricing.js) va turlar ma'lumotining yaxlitligi
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pricing = require('../pricing');
const ROOT = path.join(__dirname, '..');

const TOUR = { basePricePerPerson: 350000, hotelPricePerNight: 450000, guidePricePerDay: 200000 };

test('2 kun, 2 katta, otel va gid bilan', () => {
  const r = pricing.calculate(TOUR, { durationDays: 2, adults: 2, children: 0, withHotel: true, withGuide: true });
  // asosiy: 1 kun 2 x 350 000 = 700 000, +1 kun 50% = 1 050 000; otel: 450 000 x 1 kecha x 1 xona; gid: 200 000 x 2 kun
  assert.equal(r.baseTotal, 1050000);
  assert.equal(r.hotelTotal, 450000);
  assert.equal(r.guideTotal, 400000);
  assert.equal(r.totalPrice, 1900000);
  assert.equal(r.nights, 1);
});

test('1 kunlik turda otel narxi qo\'shilmaydi (kecha yo\'q)', () => {
  const r = pricing.calculate(TOUR, { durationDays: 1, adults: 1, withHotel: true, withGuide: true });
  assert.equal(r.nights, 0);
  assert.equal(r.hotelTotal, 0);
  assert.equal(r.totalPrice, 350000 + 200000);
});

test('bolalar 50% narxda, 3 kun = 1 kunlik narx x 2 (har qo\'shimcha kun +50%)', () => {
  const r = pricing.calculate(TOUR, { durationDays: 3, adults: 2, children: 1, withHotel: false, withGuide: false });
  assert.equal(r.totalPrice, Math.round((2 * 350000 + 0.5 * 350000) * 2));
});

test('xonalar soni yuqoriga yaxlitlanadi (3 kishi = 2 xona), 4 kun = x2.5', () => {
  const r = pricing.calculate(TOUR, { durationDays: 4, adults: 3, children: 0, withHotel: true, withGuide: false });
  assert.equal(r.roomsCount, 2);
  assert.equal(r.baseTotal, Math.round(3 * 350000 * 2.5));
  assert.equal(r.hotelTotal, 450000 * 3 * 2);
});

test('turda narx bo\'lmasa standart narxlar ishlatiladi', () => {
  const opts = { durationDays: 2, adults: 2, withHotel: true, withGuide: true };
  assert.deepEqual(pricing.calculate({}, opts), pricing.calculate(TOUR, opts));
});

test('har bir qo\'shimcha kun 1 kunlik asosiy narxning 50% ini qo\'shadi', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(pricing.dayFactorFor), [1, 1.5, 2, 2.5, 3]);
  const one = pricing.calculate(TOUR, { durationDays: 1, adults: 2, withHotel: false, withGuide: false }).baseTotal;
  const two = pricing.calculate(TOUR, { durationDays: 2, adults: 2, withHotel: false, withGuide: false }).baseTotal;
  assert.equal(one, 700000);
  assert.equal(two, one + one * 0.5);
});

test('turda tanlash mumkin bo\'lgan kunlar (durationDays)', () => {
  assert.deepEqual(pricing.allowedDaysFor({ durationDays: [2, 3, 4] }), [2, 3, 4]);
  assert.deepEqual(pricing.allowedDaysFor({ durationDays: [4, 2, 9, 0, 2] }), [2, 4]);
  assert.deepEqual(pricing.allowedDaysFor({}), [1, 2, 3, 4]);
  assert.deepEqual(pricing.allowedDaysFor({ durationDays: [] }), [1, 2, 3, 4]);
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db.json'), 'utf-8')).tours;
  assert.equal(pricing.allowedDaysFor(seed.find(t => t.id === 'buxoro')).includes(1), false, 'Buxoro 1 kunlik bo\'lmasligi kerak');
});

test('kishi soniga qarab narx: jadvaldagi narx aynan ishlatiladi', () => {
  const tour = { ...TOUR, groupPrices: { 1: 900000, 2: 1200000, 3: 1500000 } };
  const one = (adults, extra = {}) => pricing.calculate(tour, { durationDays: 1, adults, withHotel: false, withGuide: false, ...extra });
  assert.equal(one(1).baseTotal, 900000);
  assert.equal(one(2).baseTotal, 1200000);
  assert.equal(one(3).baseTotal, 1500000);
  assert.equal(one(3).groupPriceApplied, true);
});

test('jadvaldan ko\'p kishi: oxirgi narx + qo\'shimcha kishilar asosiy narxda', () => {
  const tour = { ...TOUR, groupPrices: { 1: 900000, 2: 1200000 } };
  const r = pricing.calculate(tour, { durationDays: 1, adults: 4, withHotel: false, withGuide: false });
  assert.equal(r.baseTotal, 1200000 + 2 * 350000);
});

test('kishi soniga qarab narx: kunlar koeffitsiyenti va bolalar 50%', () => {
  const tour = { ...TOUR, groupPrices: { 2: 1000000 } };
  const r = pricing.calculate(tour, { durationDays: 2, adults: 2, children: 1, withHotel: false, withGuide: false });
  assert.equal(r.baseTotal, Math.round((1000000 + 0.5 * 350000) * 1.5));
});

test('bo\'sh / 0 / noto\'g\'ri qiymatlar e\'tiborga olinmaydi (eski formula)', () => {
  const tour = { ...TOUR, groupPrices: { 1: '', 2: 0, abc: 5, 3: null } };
  const opts = { durationDays: 1, adults: 2, withHotel: false, withGuide: false };
  assert.equal(pricing.calculate(tour, opts).baseTotal, 700000);
  assert.equal(pricing.calculate(tour, opts).groupPriceApplied, false);
  assert.deepEqual(pricing.normalizeGroupPrices(tour.groupPrices), {});
});

test('otelsiz tur (noHotel): otel tanlansa ham narxga qo\'shilmaydi', () => {
  const opts = { durationDays: 3, adults: 2, withHotel: true, withGuide: false };
  const r = pricing.calculate({ ...TOUR, noHotel: true }, opts);
  assert.equal(r.hotelTotal, 0);
  assert.equal(r.hotelAvailable, false);
  assert.equal(r.totalPrice, pricing.calculate(TOUR, { ...opts, withHotel: false }).totalPrice);
});

test('otel: 1 kishi narxi + har bir qo\'shimcha kishi (bolalar ham) uchun hotelExtraPerPerson', () => {
  const tour = { ...TOUR, hotelPricePerNight: 500000, hotelExtraPerPerson: 300000 };
  const hotel = (adults, children, durationDays) =>
    pricing.calculate(tour, { durationDays, adults, children, withHotel: true, withGuide: false }).hotelTotal;
  assert.equal(hotel(1, 0, 2), 500000);
  assert.equal(hotel(2, 0, 2), 800000);
  assert.equal(hotel(3, 0, 2), 1100000);
  assert.equal(hotel(2, 1, 2), 1100000);
  assert.equal(hotel(2, 0, 3), 800000 * 2, 'kechalar soniga ko\'paytiriladi');
});

test('otel: hotelExtraPerPerson = 0 — guruh hajmidan qat\'i nazar bitta narx', () => {
  const r = pricing.calculate({ ...TOUR, hotelExtraPerPerson: 0 }, { durationDays: 2, adults: 4, withHotel: true, withGuide: false });
  assert.equal(r.hotelTotal, 450000);
});

test('otel: hotelExtraPerPerson yo\'q bo\'lsa eski xona formulasi (2 kishiga 1 xona)', () => {
  const r = pricing.calculate(TOUR, { durationDays: 2, adults: 3, withHotel: true, withGuide: false });
  assert.equal(r.hotelExtraPerPerson, null);
  assert.equal(r.hotelTotal, 450000 * 2);
});

test('brauzerda ham aynan shu formula ishlaydi (window.AureonPricing)', () => {
  const sandbox = { self: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'pricing.js'), 'utf-8'), sandbox);
  const browser = sandbox.self.AureonPricing;
  assert.ok(browser, 'AureonPricing brauzer globaliga qo\'shilmadi');
  for (const durationDays of [1, 2, 3, 4]) {
    for (const withHotel of [true, false]) {
      const opts = { durationDays, adults: 2, children: 1, withHotel, withGuide: !withHotel };
      assert.equal(browser.calculate(TOUR, opts).totalPrice, pricing.calculate(TOUR, opts).totalPrice);
    }
  }
});

test('booking.html pricing.js ni booking.js dan oldin yuklaydi', () => {
  const html = fs.readFileSync(path.join(ROOT, 'booking.html'), 'utf-8');
  const p = html.indexOf('src="pricing.js');
  const b = html.indexOf('src="booking.js');
  assert.ok(p > 0 && b > p, 'pricing.js skripti booking.js dan oldin ulanmagan');
});

test('server turlari (db.json) va brauzer zaxira turlari (data.js) bir xil', () => {
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db.json'), 'utf-8')).tours;
  const dataJs = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf-8');
  const ctx = vm.createContext({ console });
  const defaults = vm.runInContext(dataJs + '\n;DEFAULT_TOURS', ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(defaults)), seed,
    "data.js dagi DEFAULT_TOURS va data/db.json dagi turlar farq qiladi — ikkalasini birga yangilang");
});

test('har bir turda to\'g\'ri ID va musbat narxlar bor', () => {
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db.json'), 'utf-8')).tours;
  assert.ok(seed.length > 0);
  for (const t of seed) {
    assert.match(t.id, /^[A-Za-z0-9_-]{1,64}$/);
    for (const f of ['basePricePerPerson', 'hotelPricePerNight', 'guidePricePerDay']) {
      assert.ok(Number.isFinite(t[f]) && t[f] > 0, `${t.id}.${f} noto'g'ri`);
    }
  }
});
