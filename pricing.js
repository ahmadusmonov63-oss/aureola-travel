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

  // Ko'p kunlik tur: 1 kunlik asosiy narx + har bir qo'shimcha kun uchun uning 50%.
  // 1 kun = 1, 2 kun = 1.5, 3 kun = 2, 4 kun = 2.5 (1 kunlik narxga nisbatan).
  const EXTRA_DAY_RATE = 0.5;
  function dayFactorFor(durationDays) {
    const days = Math.max(1, Math.floor(Number(durationDays) || 1));
    return 1 + (days - 1) * EXTRA_DAY_RATE;
  }
  const MAX_GROUP_SIZE = 30;

  // Turda tanlash mumkin bo'lgan kunlar (1–4). tour.durationDays — masalan [2, 3, 4]
  // (Buxoro: 1 kunlik yo'q). Ro'yxat bo'lmasa yoki bo'sh bo'lsa — barcha kunlar.
  const ALL_DAYS = [1, 2, 3, 4];
  function allowedDaysFor(tour) {
    const list = tour && Array.isArray(tour.durationDays) ? tour.durationDays : [];
    const days = [...new Set(list.map(Number))].filter(d => ALL_DAYS.includes(d)).sort((a, b) => a - b);
    return days.length ? days : ALL_DAYS.slice();
  }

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
   * @param {object} tour  basePricePerPerson, hotelPricePerNight, guidePricePerDay, groupPrices, noHotel, hotelExtraPerPerson (ixtiyoriy)
   * @param {object} opts  { durationDays, adults, children, withHotel, withGuide }
   */
  function calculate(tour, opts) {
    const durationDays = opts.durationDays;
    const adults = opts.adults;
    const children = opts.children || 0;
    const nights = Math.max(0, durationDays - 1);

    // 1. Asosiy tur narxi (1 kun): kattalar — kishi soniga qarab narx jadvali (bo'lsa), bolalar 50%;
    //    so'ng har bir qo'shimcha kun uchun shu summaning 50% qo'shiladi
    const dayFactor = dayFactorFor(durationDays);
    const basePricePerPerson = tour.basePricePerPerson || DEFAULT_PRICES.basePricePerPerson;
    const adultsBase = adultsBasePrice(normalizeGroupPrices(tour.groupPrices), adults, basePricePerPerson);
    const personBase = adultsBase.amount + (children * basePricePerPerson * 0.5);
    const baseTotal = Math.round(personBase * dayFactor);

    // 2. Mehmonxona (tour.noHotel = true bo'lsa — masalan, shahar bo'ylab kunduzgi tur — otel umuman yo'q):
    //    - tour.hotelExtraPerPerson qo'yilgan bo'lsa: 1 kishi narxi + har bir qo'shimcha kishi
    //      (katta yoki bola) uchun hotelExtraPerPerson, kechalar soniga ko'paytiriladi;
    //    - qo'yilmagan bo'lsa (eski turlar): kechalar x xonalar (2 kishiga 1 xona).
    const hotelPricePerNight = tour.hotelPricePerNight || DEFAULT_PRICES.hotelPricePerNight;
    const guestsCount = adults + children;
    const roomsCount = Math.ceil(guestsCount / 2);
    const hotelAvailable = !tour.noHotel;
    const extra = Number(tour.hotelExtraPerPerson);
    const hotelExtraPerPerson = (tour.hotelExtraPerPerson !== undefined && tour.hotelExtraPerPerson !== null &&
      tour.hotelExtraPerPerson !== '' && Number.isFinite(extra) && extra >= 0) ? extra : null;
    const hotelPerNightForGroup = hotelExtraPerPerson !== null
      ? hotelPricePerNight + Math.max(0, guestsCount - 1) * hotelExtraPerPerson
      : hotelPricePerNight * roomsCount;
    const hotelTotal = (hotelAvailable && opts.withHotel && nights > 0) ? (hotelPerNightForGroup * nights) : 0;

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
      hotelExtraPerPerson,
      hotelPricePerNight,
      guidePricePerDay,
      baseTotal,
      hotelTotal,
      guideTotal,
      totalPrice: baseTotal + hotelTotal + guideTotal
    };
  }

  return { calculate, normalizeGroupPrices, dayFactorFor, allowedDaysFor, ALL_DAYS, DEFAULT_PRICES, EXTRA_DAY_RATE, MAX_GROUP_SIZE };
});
