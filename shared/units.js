(function (global) {
  'use strict';

  const AREA_TO_SQFT = {
    sqft: 1,
    msqft: 1000,
    acre: 43560,
    sqyd: 9,
    sqm: 10.7639104167,
    ha: 107639.104167
  };

  const AREA_LABELS = {
    sqft: 'sq ft',
    msqft: '1,000 sq ft',
    acre: 'acres',
    sqyd: 'sq yd',
    sqm: 'sq m',
    ha: 'hectares'
  };

  const LENGTH_TO_FT = {
    ft: 1,
    yd: 3,
    in: 1 / 12,
    m: 3.280839895
  };

  const WEIGHT_TO_LBS = {
    lbs: 1,
    oz: 1 / 16,
    kg: 2.20462262185,
    g: 0.00220462262185,
    ton: 2000
  };

  const WEIGHT_LABELS = {
    lbs: 'lbs',
    oz: 'oz',
    kg: 'kg',
    g: 'g',
    ton: 'tons'
  };

  const LIQUID_TO_FLOZ = {
    floz: 1,
    cup: 8,
    pt: 16,
    qt: 32,
    gal: 128,
    mL: 0.0338140227,
    L: 33.8140227
  };

  const LIQUID_LABELS = {
    floz: 'fl oz',
    cup: 'cups',
    pt: 'pints',
    qt: 'quarts',
    gal: 'gallons',
    mL: 'mL',
    L: 'liters'
  };

  // Dry rate multipliers to convert a given rate into lbs / 1,000 sq ft
  const DRY_RATE_TO_LBS_PER_1000 = {
    lbs_1000: 1,
    oz_1000: 1 / 16,
    lbs_acre: 1000 / 43560,
    kg_100sqm: 2.20462262185 * (1000 / 1076.39104167),
    kg_ha: 2.20462262185 * (1000 / 107639.104167),
    g_sqm: 0.00220462262185 * (1000 / 10.7639104167)
  };

  const DRY_RATE_LABELS = {
    lbs_1000: 'lbs / 1,000 sq ft',
    oz_1000: 'oz / 1,000 sq ft',
    lbs_acre: 'lbs / acre',
    kg_100sqm: 'kg / 100 sq m',
    kg_ha: 'kg / hectare',
    g_sqm: 'g / sq m'
  };

  // Liquid rate multipliers to convert a given rate into fl oz / 1,000 sq ft
  const LIQUID_RATE_TO_FLOZ_PER_1000 = {
    floz_1000: 1,
    pt_acre: 16 * (1000 / 43560),
    qt_acre: 32 * (1000 / 43560),
    gal_acre: 128 * (1000 / 43560),
    mL_100sqm: 0.0338140227 * (1000 / 1076.39104167),
    L_ha: 33.8140227 * (1000 / 107639.104167)
  };

  const LIQUID_RATE_LABELS = {
    floz_1000: 'fl oz / 1,000 sq ft',
    pt_acre: 'pints / acre',
    qt_acre: 'quarts / acre',
    gal_acre: 'gal / acre',
    mL_100sqm: 'mL / 100 sq m',
    L_ha: 'L / hectare'
  };

  function toSqFt(value, unit) {
    const n = Number(value) || 0;
    return n * (AREA_TO_SQFT[unit] || 1);
  }

  function fromSqFt(sqft, unit) {
    return (Number(sqft) || 0) / (AREA_TO_SQFT[unit] || 1);
  }

  function lengthToFt(value, unit) {
    return (Number(value) || 0) * (LENGTH_TO_FT[unit] || 1);
  }

  function toLbs(value, unit) {
    return (Number(value) || 0) * (WEIGHT_TO_LBS[unit] || 1);
  }

  function fromLbs(lbs, unit) {
    return (Number(lbs) || 0) / (WEIGHT_TO_LBS[unit] || 1);
  }

  function toFlOz(value, unit) {
    return (Number(value) || 0) * (LIQUID_TO_FLOZ[unit] || 1);
  }

  function fromFlOz(floz, unit) {
    return (Number(floz) || 0) / (LIQUID_TO_FLOZ[unit] || 1);
  }

  function dryRateToLbsPer1000(value, rateUnit) {
    return (Number(value) || 0) * (DRY_RATE_TO_LBS_PER_1000[rateUnit] || 1);
  }

  function liquidRateToFlOzPer1000(value, rateUnit) {
    return (Number(value) || 0) * (LIQUID_RATE_TO_FLOZ_PER_1000[rateUnit] || 1);
  }

  function fmt(num, decimals) {
    const d = decimals === undefined ? 2 : decimals;
    if (!Number.isFinite(num)) return '0';
    return Number(num).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: d
    });
  }

  function money(num) {
    if (!Number.isFinite(num)) return '$0.00';
    return '$' + Number(num).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  global.TurfUnits = {
    AREA_TO_SQFT,
    AREA_LABELS,
    LENGTH_TO_FT,
    WEIGHT_TO_LBS,
    WEIGHT_LABELS,
    LIQUID_TO_FLOZ,
    LIQUID_LABELS,
    DRY_RATE_TO_LBS_PER_1000,
    DRY_RATE_LABELS,
    LIQUID_RATE_TO_FLOZ_PER_1000,
    LIQUID_RATE_LABELS,
    toSqFt,
    fromSqFt,
    lengthToFt,
    toLbs,
    fromLbs,
    toFlOz,
    fromFlOz,
    dryRateToLbsPer1000,
    liquidRateToFlOzPer1000,
    fmt,
    money
  };
})(window);
