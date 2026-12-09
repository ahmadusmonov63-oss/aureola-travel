/**
 * pricing.js - Tur narxini hisoblash (yagona formula)
 *
 * Bir xil fayl ikki joyda ishlatiladi:
 *  - brauzerda (booking.html): mijozga jonli narxni ko'rsatish uchun -> window.AureonPricing
 *  - serverda (server.js): buyurtma narxini qayta hisoblash uchun   -> require('./pricing')
 * Shuning uchun mijoz ko'rgan narx va saqlangan narx hech qachon farq qilmaydi.
 * Formulani o'zgartirsangiz: npm test
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AureonPricing = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULT_PRICES = {
    basePricePerPerson: 350000,
    hotelPricePerNight: 450000,
    guidePricePerDay: 200000
  };

  // Kunlar koeffitsiyenti: ko'p kunlik turda har kun biroz arzonroq
  const DAY_FACTORS = { 2: 1.85, 3: 2.65, 4: 3.4 };
  const MAX_GROUP_SIZE = 30;

  // tour.groupPrices: { "1": 900000, "2": 1200000, ... } — admin qo'ygan, shuncha
  // katta kishilik guruh uchun JAMI asosiy narx (1 kun). Bo'sh / 0 qiymatlar tashlanadi.
  function normalizeGroupPrices(groupPrices) {
    const table = {};
    if (!groupPrices || typeof groupPrices !== 'object' || Array.isArray(groupPrices)) return table;
    for (const key of Object.keys(groupPrices)) {
      const size = Number(key);
      const price = Number(groupPrices[key]);
      if (Number.isInteger(size) && size >= 1 && size <= MAX_GROUP_SIZE && Number.isFinite(price) && price > 0) {
        table[size] = Math.round(price);
      }
    }
    return table;
  }

  // Kattalar uchun asosiy narx (1 kun):
  //  - jadvalda shu kishi soni bo'lsa — aynan o'sha narx;
  //  - bo'lmasa, eng yaqin kichik guruh narxi + qolgan har bir kishi uchun basePricePerPerson;
  //  - jadval bo'sh bo'lsa — kattalar x basePricePerPerson (eski formula).
  function adultsBasePrice(table, adults, basePricePerPerson) {
    if (table[adults]) return { amount: table[adults], fromTable: true };
    let below = 0;
    for (const key of Object.keys(table)) {
      const size = Number(key);
      if (size < adults && size > below) below = size;
    }
    if (below) return { amount: table[below] + (adults - below) * basePricePerPerson, fromTable: true };
    return { amount: adults * basePricePerPerson, fromTable: false };
  }

  /**
   * @param {object} tour  basePricePerPerson, hotelPricePerNight, guidePricePerDay, groupPrices, noHotel (ixtiyoriy)
   * @param {object} opts  { durationDays, adults, children, withHotel, withGuide }
   */
  function calculate(tour, opts) {
    const durationDays = opts.durationDays;
    const adults = opts.adults;
    const children = opts.children || 0;
    const nights = Math.max(0, durationDays - 1);

    // 1. Asosiy tur narxi: kattalar — kishi soniga qarab narx jadvali (bo'lsa),
    //    bolalar 50%, kunlar koeffitsiyenti bilan
    const dayFactor = DAY_FACTORS[durationDays] || 1;
    const basePricePerPerson = tour.basePricePerPerson || DEFAULT_PRICES.basePricePerPerson;
    const adultsBase = adultsBasePrice(normalizeGroupPrices(tour.groupPrices), adults, basePricePerPerson);
    const personBase = adultsBase.amount + (children * basePricePerPerson * 0.5);
    const baseTotal = Math.round(personBase * dayFactor);

    // 2. Mehmonxona: kechalar soni x xonalar (2 kishiga 1 xona).
    //    tour.noHotel = true bo'lsa (masalan, shahar bo'ylab kunduzgi tur) otel umuman yo'q.
    const hotelPricePerNight = tour.hotelPricePerNight || DEFAULT_PRICES.hotelPricePerNight;
    const roomsCount = Math.ceil((adults + children) / 2);
    const hotelAvailable = !tour.noHotel;
    const hotelTotal = (hotelAvailable && opts.withHotel && nights > 0) ? (hotelPricePerNight * nights * roomsCount) : 0;

    // 3. Gid xizmati: kunlar soni bo'yicha
    const guidePricePerDay = tour.guidePricePerDay || DEFAULT_PRICES.guidePricePerDay;
    const guideTotal = opts.withGuide ? (guidePricePerDay * durationDays) : 0;

    return {
      nights,
      dayFactor,
      roomsCount,
      basePricePerPerson,
      groupPriceApplied: adultsBase.fromTable,
      hotelAvailable,
      hotelPricePerNight,
      guidePricePerDay,
      baseTotal,
      hotelTotal,
      guideTotal,
      totalPrice: baseTotal + hotelTotal + guideTotal
    };
  }

  return { calculate, normalizeGroupPrices, DEFAULT_PRICES, DAY_FACTORS, MAX_GROUP_SIZE };
});
