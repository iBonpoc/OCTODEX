"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod2) => __copyProps(__defProp({}, "__esModule", { value: true }), mod2);

// ../mt/packages/estimating-engine/src/index.ts
var src_exports = {};
__export(src_exports, {
  AGING_BUCKETS: () => AGING_BUCKETS,
  ANCHORS: () => ANCHORS,
  CATALOG_MARKUP_MAX_BPS: () => CATALOG_MARKUP_MAX_BPS,
  CONTRACT_KINDS: () => CONTRACT_KINDS,
  D: () => D,
  DEFAULT_COMPANY_MATERIAL_MARKUP_BPS: () => DEFAULT_COMPANY_MATERIAL_MARKUP_BPS,
  DEFAULT_ELBOW_ANGLE: () => DEFAULT_ELBOW_ANGLE,
  DEFAULT_GUARD_KITS: () => DEFAULT_GUARD_KITS,
  DEFAULT_GUTTER_RULES: () => DEFAULT_GUTTER_RULES,
  DEFAULT_HANGER_BY_MOUNT: () => DEFAULT_HANGER_BY_MOUNT,
  DEFAULT_HANGER_KITS: () => DEFAULT_HANGER_KITS,
  DEFAULT_JOINTS: () => DEFAULT_JOINTS,
  DEFAULT_PO_TAX_PPM: () => DEFAULT_PO_TAX_PPM,
  DEFAULT_SIZING: () => DEFAULT_SIZING,
  DEFAULT_SPIKE_LENGTH_IN: () => DEFAULT_SPIKE_LENGTH_IN,
  DEFAULT_TAX: () => DEFAULT_TAX,
  DEFAULT_TAX_PPM: () => DEFAULT_TAX_PPM,
  DEFAULT_WALL_KITS: () => DEFAULT_WALL_KITS,
  DEFAULT_WALL_KIT_BY_WALL: () => DEFAULT_WALL_KIT_BY_WALL,
  DRAIN_ELBOWS: () => DRAIN_ELBOWS,
  DRAIN_OFFSET_IN: () => DRAIN_OFFSET_IN,
  DS_PIECE_IN: () => DS_PIECE_IN,
  DS_ROUND_STEPS_FT: () => DS_ROUND_STEPS_FT,
  ENGINE_VERSION: () => ENGINE_VERSION,
  FormulaError: () => FormulaError,
  GUARD_CHOICES: () => GUARD_CHOICES,
  GUTTER_MOUNTS: () => GUTTER_MOUNTS,
  GUTTER_PARTS_VERSION: () => GUTTER_PARTS_VERSION,
  GUTTER_SECTIONS: () => GUTTER_SECTIONS,
  KITS_BEFORE_17: () => KITS_BEFORE_17,
  LEADER_HEADS: () => LEADER_HEADS,
  LINE_GROUPS: () => LINE_GROUPS,
  PPM_MAX: () => PPM_MAX,
  RULES_BEFORE_17: () => RULES_BEFORE_17,
  RULES_BEFORE_18: () => RULES_BEFORE_18,
  RULES_BEFORE_19: () => RULES_BEFORE_19,
  SECTIONS_MAX: () => SECTIONS_MAX,
  SECTION_ID_MAX: () => SECTION_ID_MAX,
  SECTION_TITLE_MAX: () => SECTION_TITLE_MAX,
  SPIKE_LENGTHS: () => SPIKE_LENGTHS,
  ValidationError: () => ValidationError,
  WHY_RULES: () => WHY_RULES,
  WOOD_SCREW: () => WOOD_SCREW,
  WOOD_SCREWS: () => WOOD_SCREWS,
  acceptPayment: () => acceptPayment,
  activeLines: () => activeLines,
  agingBucket: () => agingBucket,
  approveChangeOrder: () => approveChangeOrder,
  approveChangeOrderCredit: () => approveChangeOrderCredit,
  autoApplyOrder: () => autoApplyOrder,
  bendOf: () => bendOf,
  bps: () => bps,
  bpsFromPpm: () => bpsFromPpm,
  canIssue: () => canIssue,
  catalogCost: () => catalogCost,
  catalogMarkupFor: () => catalogMarkupFor,
  catalogPrice: () => catalogPrice,
  categoryTotals: () => categoryTotals,
  ceilTo: () => ceilTo,
  centsToDecimal: () => centsToDecimal,
  centsToMillicents: () => centsToMillicents,
  changeOrderFloorCents: () => changeOrderFloorCents,
  changeOrderInvoiceDue: () => changeOrderInvoiceDue,
  changeOrderTotals: () => changeOrderTotals,
  clientMoney: () => clientMoney,
  computeAllOptional: () => computeAllOptional,
  computeCustomOption: () => computeCustomOption,
  computeDeposit: () => computeDeposit,
  computeGutterParts: () => computeGutterParts,
  computeOption: () => computeOption,
  contractStatement: () => contractStatement,
  costAtTax: () => costAtTax,
  costUnknown: () => costUnknown,
  costWithoutTax: () => costWithoutTax,
  costWithoutTaxMillicents: () => costWithoutTaxMillicents,
  countedSections: () => countedSections,
  creditApplyLimit: () => creditApplyLimit,
  creditNoteRemaining: () => creditNoteRemaining,
  creditNoteStatement: () => creditNoteStatement,
  creditNoteTaxCents: () => creditNoteTaxCents,
  creditRefundLimit: () => creditRefundLimit,
  dec: () => dec,
  defaultElbowsFor: () => defaultElbowsFor,
  defaultHangerKit: () => defaultHangerKit,
  defaultOffsetsFor: () => defaultOffsetsFor,
  depositAmount: () => depositAmount,
  depositSettingFromRule: () => depositSettingFromRule,
  depositTaxPart: () => depositTaxPart,
  discountBps: () => discountBps,
  downspoutLengthIn: () => downspoutLengthIn,
  downspoutNeedIn: () => downspoutNeedIn,
  downspoutOrderIn: () => downspoutOrderIn,
  downspoutSticks: () => downspoutSticks,
  dsKindSticks: () => dsKindSticks,
  dsRoundedIn: () => dsRoundedIn,
  dsStoriesDown: () => dsStoriesDown,
  dsStoryOf: () => dsStoryOf,
  effectiveMarkupBps: () => effectiveMarkupBps,
  evalFormula: () => evalFormula,
  evaluate: () => evaluate,
  exactUnitCost: () => exactUnitCost,
  fieldBendOf: () => fieldBendOf,
  fieldElbowsOf: () => fieldElbowsOf,
  fmtUsd: () => fmtUsd,
  gutterPreview: () => gutterPreview,
  invoiceOwes: () => invoiceOwes,
  invoiceTaxShare: () => invoiceTaxShare,
  invoicedCents: () => invoicedCents,
  invoicesOwe: () => invoicesOwe,
  isSubsection: () => isSubsection,
  jobContractCents: () => jobContractCents,
  jobContractTaxCents: () => jobContractTaxCents,
  jobLineQty: () => jobLineQty,
  jobLinesBelowInvoiced: () => jobLinesBelowInvoiced,
  jobLinesTotals: () => jobLinesTotals,
  keptBack: () => keptBack,
  knownMetal: () => knownMetal,
  lineCost: () => lineCost,
  lineFigures: () => lineFigures,
  lineProfit: () => lineProfit,
  lineTotal: () => lineTotal,
  marginPctOf: () => marginPctOf,
  markupBpsForPrice: () => markupBpsForPrice,
  metalOf: () => metalOf,
  millicentsToCents: () => millicentsToCents,
  nextInvoiceDeduct: () => nextInvoiceDeduct,
  optionProfit: () => optionProfit,
  orderCostCents: () => orderCostCents,
  orderNeed: () => orderNeed,
  outletSplashRun: () => outletSplashRun,
  owedByClient: () => owedByClient,
  packCostCents: () => packCostCents,
  packsToUnits: () => packsToUnits,
  parse: () => parse,
  parseMoneyToCents: () => parseMoneyToCents,
  parsePctToBps: () => parsePctToBps,
  parsePctToPpm: () => parsePctToPpm,
  parseQty: () => parseQty,
  partChange: () => partChange,
  partsCost: () => partsCost,
  pitchFactor: () => pitchFactor,
  poTotals: () => poTotals,
  ppm: () => ppm,
  ppmOk: () => ppmOk,
  ppmToPctText: () => ppmToPctText,
  pretaxFromInclusive: () => pretaxFromInclusive,
  priceGap: () => priceGap,
  progressAmount: () => progressAmount,
  progressShare: () => progressShare,
  purchasePacks: () => purchasePacks,
  purchaseQty: () => purchaseQty,
  purchaseTax: () => purchaseTax,
  refundAllocation: () => refundAllocation,
  resolveGutterRules: () => resolveGutterRules,
  roundCents: () => roundCents,
  salesFunnel: () => salesFunnel,
  sectionIdOk: () => sectionIdOk,
  sectionSubtotals: () => sectionSubtotals,
  signedChangeTotals: () => signedChangeTotals,
  sizeGutterRun: () => sizeGutterRun,
  sumCents: () => sumCents,
  sumQty: () => sumQty,
  taxModeFor: () => taxModeFor,
  taxRatePpm: () => taxRatePpm,
  taxWithRatePpm: () => taxWithRatePpm,
  totalsBy: () => totalsBy,
  typedHeightIn: () => typedHeightIn,
  unitCostDec: () => unitCostDec,
  visitParts: () => visitParts,
  wholeFt: () => wholeFt,
  wholePct: () => wholePct
});
module.exports = __toCommonJS(src_exports);

// ../../../../../../home/user/OCTODEX/packages/estimating-engine/node_modules/decimal.js/decimal.mjs
var EXP_LIMIT = 9e15;
var MAX_DIGITS = 1e9;
var NUMERALS = "0123456789abcdef";
var LN10 = "2.3025850929940456840179914546843642076011014886287729760333279009675726096773524802359972050895982983419677840422862486334095254650828067566662873690987816894829072083255546808437998948262331985283935053089653777326288461633662222876982198867465436674744042432743651550489343149393914796194044002221051017141748003688084012647080685567743216228355220114804663715659121373450747856947683463616792101806445070648000277502684916746550586856935673420670581136429224554405758925724208241314695689016758940256776311356919292033376587141660230105703089634572075440370847469940168269282808481184289314848524948644871927809676271275775397027668605952496716674183485704422507197965004714951050492214776567636938662976979522110718264549734772662425709429322582798502585509785265383207606726317164309505995087807523710333101197857547331541421808427543863591778117054309827482385045648019095610299291824318237525357709750539565187697510374970888692180205189339507238539205144634197265287286965110862571492198849978748873771345686209167058";
var PI = "3.1415926535897932384626433832795028841971693993751058209749445923078164062862089986280348253421170679821480865132823066470938446095505822317253594081284811174502841027019385211055596446229489549303819644288109756659334461284756482337867831652712019091456485669234603486104543266482133936072602491412737245870066063155881748815209209628292540917153643678925903600113305305488204665213841469519415116094330572703657595919530921861173819326117931051185480744623799627495673518857527248912279381830119491298336733624406566430860213949463952247371907021798609437027705392171762931767523846748184676694051320005681271452635608277857713427577896091736371787214684409012249534301465495853710507922796892589235420199561121290219608640344181598136297747713099605187072113499999983729780499510597317328160963185950244594553469083026425223082533446850352619311881710100031378387528865875332083814206171776691473035982534904287554687311595628638823537875937519577818577805321712268066130019278766111959092164201989380952572010654858632789";
var DEFAULTS = {
  // These values must be integers within the stated ranges (inclusive).
  // Most of these values can be changed at run-time using the `Decimal.config` method.
  // The maximum number of significant digits of the result of a calculation or base conversion.
  // E.g. `Decimal.config({ precision: 20 });`
  precision: 20,
  // 1 to MAX_DIGITS
  // The rounding mode used when rounding to `precision`.
  //
  // ROUND_UP         0 Away from zero.
  // ROUND_DOWN       1 Towards zero.
  // ROUND_CEIL       2 Towards +Infinity.
  // ROUND_FLOOR      3 Towards -Infinity.
  // ROUND_HALF_UP    4 Towards nearest neighbour. If equidistant, up.
  // ROUND_HALF_DOWN  5 Towards nearest neighbour. If equidistant, down.
  // ROUND_HALF_EVEN  6 Towards nearest neighbour. If equidistant, towards even neighbour.
  // ROUND_HALF_CEIL  7 Towards nearest neighbour. If equidistant, towards +Infinity.
  // ROUND_HALF_FLOOR 8 Towards nearest neighbour. If equidistant, towards -Infinity.
  //
  // E.g.
  // `Decimal.rounding = 4;`
  // `Decimal.rounding = Decimal.ROUND_HALF_UP;`
  rounding: 4,
  // 0 to 8
  // The modulo mode used when calculating the modulus: a mod n.
  // The quotient (q = a / n) is calculated according to the corresponding rounding mode.
  // The remainder (r) is calculated as: r = a - n * q.
  //
  // UP         0 The remainder is positive if the dividend is negative, else is negative.
  // DOWN       1 The remainder has the same sign as the dividend (JavaScript %).
  // FLOOR      3 The remainder has the same sign as the divisor (Python %).
  // HALF_EVEN  6 The IEEE 754 remainder function.
  // EUCLID     9 Euclidian division. q = sign(n) * floor(a / abs(n)). Always positive.
  //
  // Truncated division (1), floored division (3), the IEEE 754 remainder (6), and Euclidian
  // division (9) are commonly used for the modulus operation. The other rounding modes can also
  // be used, but they may not give useful results.
  modulo: 1,
  // 0 to 9
  // The exponent value at and beneath which `toString` returns exponential notation.
  // JavaScript numbers: -7
  toExpNeg: -7,
  // 0 to -EXP_LIMIT
  // The exponent value at and above which `toString` returns exponential notation.
  // JavaScript numbers: 21
  toExpPos: 21,
  // 0 to EXP_LIMIT
  // The minimum exponent value, beneath which underflow to zero occurs.
  // JavaScript numbers: -324  (5e-324)
  minE: -EXP_LIMIT,
  // -1 to -EXP_LIMIT
  // The maximum exponent value, above which overflow to Infinity occurs.
  // JavaScript numbers: 308  (1.7976931348623157e+308)
  maxE: EXP_LIMIT,
  // 1 to EXP_LIMIT
  // Whether to use cryptographically-secure random number generation, if available.
  crypto: false
  // true/false
};
var inexact;
var quadrant;
var external = true;
var decimalError = "[DecimalError] ";
var invalidArgument = decimalError + "Invalid argument: ";
var precisionLimitExceeded = decimalError + "Precision limit exceeded";
var cryptoUnavailable = decimalError + "crypto unavailable";
var tag = "[object Decimal]";
var mathfloor = Math.floor;
var mathpow = Math.pow;
var isBinary = /^0b([01]+(\.[01]*)?|\.[01]+)(p[+-]?\d+)?$/i;
var isHex = /^0x([0-9a-f]+(\.[0-9a-f]*)?|\.[0-9a-f]+)(p[+-]?\d+)?$/i;
var isOctal = /^0o([0-7]+(\.[0-7]*)?|\.[0-7]+)(p[+-]?\d+)?$/i;
var isDecimal = /^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
var BASE = 1e7;
var LOG_BASE = 7;
var MAX_SAFE_INTEGER = 9007199254740991;
var LN10_PRECISION = LN10.length - 1;
var PI_PRECISION = PI.length - 1;
var P = { toStringTag: tag };
P.absoluteValue = P.abs = function() {
  var x = new this.constructor(this);
  if (x.s < 0) x.s = 1;
  return finalise(x);
};
P.ceil = function() {
  return finalise(new this.constructor(this), this.e + 1, 2);
};
P.clampedTo = P.clamp = function(min2, max2) {
  var k, x = this, Ctor = x.constructor;
  min2 = new Ctor(min2);
  max2 = new Ctor(max2);
  if (!min2.s || !max2.s) return new Ctor(NaN);
  if (min2.gt(max2)) throw Error(invalidArgument + max2);
  k = x.cmp(min2);
  return k < 0 ? min2 : x.cmp(max2) > 0 ? max2 : new Ctor(x);
};
P.comparedTo = P.cmp = function(y) {
  var i, j, xdL, ydL, x = this, xd = x.d, yd = (y = new x.constructor(y)).d, xs = x.s, ys = y.s;
  if (!xd || !yd) {
    return !xs || !ys ? NaN : xs !== ys ? xs : xd === yd ? 0 : !xd ^ xs < 0 ? 1 : -1;
  }
  if (!xd[0] || !yd[0]) return xd[0] ? xs : yd[0] ? -ys : 0;
  if (xs !== ys) return xs;
  if (x.e !== y.e) return x.e > y.e ^ xs < 0 ? 1 : -1;
  xdL = xd.length;
  ydL = yd.length;
  for (i = 0, j = xdL < ydL ? xdL : ydL; i < j; ++i) {
    if (xd[i] !== yd[i]) return xd[i] > yd[i] ^ xs < 0 ? 1 : -1;
  }
  return xdL === ydL ? 0 : xdL > ydL ^ xs < 0 ? 1 : -1;
};
P.cosine = P.cos = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (!x.d) return new Ctor(NaN);
  if (!x.d[0]) return new Ctor(1);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + Math.max(x.e, x.sd()) + LOG_BASE;
  Ctor.rounding = 1;
  x = cosine(Ctor, toLessThanHalfPi(Ctor, x));
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return finalise(quadrant == 2 || quadrant == 3 ? x.neg() : x, pr, rm, true);
};
P.cubeRoot = P.cbrt = function() {
  var e, m, n, r, rep, s, sd, t, t3, t3plusx, x = this, Ctor = x.constructor;
  if (!x.isFinite() || x.isZero()) return new Ctor(x);
  external = false;
  s = x.s * mathpow(x.s * x, 1 / 3);
  if (!s || Math.abs(s) == 1 / 0) {
    n = digitsToString(x.d);
    e = x.e;
    if (s = (e - n.length + 1) % 3) n += s == 1 || s == -2 ? "0" : "00";
    s = mathpow(n, 1 / 3);
    e = mathfloor((e + 1) / 3) - (e % 3 == (e < 0 ? -1 : 2));
    if (s == 1 / 0) {
      n = "5e" + e;
    } else {
      n = s.toExponential();
      n = n.slice(0, n.indexOf("e") + 1) + e;
    }
    r = new Ctor(n);
    r.s = x.s;
  } else {
    r = new Ctor(s.toString());
  }
  sd = (e = Ctor.precision) + 3;
  for (; ; ) {
    t = r;
    t3 = t.times(t).times(t);
    t3plusx = t3.plus(x);
    r = divide(t3plusx.plus(x).times(t), t3plusx.plus(t3), sd + 2, 1);
    if (digitsToString(t.d).slice(0, sd) === (n = digitsToString(r.d)).slice(0, sd)) {
      n = n.slice(sd - 3, sd + 1);
      if (n == "9999" || !rep && n == "4999") {
        if (!rep) {
          finalise(t, e + 1, 0);
          if (t.times(t).times(t).eq(x)) {
            r = t;
            break;
          }
        }
        sd += 4;
        rep = 1;
      } else {
        if (!+n || !+n.slice(1) && n.charAt(0) == "5") {
          finalise(r, e + 1, 1);
          m = !r.times(r).times(r).eq(x);
        }
        break;
      }
    }
  }
  external = true;
  return finalise(r, e, Ctor.rounding, m);
};
P.decimalPlaces = P.dp = function() {
  var w, d = this.d, n = NaN;
  if (d) {
    w = d.length - 1;
    n = (w - mathfloor(this.e / LOG_BASE)) * LOG_BASE;
    w = d[w];
    if (w) for (; w % 10 == 0; w /= 10) n--;
    if (n < 0) n = 0;
  }
  return n;
};
P.dividedBy = P.div = function(y) {
  return divide(this, new this.constructor(y));
};
P.dividedToIntegerBy = P.divToInt = function(y) {
  var x = this, Ctor = x.constructor;
  return finalise(divide(x, new Ctor(y), 0, 1, 1), Ctor.precision, Ctor.rounding);
};
P.equals = P.eq = function(y) {
  return this.cmp(y) === 0;
};
P.floor = function() {
  return finalise(new this.constructor(this), this.e + 1, 3);
};
P.greaterThan = P.gt = function(y) {
  return this.cmp(y) > 0;
};
P.greaterThanOrEqualTo = P.gte = function(y) {
  var k = this.cmp(y);
  return k == 1 || k === 0;
};
P.hyperbolicCosine = P.cosh = function() {
  var k, n, pr, rm, len, x = this, Ctor = x.constructor, one = new Ctor(1);
  if (!x.isFinite()) return new Ctor(x.s ? 1 / 0 : NaN);
  if (x.isZero()) return one;
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + Math.max(x.e, x.sd()) + 4;
  Ctor.rounding = 1;
  len = x.d.length;
  if (len < 32) {
    k = Math.ceil(len / 3);
    n = (1 / tinyPow(4, k)).toString();
  } else {
    k = 16;
    n = "2.3283064365386962890625e-10";
  }
  x = taylorSeries(Ctor, 1, x.times(n), new Ctor(1), true);
  var cosh2_x, i = k, d8 = new Ctor(8);
  for (; i--; ) {
    cosh2_x = x.times(x);
    x = one.minus(cosh2_x.times(d8.minus(cosh2_x.times(d8))));
  }
  return finalise(x, Ctor.precision = pr, Ctor.rounding = rm, true);
};
P.hyperbolicSine = P.sinh = function() {
  var k, pr, rm, len, x = this, Ctor = x.constructor;
  if (!x.isFinite() || x.isZero()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + Math.max(x.e, x.sd()) + 4;
  Ctor.rounding = 1;
  len = x.d.length;
  if (len < 3) {
    x = taylorSeries(Ctor, 2, x, x, true);
  } else {
    k = 1.4 * Math.sqrt(len);
    k = k > 16 ? 16 : k | 0;
    x = x.times(1 / tinyPow(5, k));
    x = taylorSeries(Ctor, 2, x, x, true);
    var sinh2_x, d5 = new Ctor(5), d16 = new Ctor(16), d20 = new Ctor(20);
    for (; k--; ) {
      sinh2_x = x.times(x);
      x = x.times(d5.plus(sinh2_x.times(d16.times(sinh2_x).plus(d20))));
    }
  }
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return finalise(x, pr, rm, true);
};
P.hyperbolicTangent = P.tanh = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (!x.isFinite()) return new Ctor(x.s);
  if (x.isZero()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + 7;
  Ctor.rounding = 1;
  return divide(x.sinh(), x.cosh(), Ctor.precision = pr, Ctor.rounding = rm);
};
P.inverseCosine = P.acos = function() {
  var halfPi, x = this, Ctor = x.constructor, k = x.abs().cmp(1), pr = Ctor.precision, rm = Ctor.rounding;
  if (k !== -1) {
    return k === 0 ? x.isNeg() ? getPi(Ctor, pr, rm) : new Ctor(0) : new Ctor(NaN);
  }
  if (x.isZero()) return getPi(Ctor, pr + 4, rm).times(0.5);
  Ctor.precision = pr + 6;
  Ctor.rounding = 1;
  x = x.asin();
  halfPi = getPi(Ctor, pr + 4, rm).times(0.5);
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return halfPi.minus(x);
};
P.inverseHyperbolicCosine = P.acosh = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (x.lte(1)) return new Ctor(x.eq(1) ? 0 : NaN);
  if (!x.isFinite()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + Math.max(Math.abs(x.e), x.sd()) + 4;
  Ctor.rounding = 1;
  external = false;
  x = x.times(x).minus(1).sqrt().plus(x);
  external = true;
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return x.ln();
};
P.inverseHyperbolicSine = P.asinh = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (!x.isFinite() || x.isZero()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + 2 * Math.max(Math.abs(x.e), x.sd()) + 6;
  Ctor.rounding = 1;
  external = false;
  x = x.times(x).plus(1).sqrt().plus(x);
  external = true;
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return x.ln();
};
P.inverseHyperbolicTangent = P.atanh = function() {
  var pr, rm, wpr, xsd, x = this, Ctor = x.constructor;
  if (!x.isFinite()) return new Ctor(NaN);
  if (x.e >= 0) return new Ctor(x.abs().eq(1) ? x.s / 0 : x.isZero() ? x : NaN);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  xsd = x.sd();
  if (Math.max(xsd, pr) < 2 * -x.e - 1) return finalise(new Ctor(x), pr, rm, true);
  Ctor.precision = wpr = xsd - x.e;
  x = divide(x.plus(1), new Ctor(1).minus(x), wpr + pr, 1);
  Ctor.precision = pr + 4;
  Ctor.rounding = 1;
  x = x.ln();
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return x.times(0.5);
};
P.inverseSine = P.asin = function() {
  var halfPi, k, pr, rm, x = this, Ctor = x.constructor;
  if (x.isZero()) return new Ctor(x);
  k = x.abs().cmp(1);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  if (k !== -1) {
    if (k === 0) {
      halfPi = getPi(Ctor, pr + 4, rm).times(0.5);
      halfPi.s = x.s;
      return halfPi;
    }
    return new Ctor(NaN);
  }
  Ctor.precision = pr + 6;
  Ctor.rounding = 1;
  x = x.div(new Ctor(1).minus(x.times(x)).sqrt().plus(1)).atan();
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return x.times(2);
};
P.inverseTangent = P.atan = function() {
  var i, j, k, n, px, t, r, wpr, x2, x = this, Ctor = x.constructor, pr = Ctor.precision, rm = Ctor.rounding;
  if (!x.isFinite()) {
    if (!x.s) return new Ctor(NaN);
    if (pr + 4 <= PI_PRECISION) {
      r = getPi(Ctor, pr + 4, rm).times(0.5);
      r.s = x.s;
      return r;
    }
  } else if (x.isZero()) {
    return new Ctor(x);
  } else if (x.abs().eq(1) && pr + 4 <= PI_PRECISION) {
    r = getPi(Ctor, pr + 4, rm).times(0.25);
    r.s = x.s;
    return r;
  }
  Ctor.precision = wpr = pr + 10;
  Ctor.rounding = 1;
  k = Math.min(28, wpr / LOG_BASE + 2 | 0);
  for (i = k; i; --i) x = x.div(x.times(x).plus(1).sqrt().plus(1));
  external = false;
  j = Math.ceil(wpr / LOG_BASE);
  n = 1;
  x2 = x.times(x);
  r = new Ctor(x);
  px = x;
  for (; i !== -1; ) {
    px = px.times(x2);
    t = r.minus(px.div(n += 2));
    px = px.times(x2);
    r = t.plus(px.div(n += 2));
    if (r.d[j] !== void 0) for (i = j; r.d[i] === t.d[i] && i--; ) ;
  }
  if (k) r = r.times(2 << k - 1);
  external = true;
  return finalise(r, Ctor.precision = pr, Ctor.rounding = rm, true);
};
P.isFinite = function() {
  return !!this.d;
};
P.isInteger = P.isInt = function() {
  return !!this.d && mathfloor(this.e / LOG_BASE) > this.d.length - 2;
};
P.isNaN = function() {
  return !this.s;
};
P.isNegative = P.isNeg = function() {
  return this.s < 0;
};
P.isPositive = P.isPos = function() {
  return this.s > 0;
};
P.isZero = function() {
  return !!this.d && this.d[0] === 0;
};
P.lessThan = P.lt = function(y) {
  return this.cmp(y) < 0;
};
P.lessThanOrEqualTo = P.lte = function(y) {
  return this.cmp(y) < 1;
};
P.logarithm = P.log = function(base) {
  var isBase10, d, denominator, k, inf, num, sd, r, arg = this, Ctor = arg.constructor, pr = Ctor.precision, rm = Ctor.rounding, guard = 5;
  if (base == null) {
    base = new Ctor(10);
    isBase10 = true;
  } else {
    base = new Ctor(base);
    d = base.d;
    if (base.s < 0 || !d || !d[0] || base.eq(1)) return new Ctor(NaN);
    isBase10 = base.eq(10);
  }
  d = arg.d;
  if (arg.s < 0 || !d || !d[0] || arg.eq(1)) {
    return new Ctor(d && !d[0] ? -1 / 0 : arg.s != 1 ? NaN : d ? 0 : 1 / 0);
  }
  if (isBase10) {
    if (d.length > 1) {
      inf = true;
    } else {
      for (k = d[0]; k % 10 === 0; ) k /= 10;
      inf = k !== 1;
    }
  }
  external = false;
  sd = pr + guard;
  num = naturalLogarithm(arg, sd);
  denominator = isBase10 ? getLn10(Ctor, sd + 10) : naturalLogarithm(base, sd);
  r = divide(num, denominator, sd, 1);
  if (checkRoundingDigits(r.d, k = pr, rm)) {
    do {
      sd += 10;
      num = naturalLogarithm(arg, sd);
      denominator = isBase10 ? getLn10(Ctor, sd + 10) : naturalLogarithm(base, sd);
      r = divide(num, denominator, sd, 1);
      if (!inf) {
        if (+digitsToString(r.d).slice(k + 1, k + 15) + 1 == 1e14) {
          r = finalise(r, pr + 1, 0);
        }
        break;
      }
    } while (checkRoundingDigits(r.d, k += 10, rm));
  }
  external = true;
  return finalise(r, pr, rm);
};
P.minus = P.sub = function(y) {
  var d, e, i, j, k, len, pr, rm, xd, xe, xLTy, yd, x = this, Ctor = x.constructor;
  y = new Ctor(y);
  if (!x.d || !y.d) {
    if (!x.s || !y.s) y = new Ctor(NaN);
    else if (x.d) y.s = -y.s;
    else y = new Ctor(y.d || x.s !== y.s ? x : NaN);
    return y;
  }
  if (x.s != y.s) {
    y.s = -y.s;
    return x.plus(y);
  }
  xd = x.d;
  yd = y.d;
  pr = Ctor.precision;
  rm = Ctor.rounding;
  if (!xd[0] || !yd[0]) {
    if (yd[0]) y.s = -y.s;
    else if (xd[0]) y = new Ctor(x);
    else return new Ctor(rm === 3 ? -0 : 0);
    return external ? finalise(y, pr, rm) : y;
  }
  e = mathfloor(y.e / LOG_BASE);
  xe = mathfloor(x.e / LOG_BASE);
  xd = xd.slice();
  k = xe - e;
  if (k) {
    xLTy = k < 0;
    if (xLTy) {
      d = xd;
      k = -k;
      len = yd.length;
    } else {
      d = yd;
      e = xe;
      len = xd.length;
    }
    i = Math.max(Math.ceil(pr / LOG_BASE), len) + 2;
    if (k > i) {
      k = i;
      d.length = 1;
    }
    d.reverse();
    for (i = k; i--; ) d.push(0);
    d.reverse();
  } else {
    i = xd.length;
    len = yd.length;
    xLTy = i < len;
    if (xLTy) len = i;
    for (i = 0; i < len; i++) {
      if (xd[i] != yd[i]) {
        xLTy = xd[i] < yd[i];
        break;
      }
    }
    k = 0;
  }
  if (xLTy) {
    d = xd;
    xd = yd;
    yd = d;
    y.s = -y.s;
  }
  len = xd.length;
  for (i = yd.length - len; i > 0; --i) xd[len++] = 0;
  for (i = yd.length; i > k; ) {
    if (xd[--i] < yd[i]) {
      for (j = i; j && xd[--j] === 0; ) xd[j] = BASE - 1;
      --xd[j];
      xd[i] += BASE;
    }
    xd[i] -= yd[i];
  }
  for (; xd[--len] === 0; ) xd.pop();
  for (; xd[0] === 0; xd.shift()) --e;
  if (!xd[0]) return new Ctor(rm === 3 ? -0 : 0);
  y.d = xd;
  y.e = getBase10Exponent(xd, e);
  return external ? finalise(y, pr, rm) : y;
};
P.modulo = P.mod = function(y) {
  var q, x = this, Ctor = x.constructor;
  y = new Ctor(y);
  if (!x.d || !y.s || y.d && !y.d[0]) return new Ctor(NaN);
  if (!y.d || x.d && !x.d[0]) {
    return finalise(new Ctor(x), Ctor.precision, Ctor.rounding);
  }
  external = false;
  if (Ctor.modulo == 9) {
    q = divide(x, y.abs(), 0, 3, 1);
    q.s *= y.s;
  } else {
    q = divide(x, y, 0, Ctor.modulo, 1);
  }
  q = q.times(y);
  external = true;
  return x.minus(q);
};
P.naturalExponential = P.exp = function() {
  return naturalExponential(this);
};
P.naturalLogarithm = P.ln = function() {
  return naturalLogarithm(this);
};
P.negated = P.neg = function() {
  var x = new this.constructor(this);
  x.s = -x.s;
  return finalise(x);
};
P.plus = P.add = function(y) {
  var carry, d, e, i, k, len, pr, rm, xd, yd, x = this, Ctor = x.constructor;
  y = new Ctor(y);
  if (!x.d || !y.d) {
    if (!x.s || !y.s) y = new Ctor(NaN);
    else if (!x.d) y = new Ctor(y.d || x.s === y.s ? x : NaN);
    return y;
  }
  if (x.s != y.s) {
    y.s = -y.s;
    return x.minus(y);
  }
  xd = x.d;
  yd = y.d;
  pr = Ctor.precision;
  rm = Ctor.rounding;
  if (!xd[0] || !yd[0]) {
    if (!yd[0]) y = new Ctor(x);
    return external ? finalise(y, pr, rm) : y;
  }
  k = mathfloor(x.e / LOG_BASE);
  e = mathfloor(y.e / LOG_BASE);
  xd = xd.slice();
  i = k - e;
  if (i) {
    if (i < 0) {
      d = xd;
      i = -i;
      len = yd.length;
    } else {
      d = yd;
      e = k;
      len = xd.length;
    }
    k = Math.ceil(pr / LOG_BASE);
    len = k > len ? k + 1 : len + 1;
    if (i > len) {
      i = len;
      d.length = 1;
    }
    d.reverse();
    for (; i--; ) d.push(0);
    d.reverse();
  }
  len = xd.length;
  i = yd.length;
  if (len - i < 0) {
    i = len;
    d = yd;
    yd = xd;
    xd = d;
  }
  for (carry = 0; i; ) {
    carry = (xd[--i] = xd[i] + yd[i] + carry) / BASE | 0;
    xd[i] %= BASE;
  }
  if (carry) {
    xd.unshift(carry);
    ++e;
  }
  for (len = xd.length; xd[--len] == 0; ) xd.pop();
  y.d = xd;
  y.e = getBase10Exponent(xd, e);
  return external ? finalise(y, pr, rm) : y;
};
P.precision = P.sd = function(z) {
  var k, x = this;
  if (z !== void 0 && z !== !!z && z !== 1 && z !== 0) throw Error(invalidArgument + z);
  if (x.d) {
    k = getPrecision(x.d);
    if (z && x.e + 1 > k) k = x.e + 1;
  } else {
    k = NaN;
  }
  return k;
};
P.round = function() {
  var x = this, Ctor = x.constructor;
  return finalise(new Ctor(x), x.e + 1, Ctor.rounding);
};
P.sine = P.sin = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (!x.isFinite()) return new Ctor(NaN);
  if (x.isZero()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + Math.max(x.e, x.sd()) + LOG_BASE;
  Ctor.rounding = 1;
  x = sine(Ctor, toLessThanHalfPi(Ctor, x));
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return finalise(quadrant > 2 ? x.neg() : x, pr, rm, true);
};
P.squareRoot = P.sqrt = function() {
  var m, n, sd, r, rep, t, x = this, d = x.d, e = x.e, s = x.s, Ctor = x.constructor;
  if (s !== 1 || !d || !d[0]) {
    return new Ctor(!s || s < 0 && (!d || d[0]) ? NaN : d ? x : 1 / 0);
  }
  external = false;
  s = Math.sqrt(+x);
  if (s == 0 || s == 1 / 0) {
    n = digitsToString(d);
    if ((n.length + e) % 2 == 0) n += "0";
    s = Math.sqrt(n);
    e = mathfloor((e + 1) / 2) - (e < 0 || e % 2);
    if (s == 1 / 0) {
      n = "5e" + e;
    } else {
      n = s.toExponential();
      n = n.slice(0, n.indexOf("e") + 1) + e;
    }
    r = new Ctor(n);
  } else {
    r = new Ctor(s.toString());
  }
  sd = (e = Ctor.precision) + 3;
  for (; ; ) {
    t = r;
    r = t.plus(divide(x, t, sd + 2, 1)).times(0.5);
    if (digitsToString(t.d).slice(0, sd) === (n = digitsToString(r.d)).slice(0, sd)) {
      n = n.slice(sd - 3, sd + 1);
      if (n == "9999" || !rep && n == "4999") {
        if (!rep) {
          finalise(t, e + 1, 0);
          if (t.times(t).eq(x)) {
            r = t;
            break;
          }
        }
        sd += 4;
        rep = 1;
      } else {
        if (!+n || !+n.slice(1) && n.charAt(0) == "5") {
          finalise(r, e + 1, 1);
          m = !r.times(r).eq(x);
        }
        break;
      }
    }
  }
  external = true;
  return finalise(r, e, Ctor.rounding, m);
};
P.tangent = P.tan = function() {
  var pr, rm, x = this, Ctor = x.constructor;
  if (!x.isFinite()) return new Ctor(NaN);
  if (x.isZero()) return new Ctor(x);
  pr = Ctor.precision;
  rm = Ctor.rounding;
  Ctor.precision = pr + 10;
  Ctor.rounding = 1;
  x = x.sin();
  x.s = 1;
  x = divide(x, new Ctor(1).minus(x.times(x)).sqrt(), pr + 10, 0);
  Ctor.precision = pr;
  Ctor.rounding = rm;
  return finalise(quadrant == 2 || quadrant == 4 ? x.neg() : x, pr, rm, true);
};
P.times = P.mul = function(y) {
  var carry, e, i, k, r, rL, t, xdL, ydL, x = this, Ctor = x.constructor, xd = x.d, yd = (y = new Ctor(y)).d;
  y.s *= x.s;
  if (!xd || !xd[0] || !yd || !yd[0]) {
    return new Ctor(!y.s || xd && !xd[0] && !yd || yd && !yd[0] && !xd ? NaN : !xd || !yd ? y.s / 0 : y.s * 0);
  }
  e = mathfloor(x.e / LOG_BASE) + mathfloor(y.e / LOG_BASE);
  xdL = xd.length;
  ydL = yd.length;
  if (xdL < ydL) {
    r = xd;
    xd = yd;
    yd = r;
    rL = xdL;
    xdL = ydL;
    ydL = rL;
  }
  r = [];
  rL = xdL + ydL;
  for (i = rL; i--; ) r.push(0);
  for (i = ydL; --i >= 0; ) {
    carry = 0;
    for (k = xdL + i; k > i; ) {
      t = r[k] + yd[i] * xd[k - i - 1] + carry;
      r[k--] = t % BASE | 0;
      carry = t / BASE | 0;
    }
    r[k] = (r[k] + carry) % BASE | 0;
  }
  for (; !r[--rL]; ) r.pop();
  if (carry) ++e;
  else r.shift();
  y.d = r;
  y.e = getBase10Exponent(r, e);
  return external ? finalise(y, Ctor.precision, Ctor.rounding) : y;
};
P.toBinary = function(sd, rm) {
  return toStringBinary(this, 2, sd, rm);
};
P.toDecimalPlaces = P.toDP = function(dp, rm) {
  var x = this, Ctor = x.constructor;
  x = new Ctor(x);
  if (dp === void 0) return x;
  checkInt32(dp, 0, MAX_DIGITS);
  if (rm === void 0) rm = Ctor.rounding;
  else checkInt32(rm, 0, 8);
  return finalise(x, dp + x.e + 1, rm);
};
P.toExponential = function(dp, rm) {
  var str, x = this, Ctor = x.constructor;
  if (dp === void 0) {
    str = finiteToString(x, true);
  } else {
    checkInt32(dp, 0, MAX_DIGITS);
    if (rm === void 0) rm = Ctor.rounding;
    else checkInt32(rm, 0, 8);
    x = finalise(new Ctor(x), dp + 1, rm);
    str = finiteToString(x, true, dp + 1);
  }
  return x.isNeg() && !x.isZero() ? "-" + str : str;
};
P.toFixed = function(dp, rm) {
  var str, y, x = this, Ctor = x.constructor;
  if (dp === void 0) {
    str = finiteToString(x);
  } else {
    checkInt32(dp, 0, MAX_DIGITS);
    if (rm === void 0) rm = Ctor.rounding;
    else checkInt32(rm, 0, 8);
    y = finalise(new Ctor(x), dp + x.e + 1, rm);
    str = finiteToString(y, false, dp + y.e + 1);
  }
  return x.isNeg() && !x.isZero() ? "-" + str : str;
};
P.toFraction = function(maxD) {
  var d, d0, d1, d2, e, k, n, n0, n1, pr, q, r, x = this, xd = x.d, Ctor = x.constructor;
  if (!xd) return new Ctor(x);
  n1 = d0 = new Ctor(1);
  d1 = n0 = new Ctor(0);
  d = new Ctor(d1);
  e = d.e = getPrecision(xd) - x.e - 1;
  k = e % LOG_BASE;
  d.d[0] = mathpow(10, k < 0 ? LOG_BASE + k : k);
  if (maxD == null) {
    maxD = e > 0 ? d : n1;
  } else {
    n = new Ctor(maxD);
    if (!n.isInt() || n.lt(n1)) throw Error(invalidArgument + n);
    maxD = n.gt(d) ? e > 0 ? d : n1 : n;
  }
  external = false;
  n = new Ctor(digitsToString(xd));
  pr = Ctor.precision;
  Ctor.precision = e = xd.length * LOG_BASE * 2;
  for (; ; ) {
    q = divide(n, d, 0, 1, 1);
    d2 = d0.plus(q.times(d1));
    if (d2.cmp(maxD) == 1) break;
    d0 = d1;
    d1 = d2;
    d2 = n1;
    n1 = n0.plus(q.times(d2));
    n0 = d2;
    d2 = d;
    d = n.minus(q.times(d2));
    n = d2;
  }
  d2 = divide(maxD.minus(d0), d1, 0, 1, 1);
  n0 = n0.plus(d2.times(n1));
  d0 = d0.plus(d2.times(d1));
  n0.s = n1.s = x.s;
  r = divide(n1, d1, e, 1).minus(x).abs().cmp(divide(n0, d0, e, 1).minus(x).abs()) < 1 ? [n1, d1] : [n0, d0];
  Ctor.precision = pr;
  external = true;
  return r;
};
P.toHexadecimal = P.toHex = function(sd, rm) {
  return toStringBinary(this, 16, sd, rm);
};
P.toNearest = function(y, rm) {
  var x = this, Ctor = x.constructor;
  x = new Ctor(x);
  if (y == null) {
    if (!x.d) return x;
    y = new Ctor(1);
    rm = Ctor.rounding;
  } else {
    y = new Ctor(y);
    if (rm === void 0) {
      rm = Ctor.rounding;
    } else {
      checkInt32(rm, 0, 8);
    }
    if (!x.d) return y.s ? x : y;
    if (!y.d) {
      if (y.s) y.s = x.s;
      return y;
    }
  }
  if (y.d[0]) {
    external = false;
    x = divide(x, y, 0, rm, 1).times(y);
    external = true;
    finalise(x);
  } else {
    y.s = x.s;
    x = y;
  }
  return x;
};
P.toNumber = function() {
  return +this;
};
P.toOctal = function(sd, rm) {
  return toStringBinary(this, 8, sd, rm);
};
P.toPower = P.pow = function(y) {
  var e, k, pr, r, rm, s, x = this, Ctor = x.constructor, yn = +(y = new Ctor(y));
  if (!x.d || !y.d || !x.d[0] || !y.d[0]) return new Ctor(mathpow(+x, yn));
  x = new Ctor(x);
  if (x.eq(1)) return x;
  pr = Ctor.precision;
  rm = Ctor.rounding;
  if (y.eq(1)) return finalise(x, pr, rm);
  e = mathfloor(y.e / LOG_BASE);
  if (e >= y.d.length - 1 && (k = yn < 0 ? -yn : yn) <= MAX_SAFE_INTEGER) {
    r = intPow(Ctor, x, k, pr);
    return y.s < 0 ? new Ctor(1).div(r) : finalise(r, pr, rm);
  }
  s = x.s;
  if (s < 0) {
    if (e < y.d.length - 1) return new Ctor(NaN);
    if ((y.d[e] & 1) == 0) s = 1;
    if (x.e == 0 && x.d[0] == 1 && x.d.length == 1) {
      x.s = s;
      return x;
    }
  }
  k = mathpow(+x, yn);
  e = k == 0 || !isFinite(k) ? mathfloor(yn * (Math.log("0." + digitsToString(x.d)) / Math.LN10 + x.e + 1)) : new Ctor(k + "").e;
  if (e > Ctor.maxE + 1 || e < Ctor.minE - 1) return new Ctor(e > 0 ? s / 0 : 0);
  external = false;
  Ctor.rounding = x.s = 1;
  k = Math.min(12, (e + "").length);
  r = naturalExponential(y.times(naturalLogarithm(x, pr + k)), pr);
  if (r.d) {
    r = finalise(r, pr + 5, 1);
    if (checkRoundingDigits(r.d, pr, rm)) {
      e = pr + 10;
      r = finalise(naturalExponential(y.times(naturalLogarithm(x, e + k)), e), e + 5, 1);
      if (+digitsToString(r.d).slice(pr + 1, pr + 15) + 1 == 1e14) {
        r = finalise(r, pr + 1, 0);
      }
    }
  }
  r.s = s;
  external = true;
  Ctor.rounding = rm;
  return finalise(r, pr, rm);
};
P.toPrecision = function(sd, rm) {
  var str, x = this, Ctor = x.constructor;
  if (sd === void 0) {
    str = finiteToString(x, x.e <= Ctor.toExpNeg || x.e >= Ctor.toExpPos);
  } else {
    checkInt32(sd, 1, MAX_DIGITS);
    if (rm === void 0) rm = Ctor.rounding;
    else checkInt32(rm, 0, 8);
    x = finalise(new Ctor(x), sd, rm);
    str = finiteToString(x, sd <= x.e || x.e <= Ctor.toExpNeg, sd);
  }
  return x.isNeg() && !x.isZero() ? "-" + str : str;
};
P.toSignificantDigits = P.toSD = function(sd, rm) {
  var x = this, Ctor = x.constructor;
  if (sd === void 0) {
    sd = Ctor.precision;
    rm = Ctor.rounding;
  } else {
    checkInt32(sd, 1, MAX_DIGITS);
    if (rm === void 0) rm = Ctor.rounding;
    else checkInt32(rm, 0, 8);
  }
  return finalise(new Ctor(x), sd, rm);
};
P.toString = function() {
  var x = this, Ctor = x.constructor, str = finiteToString(x, x.e <= Ctor.toExpNeg || x.e >= Ctor.toExpPos);
  return x.isNeg() && !x.isZero() ? "-" + str : str;
};
P.truncated = P.trunc = function() {
  return finalise(new this.constructor(this), this.e + 1, 1);
};
P.valueOf = P.toJSON = function() {
  var x = this, Ctor = x.constructor, str = finiteToString(x, x.e <= Ctor.toExpNeg || x.e >= Ctor.toExpPos);
  return x.isNeg() ? "-" + str : str;
};
function digitsToString(d) {
  var i, k, ws, indexOfLastWord = d.length - 1, str = "", w = d[0];
  if (indexOfLastWord > 0) {
    str += w;
    for (i = 1; i < indexOfLastWord; i++) {
      ws = d[i] + "";
      k = LOG_BASE - ws.length;
      if (k) str += getZeroString(k);
      str += ws;
    }
    w = d[i];
    ws = w + "";
    k = LOG_BASE - ws.length;
    if (k) str += getZeroString(k);
  } else if (w === 0) {
    return "0";
  }
  for (; w % 10 === 0; ) w /= 10;
  return str + w;
}
function checkInt32(i, min2, max2) {
  if (i !== ~~i || i < min2 || i > max2) {
    throw Error(invalidArgument + i);
  }
}
function checkRoundingDigits(d, i, rm, repeating) {
  var di, k, r, rd;
  for (k = d[0]; k >= 10; k /= 10) --i;
  if (--i < 0) {
    i += LOG_BASE;
    di = 0;
  } else {
    di = Math.ceil((i + 1) / LOG_BASE);
    i %= LOG_BASE;
  }
  k = mathpow(10, LOG_BASE - i);
  rd = d[di] % k | 0;
  if (repeating == null) {
    if (i < 3) {
      if (i == 0) rd = rd / 100 | 0;
      else if (i == 1) rd = rd / 10 | 0;
      r = rm < 4 && rd == 99999 || rm > 3 && rd == 49999 || rd == 5e4 || rd == 0;
    } else {
      r = (rm < 4 && rd + 1 == k || rm > 3 && rd + 1 == k / 2) && (d[di + 1] / k / 100 | 0) == mathpow(10, i - 2) - 1 || (rd == k / 2 || rd == 0) && (d[di + 1] / k / 100 | 0) == 0;
    }
  } else {
    if (i < 4) {
      if (i == 0) rd = rd / 1e3 | 0;
      else if (i == 1) rd = rd / 100 | 0;
      else if (i == 2) rd = rd / 10 | 0;
      r = (repeating || rm < 4) && rd == 9999 || !repeating && rm > 3 && rd == 4999;
    } else {
      r = ((repeating || rm < 4) && rd + 1 == k || !repeating && rm > 3 && rd + 1 == k / 2) && (d[di + 1] / k / 1e3 | 0) == mathpow(10, i - 3) - 1;
    }
  }
  return r;
}
function convertBase(str, baseIn, baseOut) {
  var j, arr = [0], arrL, i = 0, strL = str.length;
  for (; i < strL; ) {
    for (arrL = arr.length; arrL--; ) arr[arrL] *= baseIn;
    arr[0] += NUMERALS.indexOf(str.charAt(i++));
    for (j = 0; j < arr.length; j++) {
      if (arr[j] > baseOut - 1) {
        if (arr[j + 1] === void 0) arr[j + 1] = 0;
        arr[j + 1] += arr[j] / baseOut | 0;
        arr[j] %= baseOut;
      }
    }
  }
  return arr.reverse();
}
function cosine(Ctor, x) {
  var k, len, y;
  if (x.isZero()) return x;
  len = x.d.length;
  if (len < 32) {
    k = Math.ceil(len / 3);
    y = (1 / tinyPow(4, k)).toString();
  } else {
    k = 16;
    y = "2.3283064365386962890625e-10";
  }
  Ctor.precision += k;
  x = taylorSeries(Ctor, 1, x.times(y), new Ctor(1));
  for (var i = k; i--; ) {
    var cos2x = x.times(x);
    x = cos2x.times(cos2x).minus(cos2x).times(8).plus(1);
  }
  Ctor.precision -= k;
  return x;
}
var divide = /* @__PURE__ */ function() {
  function multiplyInteger(x, k, base) {
    var temp, carry = 0, i = x.length;
    for (x = x.slice(); i--; ) {
      temp = x[i] * k + carry;
      x[i] = temp % base | 0;
      carry = temp / base | 0;
    }
    if (carry) x.unshift(carry);
    return x;
  }
  function compare(a, b, aL, bL) {
    var i, r;
    if (aL != bL) {
      r = aL > bL ? 1 : -1;
    } else {
      for (i = r = 0; i < aL; i++) {
        if (a[i] != b[i]) {
          r = a[i] > b[i] ? 1 : -1;
          break;
        }
      }
    }
    return r;
  }
  function subtract(a, b, aL, base) {
    var i = 0;
    for (; aL--; ) {
      a[aL] -= i;
      i = a[aL] < b[aL] ? 1 : 0;
      a[aL] = i * base + a[aL] - b[aL];
    }
    for (; !a[0] && a.length > 1; ) a.shift();
  }
  return function(x, y, pr, rm, dp, base) {
    var cmp, e, i, k, logBase, more, prod, prodL, q, qd, rem, remL, rem0, sd, t, xi, xL, yd0, yL, yz, Ctor = x.constructor, sign2 = x.s == y.s ? 1 : -1, xd = x.d, yd = y.d;
    if (!xd || !xd[0] || !yd || !yd[0]) {
      return new Ctor(
        // Return NaN if either NaN, or both Infinity or 0.
        !x.s || !y.s || (xd ? yd && xd[0] == yd[0] : !yd) ? NaN : (
          // Return ±0 if x is 0 or y is ±Infinity, or return ±Infinity as y is 0.
          xd && xd[0] == 0 || !yd ? sign2 * 0 : sign2 / 0
        )
      );
    }
    if (base) {
      logBase = 1;
      e = x.e - y.e;
    } else {
      base = BASE;
      logBase = LOG_BASE;
      e = mathfloor(x.e / logBase) - mathfloor(y.e / logBase);
    }
    yL = yd.length;
    xL = xd.length;
    q = new Ctor(sign2);
    qd = q.d = [];
    for (i = 0; yd[i] == (xd[i] || 0); i++) ;
    if (yd[i] > (xd[i] || 0)) e--;
    if (pr == null) {
      sd = pr = Ctor.precision;
      rm = Ctor.rounding;
    } else if (dp) {
      sd = pr + (x.e - y.e) + 1;
    } else {
      sd = pr;
    }
    if (sd < 0) {
      qd.push(1);
      more = true;
    } else {
      sd = sd / logBase + 2 | 0;
      i = 0;
      if (yL == 1) {
        k = 0;
        yd = yd[0];
        sd++;
        for (; (i < xL || k) && sd--; i++) {
          t = k * base + (xd[i] || 0);
          qd[i] = t / yd | 0;
          k = t % yd | 0;
        }
        more = k || i < xL;
      } else {
        k = base / (yd[0] + 1) | 0;
        if (k > 1) {
          yd = multiplyInteger(yd, k, base);
          xd = multiplyInteger(xd, k, base);
          yL = yd.length;
          xL = xd.length;
        }
        xi = yL;
        rem = xd.slice(0, yL);
        remL = rem.length;
        for (; remL < yL; ) rem[remL++] = 0;
        yz = yd.slice();
        yz.unshift(0);
        yd0 = yd[0];
        if (yd[1] >= base / 2) ++yd0;
        do {
          k = 0;
          cmp = compare(yd, rem, yL, remL);
          if (cmp < 0) {
            rem0 = rem[0];
            if (yL != remL) rem0 = rem0 * base + (rem[1] || 0);
            k = rem0 / yd0 | 0;
            if (k > 1) {
              if (k >= base) k = base - 1;
              prod = multiplyInteger(yd, k, base);
              prodL = prod.length;
              remL = rem.length;
              cmp = compare(prod, rem, prodL, remL);
              if (cmp == 1) {
                k--;
                subtract(prod, yL < prodL ? yz : yd, prodL, base);
              }
            } else {
              if (k == 0) cmp = k = 1;
              prod = yd.slice();
            }
            prodL = prod.length;
            if (prodL < remL) prod.unshift(0);
            subtract(rem, prod, remL, base);
            if (cmp == -1) {
              remL = rem.length;
              cmp = compare(yd, rem, yL, remL);
              if (cmp < 1) {
                k++;
                subtract(rem, yL < remL ? yz : yd, remL, base);
              }
            }
            remL = rem.length;
          } else if (cmp === 0) {
            k++;
            rem = [0];
          }
          qd[i++] = k;
          if (cmp && rem[0]) {
            rem[remL++] = xd[xi] || 0;
          } else {
            rem = [xd[xi]];
            remL = 1;
          }
        } while ((xi++ < xL || rem[0] !== void 0) && sd--);
        more = rem[0] !== void 0;
      }
      if (!qd[0]) qd.shift();
    }
    if (logBase == 1) {
      q.e = e;
      inexact = more;
    } else {
      for (i = 1, k = qd[0]; k >= 10; k /= 10) i++;
      q.e = i + e * logBase - 1;
      finalise(q, dp ? pr + q.e + 1 : pr, rm, more);
    }
    return q;
  };
}();
function finalise(x, sd, rm, isTruncated) {
  var digits, i, j, k, rd, roundUp, w, xd, xdi, Ctor = x.constructor;
  out: if (sd != null) {
    xd = x.d;
    if (!xd) return x;
    for (digits = 1, k = xd[0]; k >= 10; k /= 10) digits++;
    i = sd - digits;
    if (i < 0) {
      i += LOG_BASE;
      j = sd;
      w = xd[xdi = 0];
      rd = w / mathpow(10, digits - j - 1) % 10 | 0;
    } else {
      xdi = Math.ceil((i + 1) / LOG_BASE);
      k = xd.length;
      if (xdi >= k) {
        if (isTruncated) {
          for (; k++ <= xdi; ) xd.push(0);
          w = rd = 0;
          digits = 1;
          i %= LOG_BASE;
          j = i - LOG_BASE + 1;
        } else {
          break out;
        }
      } else {
        w = k = xd[xdi];
        for (digits = 1; k >= 10; k /= 10) digits++;
        i %= LOG_BASE;
        j = i - LOG_BASE + digits;
        rd = j < 0 ? 0 : w / mathpow(10, digits - j - 1) % 10 | 0;
      }
    }
    isTruncated = isTruncated || sd < 0 || xd[xdi + 1] !== void 0 || (j < 0 ? w : w % mathpow(10, digits - j - 1));
    roundUp = rm < 4 ? (rd || isTruncated) && (rm == 0 || rm == (x.s < 0 ? 3 : 2)) : rd > 5 || rd == 5 && (rm == 4 || isTruncated || rm == 6 && // Check whether the digit to the left of the rounding digit is odd.
    (i > 0 ? j > 0 ? w / mathpow(10, digits - j) : 0 : xd[xdi - 1]) % 10 & 1 || rm == (x.s < 0 ? 8 : 7));
    if (sd < 1 || !xd[0]) {
      xd.length = 0;
      if (roundUp) {
        sd -= x.e + 1;
        xd[0] = mathpow(10, (LOG_BASE - sd % LOG_BASE) % LOG_BASE);
        x.e = -sd || 0;
      } else {
        xd[0] = x.e = 0;
      }
      return x;
    }
    if (i == 0) {
      xd.length = xdi;
      k = 1;
      xdi--;
    } else {
      xd.length = xdi + 1;
      k = mathpow(10, LOG_BASE - i);
      xd[xdi] = j > 0 ? (w / mathpow(10, digits - j) % mathpow(10, j) | 0) * k : 0;
    }
    if (roundUp) {
      for (; ; ) {
        if (xdi == 0) {
          for (i = 1, j = xd[0]; j >= 10; j /= 10) i++;
          j = xd[0] += k;
          for (k = 1; j >= 10; j /= 10) k++;
          if (i != k) {
            x.e++;
            if (xd[0] == BASE) xd[0] = 1;
          }
          break;
        } else {
          xd[xdi] += k;
          if (xd[xdi] != BASE) break;
          xd[xdi--] = 0;
          k = 1;
        }
      }
    }
    for (i = xd.length; xd[--i] === 0; ) xd.pop();
  }
  if (external) {
    if (x.e > Ctor.maxE) {
      x.d = null;
      x.e = NaN;
    } else if (x.e < Ctor.minE) {
      x.e = 0;
      x.d = [0];
    }
  }
  return x;
}
function finiteToString(x, isExp, sd) {
  if (!x.isFinite()) return nonFiniteToString(x);
  var k, e = x.e, str = digitsToString(x.d), len = str.length;
  if (isExp) {
    if (sd && (k = sd - len) > 0) {
      str = str.charAt(0) + "." + str.slice(1) + getZeroString(k);
    } else if (len > 1) {
      str = str.charAt(0) + "." + str.slice(1);
    }
    str = str + (x.e < 0 ? "e" : "e+") + x.e;
  } else if (e < 0) {
    str = "0." + getZeroString(-e - 1) + str;
    if (sd && (k = sd - len) > 0) str += getZeroString(k);
  } else if (e >= len) {
    str += getZeroString(e + 1 - len);
    if (sd && (k = sd - e - 1) > 0) str = str + "." + getZeroString(k);
  } else {
    if ((k = e + 1) < len) str = str.slice(0, k) + "." + str.slice(k);
    if (sd && (k = sd - len) > 0) {
      if (e + 1 === len) str += ".";
      str += getZeroString(k);
    }
  }
  return str;
}
function getBase10Exponent(digits, e) {
  var w = digits[0];
  for (e *= LOG_BASE; w >= 10; w /= 10) e++;
  return e;
}
function getLn10(Ctor, sd, pr) {
  if (sd > LN10_PRECISION) {
    external = true;
    if (pr) Ctor.precision = pr;
    throw Error(precisionLimitExceeded);
  }
  return finalise(new Ctor(LN10), sd, 1, true);
}
function getPi(Ctor, sd, rm) {
  if (sd > PI_PRECISION) throw Error(precisionLimitExceeded);
  return finalise(new Ctor(PI), sd, rm, true);
}
function getPrecision(digits) {
  var w = digits.length - 1, len = w * LOG_BASE + 1;
  w = digits[w];
  if (w) {
    for (; w % 10 == 0; w /= 10) len--;
    for (w = digits[0]; w >= 10; w /= 10) len++;
  }
  return len;
}
function getZeroString(k) {
  var zs = "";
  for (; k--; ) zs += "0";
  return zs;
}
function intPow(Ctor, x, n, pr) {
  var isTruncated, r = new Ctor(1), k = Math.ceil(pr / LOG_BASE + 4);
  external = false;
  for (; ; ) {
    if (n % 2) {
      r = r.times(x);
      if (truncate(r.d, k)) isTruncated = true;
    }
    n = mathfloor(n / 2);
    if (n === 0) {
      n = r.d.length - 1;
      if (isTruncated && r.d[n] === 0) ++r.d[n];
      break;
    }
    x = x.times(x);
    truncate(x.d, k);
  }
  external = true;
  return r;
}
function isOdd(n) {
  return n.d[n.d.length - 1] & 1;
}
function maxOrMin(Ctor, args, ltgt) {
  var y, x = new Ctor(args[0]), i = 0;
  for (; ++i < args.length; ) {
    y = new Ctor(args[i]);
    if (!y.s) {
      x = y;
      break;
    } else if (x[ltgt](y)) {
      x = y;
    }
  }
  return x;
}
function naturalExponential(x, sd) {
  var denominator, guard, j, pow2, sum2, t, wpr, rep = 0, i = 0, k = 0, Ctor = x.constructor, rm = Ctor.rounding, pr = Ctor.precision;
  if (!x.d || !x.d[0] || x.e > 17) {
    return new Ctor(x.d ? !x.d[0] ? 1 : x.s < 0 ? 0 : 1 / 0 : x.s ? x.s < 0 ? 0 : x : 0 / 0);
  }
  if (sd == null) {
    external = false;
    wpr = pr;
  } else {
    wpr = sd;
  }
  t = new Ctor(0.03125);
  while (x.e > -2) {
    x = x.times(t);
    k += 5;
  }
  guard = Math.log(mathpow(2, k)) / Math.LN10 * 2 + 5 | 0;
  wpr += guard;
  denominator = pow2 = sum2 = new Ctor(1);
  Ctor.precision = wpr;
  for (; ; ) {
    pow2 = finalise(pow2.times(x), wpr, 1);
    denominator = denominator.times(++i);
    t = sum2.plus(divide(pow2, denominator, wpr, 1));
    if (digitsToString(t.d).slice(0, wpr) === digitsToString(sum2.d).slice(0, wpr)) {
      j = k;
      while (j--) sum2 = finalise(sum2.times(sum2), wpr, 1);
      if (sd == null) {
        if (rep < 3 && checkRoundingDigits(sum2.d, wpr - guard, rm, rep)) {
          Ctor.precision = wpr += 10;
          denominator = pow2 = t = new Ctor(1);
          i = 0;
          rep++;
        } else {
          return finalise(sum2, Ctor.precision = pr, rm, external = true);
        }
      } else {
        Ctor.precision = pr;
        return sum2;
      }
    }
    sum2 = t;
  }
}
function naturalLogarithm(y, sd) {
  var c, c0, denominator, e, numerator, rep, sum2, t, wpr, x1, x2, n = 1, guard = 10, x = y, xd = x.d, Ctor = x.constructor, rm = Ctor.rounding, pr = Ctor.precision;
  if (x.s < 0 || !xd || !xd[0] || !x.e && xd[0] == 1 && xd.length == 1) {
    return new Ctor(xd && !xd[0] ? -1 / 0 : x.s != 1 ? NaN : xd ? 0 : x);
  }
  if (sd == null) {
    external = false;
    wpr = pr;
  } else {
    wpr = sd;
  }
  Ctor.precision = wpr += guard;
  c = digitsToString(xd);
  c0 = c.charAt(0);
  if (Math.abs(e = x.e) < 15e14) {
    while (c0 < 7 && c0 != 1 || c0 == 1 && c.charAt(1) > 3) {
      x = x.times(y);
      c = digitsToString(x.d);
      c0 = c.charAt(0);
      n++;
    }
    e = x.e;
    if (c0 > 1) {
      x = new Ctor("0." + c);
      e++;
    } else {
      x = new Ctor(c0 + "." + c.slice(1));
    }
  } else {
    t = getLn10(Ctor, wpr + 2, pr).times(e + "");
    x = naturalLogarithm(new Ctor(c0 + "." + c.slice(1)), wpr - guard).plus(t);
    Ctor.precision = pr;
    return sd == null ? finalise(x, pr, rm, external = true) : x;
  }
  x1 = x;
  sum2 = numerator = x = divide(x.minus(1), x.plus(1), wpr, 1);
  x2 = finalise(x.times(x), wpr, 1);
  denominator = 3;
  for (; ; ) {
    numerator = finalise(numerator.times(x2), wpr, 1);
    t = sum2.plus(divide(numerator, new Ctor(denominator), wpr, 1));
    if (digitsToString(t.d).slice(0, wpr) === digitsToString(sum2.d).slice(0, wpr)) {
      sum2 = sum2.times(2);
      if (e !== 0) sum2 = sum2.plus(getLn10(Ctor, wpr + 2, pr).times(e + ""));
      sum2 = divide(sum2, new Ctor(n), wpr, 1);
      if (sd == null) {
        if (checkRoundingDigits(sum2.d, wpr - guard, rm, rep)) {
          Ctor.precision = wpr += guard;
          t = numerator = x = divide(x1.minus(1), x1.plus(1), wpr, 1);
          x2 = finalise(x.times(x), wpr, 1);
          denominator = rep = 1;
        } else {
          return finalise(sum2, Ctor.precision = pr, rm, external = true);
        }
      } else {
        Ctor.precision = pr;
        return sum2;
      }
    }
    sum2 = t;
    denominator += 2;
  }
}
function nonFiniteToString(x) {
  return String(x.s * x.s / 0);
}
function parseDecimal(x, str) {
  var e, i, len;
  if ((e = str.indexOf(".")) > -1) str = str.replace(".", "");
  if ((i = str.search(/e/i)) > 0) {
    if (e < 0) e = i;
    e += +str.slice(i + 1);
    str = str.substring(0, i);
  } else if (e < 0) {
    e = str.length;
  }
  for (i = 0; str.charCodeAt(i) === 48; i++) ;
  for (len = str.length; str.charCodeAt(len - 1) === 48; --len) ;
  str = str.slice(i, len);
  if (str) {
    len -= i;
    x.e = e = e - i - 1;
    x.d = [];
    i = (e + 1) % LOG_BASE;
    if (e < 0) i += LOG_BASE;
    if (i < len) {
      if (i) x.d.push(+str.slice(0, i));
      for (len -= LOG_BASE; i < len; ) x.d.push(+str.slice(i, i += LOG_BASE));
      str = str.slice(i);
      i = LOG_BASE - str.length;
    } else {
      i -= len;
    }
    for (; i--; ) str += "0";
    x.d.push(+str);
    if (external) {
      if (x.e > x.constructor.maxE) {
        x.d = null;
        x.e = NaN;
      } else if (x.e < x.constructor.minE) {
        x.e = 0;
        x.d = [0];
      }
    }
  } else {
    x.e = 0;
    x.d = [0];
  }
  return x;
}
function parseOther(x, str) {
  var base, Ctor, divisor, i, isFloat, len, p, xd, xe;
  if (str.indexOf("_") > -1) {
    str = str.replace(/(\d)_(?=\d)/g, "$1");
    if (isDecimal.test(str)) return parseDecimal(x, str);
  } else if (str === "Infinity" || str === "NaN") {
    if (!+str) x.s = NaN;
    x.e = NaN;
    x.d = null;
    return x;
  }
  if (isHex.test(str)) {
    base = 16;
    str = str.toLowerCase();
  } else if (isBinary.test(str)) {
    base = 2;
  } else if (isOctal.test(str)) {
    base = 8;
  } else {
    throw Error(invalidArgument + str);
  }
  i = str.search(/p/i);
  if (i > 0) {
    p = +str.slice(i + 1);
    str = str.substring(2, i);
  } else {
    str = str.slice(2);
  }
  i = str.indexOf(".");
  isFloat = i >= 0;
  Ctor = x.constructor;
  if (isFloat) {
    str = str.replace(".", "");
    len = str.length;
    i = len - i;
    divisor = intPow(Ctor, new Ctor(base), i, i * 2);
  }
  xd = convertBase(str, base, BASE);
  xe = xd.length - 1;
  for (i = xe; xd[i] === 0; --i) xd.pop();
  if (i < 0) return new Ctor(x.s * 0);
  x.e = getBase10Exponent(xd, xe);
  x.d = xd;
  external = false;
  if (isFloat) x = divide(x, divisor, len * 4);
  if (p) x = x.times(Math.abs(p) < 54 ? mathpow(2, p) : Decimal.pow(2, p));
  external = true;
  return x;
}
function sine(Ctor, x) {
  var k, len = x.d.length;
  if (len < 3) {
    return x.isZero() ? x : taylorSeries(Ctor, 2, x, x);
  }
  k = 1.4 * Math.sqrt(len);
  k = k > 16 ? 16 : k | 0;
  x = x.times(1 / tinyPow(5, k));
  x = taylorSeries(Ctor, 2, x, x);
  var sin2_x, d5 = new Ctor(5), d16 = new Ctor(16), d20 = new Ctor(20);
  for (; k--; ) {
    sin2_x = x.times(x);
    x = x.times(d5.plus(sin2_x.times(d16.times(sin2_x).minus(d20))));
  }
  return x;
}
function taylorSeries(Ctor, n, x, y, isHyperbolic) {
  var j, t, u, x2, i = 1, pr = Ctor.precision, k = Math.ceil(pr / LOG_BASE);
  external = false;
  x2 = x.times(x);
  u = new Ctor(y);
  for (; ; ) {
    t = divide(u.times(x2), new Ctor(n++ * n++), pr, 1);
    u = isHyperbolic ? y.plus(t) : y.minus(t);
    y = divide(t.times(x2), new Ctor(n++ * n++), pr, 1);
    t = u.plus(y);
    if (t.d[k] !== void 0) {
      for (j = k; t.d[j] === u.d[j] && j--; ) ;
      if (j == -1) break;
    }
    j = u;
    u = y;
    y = t;
    t = j;
    i++;
  }
  external = true;
  t.d.length = k + 1;
  return t;
}
function tinyPow(b, e) {
  var n = b;
  while (--e) n *= b;
  return n;
}
function toLessThanHalfPi(Ctor, x) {
  var t, isNeg = x.s < 0, pi = getPi(Ctor, Ctor.precision, 1), halfPi = pi.times(0.5);
  x = x.abs();
  if (x.lte(halfPi)) {
    quadrant = isNeg ? 4 : 1;
    return x;
  }
  t = x.divToInt(pi);
  if (t.isZero()) {
    quadrant = isNeg ? 3 : 2;
  } else {
    x = x.minus(t.times(pi));
    if (x.lte(halfPi)) {
      quadrant = isOdd(t) ? isNeg ? 2 : 3 : isNeg ? 4 : 1;
      return x;
    }
    quadrant = isOdd(t) ? isNeg ? 1 : 4 : isNeg ? 3 : 2;
  }
  return x.minus(pi).abs();
}
function toStringBinary(x, baseOut, sd, rm) {
  var base, e, i, k, len, roundUp, str, xd, y, Ctor = x.constructor, isExp = sd !== void 0;
  if (isExp) {
    checkInt32(sd, 1, MAX_DIGITS);
    if (rm === void 0) rm = Ctor.rounding;
    else checkInt32(rm, 0, 8);
  } else {
    sd = Ctor.precision;
    rm = Ctor.rounding;
  }
  if (!x.isFinite()) {
    str = nonFiniteToString(x);
  } else {
    str = finiteToString(x);
    i = str.indexOf(".");
    if (isExp) {
      base = 2;
      if (baseOut == 16) {
        sd = sd * 4 - 3;
      } else if (baseOut == 8) {
        sd = sd * 3 - 2;
      }
    } else {
      base = baseOut;
    }
    if (i >= 0) {
      str = str.replace(".", "");
      y = new Ctor(1);
      y.e = str.length - i;
      y.d = convertBase(finiteToString(y), 10, base);
      y.e = y.d.length;
    }
    xd = convertBase(str, 10, base);
    e = len = xd.length;
    for (; xd[--len] == 0; ) xd.pop();
    if (!xd[0]) {
      str = isExp ? "0p+0" : "0";
    } else {
      if (i < 0) {
        e--;
      } else {
        x = new Ctor(x);
        x.d = xd;
        x.e = e;
        x = divide(x, y, sd, rm, 0, base);
        xd = x.d;
        e = x.e;
        roundUp = inexact;
      }
      i = xd[sd];
      k = base / 2;
      roundUp = roundUp || xd[sd + 1] !== void 0;
      roundUp = rm < 4 ? (i !== void 0 || roundUp) && (rm === 0 || rm === (x.s < 0 ? 3 : 2)) : i > k || i === k && (rm === 4 || roundUp || rm === 6 && xd[sd - 1] & 1 || rm === (x.s < 0 ? 8 : 7));
      xd.length = sd;
      if (roundUp) {
        for (; ++xd[--sd] > base - 1; ) {
          xd[sd] = 0;
          if (!sd) {
            ++e;
            xd.unshift(1);
          }
        }
      }
      for (len = xd.length; !xd[len - 1]; --len) ;
      for (i = 0, str = ""; i < len; i++) str += NUMERALS.charAt(xd[i]);
      if (isExp) {
        if (len > 1) {
          if (baseOut == 16 || baseOut == 8) {
            i = baseOut == 16 ? 4 : 3;
            for (--len; len % i; len++) str += "0";
            xd = convertBase(str, base, baseOut);
            for (len = xd.length; !xd[len - 1]; --len) ;
            for (i = 1, str = "1."; i < len; i++) str += NUMERALS.charAt(xd[i]);
          } else {
            str = str.charAt(0) + "." + str.slice(1);
          }
        }
        str = str + (e < 0 ? "p" : "p+") + e;
      } else if (e < 0) {
        for (; ++e; ) str = "0" + str;
        str = "0." + str;
      } else {
        if (++e > len) for (e -= len; e--; ) str += "0";
        else if (e < len) str = str.slice(0, e) + "." + str.slice(e);
      }
    }
    str = (baseOut == 16 ? "0x" : baseOut == 2 ? "0b" : baseOut == 8 ? "0o" : "") + str;
  }
  return x.s < 0 ? "-" + str : str;
}
function truncate(arr, len) {
  if (arr.length > len) {
    arr.length = len;
    return true;
  }
}
function abs(x) {
  return new this(x).abs();
}
function acos(x) {
  return new this(x).acos();
}
function acosh(x) {
  return new this(x).acosh();
}
function add(x, y) {
  return new this(x).plus(y);
}
function asin(x) {
  return new this(x).asin();
}
function asinh(x) {
  return new this(x).asinh();
}
function atan(x) {
  return new this(x).atan();
}
function atanh(x) {
  return new this(x).atanh();
}
function atan2(y, x) {
  y = new this(y);
  x = new this(x);
  var r, pr = this.precision, rm = this.rounding, wpr = pr + 4;
  if (!y.s || !x.s) {
    r = new this(NaN);
  } else if (!y.d && !x.d) {
    r = getPi(this, wpr, 1).times(x.s > 0 ? 0.25 : 0.75);
    r.s = y.s;
  } else if (!x.d || y.isZero()) {
    r = x.s < 0 ? getPi(this, pr, rm) : new this(0);
    r.s = y.s;
  } else if (!y.d || x.isZero()) {
    r = getPi(this, wpr, 1).times(0.5);
    r.s = y.s;
  } else if (x.s < 0) {
    this.precision = wpr;
    this.rounding = 1;
    r = this.atan(divide(y, x, wpr, 1));
    x = getPi(this, wpr, 1);
    this.precision = pr;
    this.rounding = rm;
    r = y.s < 0 ? r.minus(x) : r.plus(x);
  } else {
    r = this.atan(divide(y, x, wpr, 1));
  }
  return r;
}
function cbrt(x) {
  return new this(x).cbrt();
}
function ceil(x) {
  return finalise(x = new this(x), x.e + 1, 2);
}
function clamp(x, min2, max2) {
  return new this(x).clamp(min2, max2);
}
function config(obj) {
  if (!obj || typeof obj !== "object") throw Error(decimalError + "Object expected");
  var i, p, v, useDefaults = obj.defaults === true, ps = [
    "precision",
    1,
    MAX_DIGITS,
    "rounding",
    0,
    8,
    "toExpNeg",
    -EXP_LIMIT,
    0,
    "toExpPos",
    0,
    EXP_LIMIT,
    "maxE",
    0,
    EXP_LIMIT,
    "minE",
    -EXP_LIMIT,
    0,
    "modulo",
    0,
    9
  ];
  for (i = 0; i < ps.length; i += 3) {
    if (p = ps[i], useDefaults) this[p] = DEFAULTS[p];
    if ((v = obj[p]) !== void 0) {
      if (mathfloor(v) === v && v >= ps[i + 1] && v <= ps[i + 2]) this[p] = v;
      else throw Error(invalidArgument + p + ": " + v);
    }
  }
  if (p = "crypto", useDefaults) this[p] = DEFAULTS[p];
  if ((v = obj[p]) !== void 0) {
    if (v === true || v === false || v === 0 || v === 1) {
      if (v) {
        if (typeof crypto != "undefined" && crypto && (crypto.getRandomValues || crypto.randomBytes)) {
          this[p] = true;
        } else {
          throw Error(cryptoUnavailable);
        }
      } else {
        this[p] = false;
      }
    } else {
      throw Error(invalidArgument + p + ": " + v);
    }
  }
  return this;
}
function cos(x) {
  return new this(x).cos();
}
function cosh(x) {
  return new this(x).cosh();
}
function clone(obj) {
  var i, p, ps;
  function Decimal2(v) {
    var e, i2, t, x = this;
    if (!(x instanceof Decimal2)) return new Decimal2(v);
    x.constructor = Decimal2;
    if (isDecimalInstance(v)) {
      x.s = v.s;
      if (external) {
        if (!v.d || v.e > Decimal2.maxE) {
          x.e = NaN;
          x.d = null;
        } else if (v.e < Decimal2.minE) {
          x.e = 0;
          x.d = [0];
        } else {
          x.e = v.e;
          x.d = v.d.slice();
        }
      } else {
        x.e = v.e;
        x.d = v.d ? v.d.slice() : v.d;
      }
      return;
    }
    t = typeof v;
    if (t === "number") {
      if (v === 0) {
        x.s = 1 / v < 0 ? -1 : 1;
        x.e = 0;
        x.d = [0];
        return;
      }
      if (v < 0) {
        v = -v;
        x.s = -1;
      } else {
        x.s = 1;
      }
      if (v === ~~v && v < 1e7) {
        for (e = 0, i2 = v; i2 >= 10; i2 /= 10) e++;
        if (external) {
          if (e > Decimal2.maxE) {
            x.e = NaN;
            x.d = null;
          } else if (e < Decimal2.minE) {
            x.e = 0;
            x.d = [0];
          } else {
            x.e = e;
            x.d = [v];
          }
        } else {
          x.e = e;
          x.d = [v];
        }
        return;
      } else if (v * 0 !== 0) {
        if (!v) x.s = NaN;
        x.e = NaN;
        x.d = null;
        return;
      }
      return parseDecimal(x, v.toString());
    } else if (t !== "string") {
      throw Error(invalidArgument + v);
    }
    if ((i2 = v.charCodeAt(0)) === 45) {
      v = v.slice(1);
      x.s = -1;
    } else {
      if (i2 === 43) v = v.slice(1);
      x.s = 1;
    }
    return isDecimal.test(v) ? parseDecimal(x, v) : parseOther(x, v);
  }
  Decimal2.prototype = P;
  Decimal2.ROUND_UP = 0;
  Decimal2.ROUND_DOWN = 1;
  Decimal2.ROUND_CEIL = 2;
  Decimal2.ROUND_FLOOR = 3;
  Decimal2.ROUND_HALF_UP = 4;
  Decimal2.ROUND_HALF_DOWN = 5;
  Decimal2.ROUND_HALF_EVEN = 6;
  Decimal2.ROUND_HALF_CEIL = 7;
  Decimal2.ROUND_HALF_FLOOR = 8;
  Decimal2.EUCLID = 9;
  Decimal2.config = Decimal2.set = config;
  Decimal2.clone = clone;
  Decimal2.isDecimal = isDecimalInstance;
  Decimal2.abs = abs;
  Decimal2.acos = acos;
  Decimal2.acosh = acosh;
  Decimal2.add = add;
  Decimal2.asin = asin;
  Decimal2.asinh = asinh;
  Decimal2.atan = atan;
  Decimal2.atanh = atanh;
  Decimal2.atan2 = atan2;
  Decimal2.cbrt = cbrt;
  Decimal2.ceil = ceil;
  Decimal2.clamp = clamp;
  Decimal2.cos = cos;
  Decimal2.cosh = cosh;
  Decimal2.div = div;
  Decimal2.exp = exp;
  Decimal2.floor = floor;
  Decimal2.hypot = hypot;
  Decimal2.ln = ln;
  Decimal2.log = log;
  Decimal2.log10 = log10;
  Decimal2.log2 = log2;
  Decimal2.max = max;
  Decimal2.min = min;
  Decimal2.mod = mod;
  Decimal2.mul = mul;
  Decimal2.pow = pow;
  Decimal2.random = random;
  Decimal2.round = round;
  Decimal2.sign = sign;
  Decimal2.sin = sin;
  Decimal2.sinh = sinh;
  Decimal2.sqrt = sqrt;
  Decimal2.sub = sub;
  Decimal2.sum = sum;
  Decimal2.tan = tan;
  Decimal2.tanh = tanh;
  Decimal2.trunc = trunc;
  if (obj === void 0) obj = {};
  if (obj) {
    if (obj.defaults !== true) {
      ps = ["precision", "rounding", "toExpNeg", "toExpPos", "maxE", "minE", "modulo", "crypto"];
      for (i = 0; i < ps.length; ) if (!obj.hasOwnProperty(p = ps[i++])) obj[p] = this[p];
    }
  }
  Decimal2.config(obj);
  return Decimal2;
}
function div(x, y) {
  return new this(x).div(y);
}
function exp(x) {
  return new this(x).exp();
}
function floor(x) {
  return finalise(x = new this(x), x.e + 1, 3);
}
function hypot() {
  var i, n, t = new this(0);
  external = false;
  for (i = 0; i < arguments.length; ) {
    n = new this(arguments[i++]);
    if (!n.d) {
      if (n.s) {
        external = true;
        return new this(1 / 0);
      }
      t = n;
    } else if (t.d) {
      t = t.plus(n.times(n));
    }
  }
  external = true;
  return t.sqrt();
}
function isDecimalInstance(obj) {
  return obj instanceof Decimal || obj && obj.toStringTag === tag || false;
}
function ln(x) {
  return new this(x).ln();
}
function log(x, y) {
  return new this(x).log(y);
}
function log2(x) {
  return new this(x).log(2);
}
function log10(x) {
  return new this(x).log(10);
}
function max() {
  return maxOrMin(this, arguments, "lt");
}
function min() {
  return maxOrMin(this, arguments, "gt");
}
function mod(x, y) {
  return new this(x).mod(y);
}
function mul(x, y) {
  return new this(x).mul(y);
}
function pow(x, y) {
  return new this(x).pow(y);
}
function random(sd) {
  var d, e, k, n, i = 0, r = new this(1), rd = [];
  if (sd === void 0) sd = this.precision;
  else checkInt32(sd, 1, MAX_DIGITS);
  k = Math.ceil(sd / LOG_BASE);
  if (!this.crypto) {
    for (; i < k; ) rd[i++] = Math.random() * 1e7 | 0;
  } else if (crypto.getRandomValues) {
    d = crypto.getRandomValues(new Uint32Array(k));
    for (; i < k; ) {
      n = d[i];
      if (n >= 429e7) {
        d[i] = crypto.getRandomValues(new Uint32Array(1))[0];
      } else {
        rd[i++] = n % 1e7;
      }
    }
  } else if (crypto.randomBytes) {
    d = crypto.randomBytes(k *= 4);
    for (; i < k; ) {
      n = d[i] + (d[i + 1] << 8) + (d[i + 2] << 16) + ((d[i + 3] & 127) << 24);
      if (n >= 214e7) {
        crypto.randomBytes(4).copy(d, i);
      } else {
        rd.push(n % 1e7);
        i += 4;
      }
    }
    i = k / 4;
  } else {
    throw Error(cryptoUnavailable);
  }
  k = rd[--i];
  sd %= LOG_BASE;
  if (k && sd) {
    n = mathpow(10, LOG_BASE - sd);
    rd[i] = (k / n | 0) * n;
  }
  for (; rd[i] === 0; i--) rd.pop();
  if (i < 0) {
    e = 0;
    rd = [0];
  } else {
    e = -1;
    for (; rd[0] === 0; e -= LOG_BASE) rd.shift();
    for (k = 1, n = rd[0]; n >= 10; n /= 10) k++;
    if (k < LOG_BASE) e -= LOG_BASE - k;
  }
  r.e = e;
  r.d = rd;
  return r;
}
function round(x) {
  return finalise(x = new this(x), x.e + 1, this.rounding);
}
function sign(x) {
  x = new this(x);
  return x.d ? x.d[0] ? x.s : 0 * x.s : x.s || NaN;
}
function sin(x) {
  return new this(x).sin();
}
function sinh(x) {
  return new this(x).sinh();
}
function sqrt(x) {
  return new this(x).sqrt();
}
function sub(x, y) {
  return new this(x).sub(y);
}
function sum() {
  var i = 0, args = arguments, x = new this(args[i]);
  external = false;
  for (; x.s && ++i < args.length; ) x = x.plus(args[i]);
  external = true;
  return finalise(x, this.precision, this.rounding);
}
function tan(x) {
  return new this(x).tan();
}
function tanh(x) {
  return new this(x).tanh();
}
function trunc(x) {
  return finalise(x = new this(x), x.e + 1, 1);
}
P[Symbol.for("nodejs.util.inspect.custom")] = P.toString;
P[Symbol.toStringTag] = "Decimal";
var Decimal = P.constructor = clone(DEFAULTS);
LN10 = new Decimal(LN10);
PI = new Decimal(PI);
var decimal_default = Decimal;

// ../mt/packages/estimating-engine/src/decimal.ts
var D = decimal_default.clone({ precision: 40, rounding: decimal_default.ROUND_HALF_UP });
var dec = (v) => v instanceof D ? v : new D(v);
function roundCents(v) {
  return dec(v).toDecimalPlaces(0, D.ROUND_HALF_UP).toNumber();
}
var bps = (b) => dec(b).div(1e4);
var PPM_MAX = 1e6;
var ppm = (p) => dec(p).div(1e6);
var ppmOk = (p) => typeof p === "number" && Number.isInteger(p) && p >= 0 && p <= PPM_MAX;
var bpsFromPpm = (p) => dec(p).div(100).toDecimalPlaces(0, D.ROUND_HALF_UP).toNumber();
var taxRatePpm = (t) => ppmOk(t.ratePpm) && bpsFromPpm(t.ratePpm) === t.rateBps ? t.ratePpm : Math.round(dec(t.rateBps || 0).mul(100).toNumber());
function ceilTo(step, v) {
  const s = dec(step);
  if (s.isZero()) return dec(v);
  return dec(v).div(s).ceil().mul(s);
}
function fmtUsd(cents) {
  const sign2 = cents < 0 ? "\u2212" : "";
  const abs2 = Math.abs(cents);
  return `${sign2}$${Math.floor(abs2 / 100).toLocaleString("en-US")}.${String(abs2 % 100).padStart(2, "0")}`;
}

// ../mt/packages/estimating-engine/src/formula.ts
var FormulaError = class extends Error {
};
function lex(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/.exec(src.slice(i));
      if (!m) throw new FormulaError(`Bad number at ${i}`);
      out.push({ t: "num", v: m[0] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      out.push({ t: "id", v: m[0] });
      i += m[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "==", "!="].includes(two)) {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/(),<>".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character '${c}' at ${i}`);
  }
  out.push({ t: "eof" });
  return out;
}
var FUNCS = /* @__PURE__ */ new Set(["ceil", "floor", "round", "min", "max", "if"]);
var BP = {
  or: 1,
  and: 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  "<=": 4,
  ">": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6
};
var PREFIX_BP = 7;
function parse(src) {
  if (src.length > 500) throw new FormulaError("Formula too long");
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (t, v) => t.t === "op" && t.v === v;
  const binOp = (t) => t.t === "op" ? t.v : t.t === "id" && (t.v === "and" || t.v === "or") ? t.v : null;
  function expect(v) {
    if (!isOp(next(), v)) throw new FormulaError(`Expected '${v}'`);
  }
  function prefix() {
    const t = next();
    if (t.t === "num") return { k: "num", v: dec(t.v) };
    if (isOp(t, "(")) {
      const e = expr(0);
      expect(")");
      return e;
    }
    if (isOp(t, "-")) return { k: "un", op: "-", a: expr(PREFIX_BP) };
    if (t.t === "id") {
      if (t.v === "not") return { k: "un", op: "not", a: expr(PREFIX_BP) };
      if (t.v === "true") return { k: "num", v: dec(1) };
      if (t.v === "false") return { k: "num", v: dec(0) };
      if (isOp(peek(), "(")) {
        if (!FUNCS.has(t.v)) throw new FormulaError(`Unknown function '${t.v}'`);
        next();
        const args = [];
        if (!isOp(peek(), ")")) {
          for (; ; ) {
            args.push(expr(0));
            if (isOp(peek(), ",")) {
              next();
              continue;
            }
            break;
          }
        }
        expect(")");
        return { k: "call", fn: t.v, args };
      }
      return { k: "var", name: t.v };
    }
    throw new FormulaError("Unexpected token");
  }
  function expr(minBp) {
    let left = prefix();
    for (; ; ) {
      const op = binOp(peek());
      if (!op || !(op in BP) || BP[op] <= minBp) break;
      next();
      left = { k: "bin", op, a: left, b: expr(BP[op]) };
    }
    return left;
  }
  const tree = expr(0);
  if (peek().t !== "eof") throw new FormulaError("Unexpected trailing input");
  return tree;
}
var truthy = (d) => !d.isZero();
var B = (b) => dec(b ? 1 : 0);
function evaluate(node, vars) {
  switch (node.k) {
    case "num":
      return node.v;
    case "var": {
      if (!Object.prototype.hasOwnProperty.call(vars, node.name)) {
        throw new FormulaError(`Unknown variable '${node.name}'`);
      }
      const v = vars[node.name];
      return typeof v === "boolean" ? B(v) : dec(v);
    }
    case "un": {
      const a = evaluate(node.a, vars);
      return node.op === "-" ? a.neg() : B(!truthy(a));
    }
    case "bin": {
      if (node.op === "and") return B(truthy(evaluate(node.a, vars)) && truthy(evaluate(node.b, vars)));
      if (node.op === "or") return B(truthy(evaluate(node.a, vars)) || truthy(evaluate(node.b, vars)));
      const a = evaluate(node.a, vars);
      const b = evaluate(node.b, vars);
      switch (node.op) {
        case "+":
          return a.add(b);
        case "-":
          return a.sub(b);
        case "*":
          return a.mul(b);
        case "/":
          if (b.isZero()) throw new FormulaError("Division by zero");
          return a.div(b);
        case "<":
          return B(a.lt(b));
        case "<=":
          return B(a.lte(b));
        case ">":
          return B(a.gt(b));
        case ">=":
          return B(a.gte(b));
        case "==":
          return B(a.eq(b));
        case "!=":
          return B(!a.eq(b));
      }
      throw new FormulaError(`Bad operator ${node.op}`);
    }
    case "call": {
      const args = node.args;
      const need = (n) => {
        if (args.length !== n) throw new FormulaError(`${node.fn} expects ${n} argument(s)`);
      };
      switch (node.fn) {
        case "ceil":
          need(1);
          return evaluate(args[0], vars).ceil();
        case "floor":
          need(1);
          return evaluate(args[0], vars).floor();
        case "round":
          need(1);
          return evaluate(args[0], vars).toDecimalPlaces(0, D.ROUND_HALF_UP);
        case "min":
          if (!args.length) throw new FormulaError("min needs arguments");
          return D.min(...args.map((a) => evaluate(a, vars)));
        case "max":
          if (!args.length) throw new FormulaError("max needs arguments");
          return D.max(...args.map((a) => evaluate(a, vars)));
        case "if":
          need(3);
          return truthy(evaluate(args[0], vars)) ? evaluate(args[1], vars) : evaluate(args[2], vars);
      }
      throw new FormulaError(`Unknown function ${node.fn}`);
    }
  }
}
var evalFormula = (src, vars) => evaluate(parse(src), vars);

// ../mt/packages/estimating-engine/src/estimate.ts
var ValidationError = class extends Error {
};
var lineTotal = (l) => roundCents(dec(l.quantity).mul(l.unitPriceCents));
function lineCost(l, includePurchaseTax = true) {
  const unit = dec(l.unitCostCents ?? 0).add(
    includePurchaseTax && l.unitMaterialCostCents && l.purchaseTaxBps ? dec(l.unitMaterialCostCents).mul(bps(l.purchaseTaxBps)) : 0
  );
  return roundCents(dec(l.quantity).mul(unit));
}
var included = (l) => !l.isOptional || !!l.selected;
var discountBps = (fraction) => dec(fraction).mul(1e4).toDecimalPlaces(0, D.ROUND_HALF_UP).toNumber();
function computeOption(lines, tax, discount = null) {
  const warnings = [];
  for (const l of lines) {
    if (l.clientVisible === false && l.unitPriceCents !== 0) {
      throw new ValidationError(`\u0421\u043A\u0440\u044B\u0442\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430 \xAB${l.name}\xBB \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0438\u043C\u0435\u0442\u044C \u0446\u0435\u043D\u0443`);
    }
  }
  const inc = lines.filter(included);
  const lineTotals = lines.map(lineTotal);
  const includePT = tax.includePurchaseTaxInCost ?? true;
  const lineCosts = lines.map((l) => lineCost(l, includePT));
  const subtotal = lines.reduce((s, l, i) => included(l) ? s + lineTotals[i] : s, 0);
  let disc = 0;
  if (discount?.kind === "pct") disc = roundCents(dec(subtotal).mul(bps(discountBps(discount.value))));
  if (discount?.kind === "fixed") disc = Math.min(discount.cents, subtotal);
  const net = subtotal - disc;
  if (net === 0 && subtotal > 0) warnings.push("\u0418\u0442\u043E\u0433 $0");
  const taxableSub = lines.reduce((s, l, i) => included(l) && l.taxable ? s + lineTotals[i] : s, 0);
  const taxableDisc = subtotal === 0 ? 0 : roundCents(dec(disc).mul(taxableSub).div(subtotal));
  const base = dec(taxableSub - taxableDisc);
  const rate = ppm(taxRatePpm(tax));
  let taxCents = 0;
  if (tax.enabled && tax.mode === "added_on_top") taxCents = roundCents(base.mul(rate));
  if (tax.enabled && tax.mode === "tax_inclusive_display") taxCents = roundCents(base.mul(rate).div(rate.add(1)));
  const total = tax.mode === "tax_inclusive_display" ? net : net + taxCents;
  const revenue = total - taxCents;
  const cost = lines.reduce((s, l, i) => included(l) ? s + lineCosts[i] : s, 0);
  const margin = net - cost;
  const marginPct = net === 0 ? null : dec(margin).mul(100).div(net).toDecimalPlaces(1).toFixed(1);
  return {
    subtotal,
    discount: disc,
    net,
    taxableSub,
    taxableDisc,
    tax: taxCents,
    total,
    revenue,
    cost,
    margin,
    marginPct,
    lineTotals,
    lineCosts,
    warnings
  };
}
function computeDeposit(totalCents, rule) {
  const warnings = [];
  if (rule.contractType === "ca_service_repair") {
    return { deposit: 0, warnings: ["Service & Repair: \u0434\u0435\u043F\u043E\u0437\u0438\u0442 \u0437\u0430\u043F\u0440\u0435\u0449\u0451\u043D (\u043E\u043F\u043B\u0430\u0442\u0430 \u043F\u043E\u0441\u043B\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F)"] };
  }
  let dep = rule.kind === "pct" ? roundCents(dec(totalCents).mul(dec(rule.value))) : Math.min(dec(rule.value).toNumber(), totalCents);
  if ((rule.contractType ?? "ca_hic") === "ca_hic" && (rule.caCapEnabled ?? true)) {
    const cap = Math.min(roundCents(dec(totalCents).mul("0.1")), 1e5);
    if (dep > cap) {
      warnings.push("\u0414\u0435\u043F\u043E\u0437\u0438\u0442 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D \u043B\u0438\u043C\u0438\u0442\u043E\u043C CA (\u043C\u0435\u043D\u044C\u0448\u0435\u0435 \u0438\u0437 10% \u0438 $1,000)");
      dep = cap;
    }
  }
  return { deposit: dep, warnings };
}
var depositTaxPart = (depositCents, taxCents, totalCents) => totalCents === 0 ? 0 : roundCents(dec(depositCents).mul(taxCents).div(totalCents));
function refundAllocation(refundCents, invoiceTotal, invoiceTax, mode) {
  if (mode === "included_in_price" || mode === "exempt" || invoiceTotal === 0) {
    return { tax: 0, revenue: refundCents };
  }
  const tax = roundCents(dec(refundCents).mul(invoiceTax).div(invoiceTotal));
  return { tax, revenue: refundCents - tax };
}
var pretaxFromInclusive = (inclusiveCents, rateBps) => roundCents(dec(inclusiveCents).div(bps(rateBps).add(1)));
var purchaseTax = (subtotalCents, rateBps) => roundCents(dec(subtotalCents).mul(bps(rateBps)));

// ../mt/packages/estimating-engine/src/gutterKits.ts
var SCREW_WOOD = { part: "screw", per: 2, attrs: { screw: "10x1.5" } };
var main = () => ({ part: "hanger", per: 1, byKit: true, bySize: true, use: "both" });
var shank = (n) => ({
  spacingIn: 24,
  parts: [
    { part: "shank", per: 1, attrs: { shank: n }, bySize: true, use: "both" },
    { part: "circle", per: 1, bySize: true },
    { part: "bolt", per: 1, attrs: { bolt: "10-24x0.75" } },
    { ...SCREW_WOOD }
  ]
});
var DEFAULT_HANGER_KITS = {
  hidden: { spacingIn: 24, parts: [main()] },
  hidden_noscrew: { spacingIn: 24, parts: [main(), { part: "screw", per: 1, attrs: { screw: "10x1.5" } }] },
  hidden_clip: { spacingIn: 24, parts: [main()] },
  hidden_boss: { spacingIn: 24, parts: [main()] },
  hidden_hd: { spacingIn: 24, parts: [main()] },
  /** speed screw hidden hangers (screw in the hanger), without and with a clip (spec П18.15, VGS list) */
  hidden_speed: { spacingIn: 24, parts: [main()] },
  hidden_speed_clip: { spacingIn: 24, parts: [main()] },
  hangfast: { spacingIn: 24, parts: [main()] },
  spike: { spacingIn: 24, parts: [{ part: "spike", per: 1, bySize: true, use: "both" }, { part: "ferrule", per: 1, bySize: true }] },
  fascia_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  fascia_crossbar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  rafter: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  roof_bar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  wrap_around: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  tbar_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_shank_fascia: shank("10"),
  hr_shank_rafter: shank("11"),
  hr_shank_sheathing: shank("12"),
  hr_shank_crown: shank("6"),
  hr_shank_angled: shank("30"),
  hr_rival_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_regal_bar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_face_clip: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] }
};
var GUTTER_MOUNTS = ["fascia", "rafter", "roof", "crown", "angled", "tile"];
var DEFAULT_HANGER_BY_MOUNT = {
  k: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  fascia: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  box: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  half_round: { fascia: "hr_shank_fascia", rafter: "hr_shank_rafter", roof: "hr_shank_sheathing", crown: "hr_shank_crown", angled: "hr_shank_angled", tile: "hr_shank_sheathing" },
  euro: { fascia: "hr_shank_fascia", rafter: "hr_shank_rafter", roof: "hr_shank_sheathing", crown: "hr_shank_crown", angled: "hr_shank_angled", tile: "hr_shank_sheathing" }
};
var DS_SCREW = { part: "screw", per: 2, attrs: { screw: "8x0.5" }, byColor: true };
var ANCHOR = { part: "anchor", per: 2, attrs: { anchor: "masonry" } };
var fastener = (part2, ...rest) => ({ parts: [{ part: part2, per: 1, byDs: true, use: "both" }, ...rest] });
var DEFAULT_WALL_KITS = {
  // #5457 (the founder 26.12): one wall screw and one anchor a strap, whatever the wall. The usual strap is made on site of the coil: the client
  // pays for the piece, the supplier is not asked for it; the ready one is the Downspout Band
  ds_strap_made: { parts: [{ part: "ds_strap", per: 1, byDs: true, use: "estimate", made: true }, { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }] },
  ds_strap: fastener("ds_strap", { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }),
  ds_strap_masonry: fastener("ds_strap", { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }),
  coil_strap: { parts: [{ part: "flat_coil", per: 1, stripInBySize: { "2x2": 10, "2x3": 12, "3x4": 16, "3": 12, "4": 15 } }, { ...ANCHOR }, { ...SCREW_WOOD }, { ...DS_SCREW }] },
  sickle_hook: fastener("sickle_hook"),
  u_bracket: fastener("u_bracket", { ...SCREW_WOOD }),
  u_bracket_masonry: fastener("u_bracket", { ...ANCHOR }, { ...SCREW_WOOD }),
  conductor_bracket: fastener("conductor_bracket", { ...SCREW_WOOD }),
  brick_hook: fastener("brick_hook"),
  brick_hook_hd: fastener("brick_hook_hd"),
  conductor_band: fastener("conductor_band", { ...SCREW_WOOD }),
  conductor_band_masonry: fastener("conductor_band", { ...ANCHOR }, { ...SCREW_WOOD }),
  hinged_hook: fastener("hinged_hook", { ...SCREW_WOOD }),
  pipe_cleat: fastener("pipe_cleat", { ...SCREW_WOOD }),
  pipe_cleat_masonry: fastener("pipe_cleat", { ...ANCHOR }, { ...SCREW_WOOD })
};
var DEFAULT_WALL_KIT_BY_WALL = {
  rect: { wood: "ds_strap_made", stucco: "ds_strap_made", brick: "ds_strap_made" },
  round: { wood: "ds_strap_made", stucco: "ds_strap_made", brick: "ds_strap_made" }
};
var DEFAULT_GUARD_KITS = {
  micromesh: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  screen: { pieceIn: 72, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  /** a guard that locks onto the gutter lip (spec П18.15): 4 ft pieces, 2 screws a piece («проверить») */
  lock_screen: { pieceIn: 48, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  /** spec 33-gutters-consumption §2.5 З1 (founder 16.11 §2.15 п.11): the professional kinds; pieces and screws are company settings («тест.») */
  hinged: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  mesh_frame: { pieceIn: 48, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  reverse_curve: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  /** a brush lies in the gutter: 3 ft pieces, no screws */
  brush: { pieceIn: 36, parts: [] }
};
var GUARD_CHOICES = ["micromesh", "screen", "lock_screen", "hinged", "mesh_frame", "reverse_curve", "brush"];
var WOOD_SCREW = "10x1.5";
var WOOD_SCREWS = ["10x1", "10x1.5", "10x2"];
var ANCHORS = ["masonry", "plastic", "3/16x7/8", "1/4x1"];
var SPIKE_LENGTHS = ["6.5", "7", "7.5", "8", "9", "10"];
var DEFAULT_SPIKE_LENGTH_IN = { "5": "7", "6": "8", "7": "9", "8": "10" };
var DEFAULT_JOINTS = {
  endcap: { rivets: 0, sealant: 1 },
  outlet: { rivets: 2, sealant: 1 },
  corner_cut: { rivets: 5, sealant: 2, solder: 1, paint: true },
  corner_strip: { rivets: 5, sealant: 2, solder: 1, paint: true },
  corner_prefab: { rivets: 5, sealant: 2, solder: 1 },
  section: { rivets: 0, sealant: 1, solder: 2 },
  ds: { rivets: 2, sealant: 0 }
};
var strapBefore17 = () => fastener("ds_strap", { ...ANCHOR }, { ...SCREW_WOOD }, { ...DS_SCREW });
var KITS_BEFORE_17 = {
  hangerKits: { tbar_strap: { ...DEFAULT_HANGER_KITS.tbar_strap, laborWork: "tile" } },
  wallKits: { ds_strap: strapBefore17(), ds_strap_masonry: strapBefore17() },
  wallKitByWall: {
    rect: { wood: "ds_strap", stucco: "ds_strap_masonry", brick: "brick_hook" },
    round: { wood: "hinged_hook", stucco: "pipe_cleat_masonry", brick: "conductor_band_masonry" }
  },
  /** sealant and solder points a joint */
  joints: {
    corner_cut: { sealant: 1, solder: 1 },
    corner_strip: { sealant: 1, solder: 1 },
    corner_prefab: { sealant: 1, solder: 1 },
    section: { sealant: 2, solder: 2 }
  }
};

// ../mt/packages/estimating-engine/src/gutterParts.ts
var GUTTER_SECTIONS = [
  "gutter",
  "corners_caps",
  "fasteners",
  "downspouts",
  "adapters",
  "guards",
  "ds_bottom",
  "consumables",
  "labor"
];
var LEADER_HEADS = ["ornate14", "tapered", "molded"];
var DEFAULT_ELBOW_ANGLE = 75;
var DEFAULT_GUTTER_RULES = {
  storyHeightIn: 120,
  // #4704 (the founder 19.12: «стандартно давай будет запас… 0. Но где-то должна быть строка такая, что типа запас»): none by default;
  // the company's «Запас» in Gutters settings → Estimate sets it
  wasteFt: 0,
  cutCornerAllowanceIn: 6,
  cutCornerOutAllowanceIn: 14,
  splashCoilIn: 0,
  dsStickIn: 120,
  dsShareOffcuts: true,
  dsExtensionIn: 0,
  seamless: true,
  sectionLengthIn: 120,
  hangerKits: DEFAULT_HANGER_KITS,
  hangerSpacingIn: {},
  hangerAtEnds: true,
  wallKits: DEFAULT_WALL_KITS,
  wallKitByWall: DEFAULT_WALL_KIT_BY_WALL,
  defaultWall: "wood",
  dsFastenerSpacingIn: 60,
  wallFastenersInEstimate: false,
  guardKits: DEFAULT_GUARD_KITS,
  defaultGuard: "micromesh",
  haulLine: true,
  joints: DEFAULT_JOINTS,
  dsJoin: "rivet",
  gutterJoin: "rivet",
  joinColored: false,
  dsScrewsPerDs: 0,
  joinInEstimate: false,
  jointsPerSealantTube: 20,
  bentDsSealant: 1,
  sealantByColor: false,
  kitLengthIn: {},
  woodScrew: { screw: WOOD_SCREW, washer: false },
  anchor: "masonry",
  solderedMaterials: ["copper", "zinc"],
  solderPointsPerLb: 10,
  solderPointsPerDsJoint: 1,
  solderLbPerFluxCan: 4,
  solderPointsPerGas: 40,
  solderPointsPerAbrasive: 40,
  solderSodaPerJob: 1,
  fastenerMetal: { copper: "copper", zinc: "stainless" },
  touchUpPaint: true,
  sidedCapProfiles: ["k", "fascia"],
  defaultElbows: [{ style: "A", qty: 3 }],
  defaultElbowsPlain: [],
  defaultElbowsRound: [{ style: "75", qty: 3 }],
  defaultOffsetsRound: [],
  fieldBends: 3,
  bendInBySize: { "2x2": 6, "2x3": 6, "3x4": 6, "4x5": 6 },
  bendInDefault: 6,
  dsPerStory: true,
  counts17: true,
  fabricationLine: true,
  oneRemoval: true,
  removalByStory: false,
  wholeFeet: true,
  dsRoundUpFt: 10,
  stdOffsetsIn: [1, 2, 4],
  maxRunPerDownspoutIn: 600,
  expansionJointIn: 600,
  expansionJointInByMetal: { aluminum: 600, copper: 480, zinc: 396 },
  expansionJointPart: false
};
var DS_ROUND_STEPS_FT = [1, 5, 10];
var RULES_BEFORE_19 = { removalByStory: true };
var RULES_BEFORE_18 = { ...RULES_BEFORE_19, oneRemoval: false, wholeFeet: false };
var RULES_BEFORE_17 = {
  ...RULES_BEFORE_18,
  counts17: false,
  fabricationLine: false,
  maxRunPerDownspoutIn: 480,
  defaultElbowsRound: [{ style: "75", qty: 1 }],
  defaultOffsetsRound: [{ lengthIn: 2, qty: 1 }],
  ...KITS_BEFORE_17
};
var POSITIVE = ["storyHeightIn", "dsStickIn", "sectionLengthIn", "dsFastenerSpacingIn", "jointsPerSealantTube", "solderPointsPerLb", "maxRunPerDownspoutIn", "expansionJointIn", "solderLbPerFluxCan", "solderPointsPerGas", "solderPointsPerAbrasive"];
var okPos = (v) => typeof v === "number" && Number.isInteger(v) && v > 0;
function resolveGutterRules(over) {
  const d = DEFAULT_GUTTER_RULES;
  const o = Object.fromEntries(Object.entries(over ?? {}).filter(([, v]) => v !== void 0));
  const joints = { ...d.joints };
  for (const [k, j] of Object.entries(o.joints ?? {})) joints[k] = { ...d.joints[k], ...j };
  const wallKitByWall = { ...d.wallKitByWall };
  for (const [shape, walls] of Object.entries(o.wallKitByWall ?? {})) wallKitByWall[shape] = { ...d.wallKitByWall[shape], ...walls };
  const r = {
    ...d,
    ...o,
    hangerKits: { ...d.hangerKits, ...o.hangerKits },
    hangerSpacingIn: { ...d.hangerSpacingIn, ...o.hangerSpacingIn },
    wallKits: { ...d.wallKits, ...o.wallKits },
    wallKitByWall,
    guardKits: { ...d.guardKits, ...o.guardKits },
    joints,
    // only text lengths (a number would break the key); a copy, never the caller's object (review V1 №4, №7)
    kitLengthIn: Object.fromEntries(
      Object.entries({ ...d.kitLengthIn, ...o.kitLengthIn }).map(([part2, t]) => [part2, Object.fromEntries(Object.entries(t ?? {}).filter(([, v]) => typeof v === "string" && v.trim() !== ""))])
    ),
    woodScrew: { ...d.woodScrew, ...o.woodScrew },
    bendInBySize: { ...d.bendInBySize, ...o.bendInBySize },
    fastenerMetal: { ...d.fastenerMetal, ...o.fastenerMetal },
    // the old single spacing a company set is its aluminum's (Н9: «старое expansionFt читается как шаг алюминия»)
    expansionJointInByMetal: { ...d.expansionJointInByMetal, ...o.expansionJointInByMetal }
  };
  r.woodScrew = { ...r.woodScrew, washer: r.woodScrew.washer === true };
  if (typeof r.sealantByColor !== "boolean") r.sealantByColor = d.sealantByColor;
  if (typeof r.woodScrew.screw !== "string" || !r.woodScrew.screw.trim()) r.woodScrew = { ...r.woodScrew, screw: d.woodScrew.screw };
  if (typeof r.anchor !== "string" || !r.anchor.trim()) r.anchor = d.anchor;
  for (const k of POSITIVE) if (!okPos(r[k])) r[k] = d[k];
  if (o.expansionJointIn !== void 0 && o.expansionJointInByMetal?.aluminum === void 0) r.expansionJointInByMetal = { ...r.expansionJointInByMetal, aluminum: r.expansionJointIn };
  if (typeof r.hangerAtEnds !== "boolean") r.hangerAtEnds = d.hangerAtEnds;
  if (typeof r.dsPerStory !== "boolean") r.dsPerStory = d.dsPerStory;
  if (typeof r.counts17 !== "boolean") r.counts17 = d.counts17;
  if (typeof r.fabricationLine !== "boolean") r.fabricationLine = d.fabricationLine;
  if (typeof r.oneRemoval !== "boolean") r.oneRemoval = d.oneRemoval;
  if (typeof r.removalByStory !== "boolean") r.removalByStory = d.removalByStory;
  if (typeof r.wholeFeet !== "boolean") r.wholeFeet = d.wholeFeet;
  if (!Number.isInteger(r.dsExtensionIn) || r.dsExtensionIn < 0) r.dsExtensionIn = 0;
  if (!Number.isInteger(r.wasteFt) || r.wasteFt < 0) r.wasteFt = d.wasteFt;
  if (!Number.isInteger(r.cutCornerAllowanceIn) || r.cutCornerAllowanceIn < 0) r.cutCornerAllowanceIn = d.cutCornerAllowanceIn;
  if (!Number.isInteger(r.cutCornerOutAllowanceIn) || r.cutCornerOutAllowanceIn < 0) r.cutCornerOutAllowanceIn = d.cutCornerOutAllowanceIn;
  if (!Number.isFinite(r.splashCoilIn) || r.splashCoilIn < 0 || r.splashCoilIn > 120) r.splashCoilIn = d.splashCoilIn;
  const wholeOr = (v, def) => typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : def;
  r.fieldBends = wholeOr(r.fieldBends, d.fieldBends);
  r.solderPointsPerDsJoint = wholeOr(r.solderPointsPerDsJoint, d.solderPointsPerDsJoint);
  r.solderSodaPerJob = wholeOr(r.solderSodaPerJob, d.solderSodaPerJob);
  if (!Array.isArray(r.solderedMaterials) || !r.solderedMaterials.every((m) => typeof m === "string")) r.solderedMaterials = d.solderedMaterials;
  r.expansionJointInByMetal = Object.fromEntries(Object.entries(r.expansionJointInByMetal).map(([k, v]) => [k, okPos(v) ? v : d.expansionJointInByMetal[k]]).filter((e) => okPos(e[1])));
  r.fastenerMetal = Object.fromEntries(Object.entries(r.fastenerMetal).filter(([, v]) => typeof v === "string" && v.trim() !== ""));
  r.bendInDefault = wholeOr(r.bendInDefault, d.bendInDefault);
  if (!DS_ROUND_STEPS_FT.includes(r.dsRoundUpFt)) r.dsRoundUpFt = d.dsRoundUpFt;
  r.bendInBySize = Object.fromEntries(Object.entries(r.bendInBySize).map(([k, v]) => [k, wholeOr(v, d.bendInBySize[k] ?? r.bendInDefault)]));
  const list = (v, def, ok) => Array.isArray(v) && v.every((x) => !!x && typeof x === "object" && Number.isInteger(x.qty) && x.qty >= 0 && ok(x)) ? v : def;
  r.defaultElbowsRound = list(r.defaultElbowsRound, d.defaultElbowsRound, (e) => typeof e.style === "string" && e.style.trim() !== "");
  r.defaultOffsetsRound = list(r.defaultOffsetsRound, d.defaultOffsetsRound, (o2) => Number.isInteger(o2.lengthIn) && o2.lengthIn > 0);
  return r;
}
function defaultHangerKit(profile, mount, byMount = DEFAULT_HANGER_BY_MOUNT) {
  return byMount[profile]?.[mount] ?? "hidden";
}
var WHY_RULES = [
  "sealant_points",
  "solder_points",
  "flux_per_solder",
  "gas_per_points",
  "abrasive_per_points",
  "soda_per_job",
  "rivets_per_joints",
  "ds_joint_screws",
  "ds_screws_per_ds",
  "joint_screws",
  "kit_screws",
  "kit_anchors",
  "hangers_spacing",
  "kit_per_hanger",
  "ds_straps_per_ds",
  "flat_coil_straps",
  "touch_up_per_color",
  "corner_allowance",
  "coil_reserve",
  "bend_in_place",
  "ds_per_story",
  "ds_round_up",
  "ds_sticks",
  "slip_joints",
  "outlet_per_ds",
  "endcap_free_end",
  "splash_guard_inside",
  "splash_guard_outlet",
  "expansion_joint",
  "guard_pieces",
  "adapter_per_bottom",
  "soldering_kit",
  "solder_work"
];
var elbowAngle = (a) => typeof a === "number" && Number.isInteger(a) && a > 0 && a < 180 && a !== DEFAULT_ELBOW_ANGLE ? String(a) : void 0;
var seg = (v) => v.replace(/\./g, "");
var stockKey = (s) => [s.profile, s.size, s.material, ...s.gauge ? [seg(s.gauge)] : [], s.color ?? "-"].join(".");
var stockAttrs = (s) => ({
  profile: s.profile,
  size: s.size,
  material: s.material,
  ...s.gauge ? { gauge: s.gauge } : {},
  ...s.finish ? { finish: s.finish } : {},
  ...s.color ? { color: s.color } : {}
});
var ft = (inches) => inches.div(12);
var FT_NOISE = "0.002";
var wholeFt = (feet) => {
  const up = dec(feet).sub(FT_NOISE).ceil();
  return up.lt(0) ? dec(0) : up;
};
var storyKey = (story) => String(Math.min(Math.max(story, 1), 4));
var painted = (s) => s.finish ? s.finish === "painted" : !!s.color;
function metalOf(material) {
  if (material.startsWith("copper")) return "copper";
  if (material.startsWith("zinc")) return "zinc";
  if (/^(steel|galv|bond)/.test(material)) return "steel";
  return "aluminum";
}
function knownMetal(material) {
  if (!material) return void 0;
  if (material.startsWith("alu")) return "aluminum";
  const m = metalOf(material);
  return m === "aluminum" ? void 0 : m;
}
var CONSUMABLE_PARTS = /* @__PURE__ */ new Set(["screw", "anchor"]);
var METAL_FASTENERS = /* @__PURE__ */ new Set(["screw", "anchor", "flat_coil"]);
var fastenerMetalOf = (material, rules) => material ? rules.fastenerMetal[metalOf(material)] : void 0;
function companyAttrs(p, ctx, rules) {
  if (p.part === "screw" && p.attrs?.screw === WOOD_SCREW)
    return { ...p.attrs, screw: rules.woodScrew.screw, ...rules.woodScrew.washer ? { washer: "washer" } : {} };
  if (p.part === "anchor" && p.attrs?.anchor === "masonry") return { ...p.attrs, anchor: rules.anchor };
  const len = ctx.gutter ? rules.kitLengthIn[p.part]?.[ctx.gutter.size] : void 0;
  return len ? { ...p.attrs ?? {}, lengthIn: len } : { ...p.attrs ?? {} };
}
function kitPart(p, ctx, rules) {
  const fm = METAL_FASTENERS.has(p.part) ? fastenerMetalOf(ctx.gutter?.material ?? ctx.ds?.material, rules) : void 0;
  const attrs = {
    ...fm ? { metal: fm } : {},
    ...companyAttrs(p, ctx, rules),
    ...p.byKit && ctx.kitId ? { [p.part]: ctx.kitId } : {},
    ...p.bySize && ctx.gutter ? { profile: ctx.gutter.profile, size: ctx.gutter.size, metal: metalOf(ctx.gutter.material) } : {},
    ...p.byDs && ctx.ds ? { shape: ctx.ds.shape, size: ctx.ds.size, metal: metalOf(ctx.ds.material) } : {}
  };
  const part2 = p.made ? `${p.part}_made` : p.part;
  const key = [part2, ...Object.keys(attrs).sort().map((k) => seg(attrs[k]))].join(".");
  return { key, attrs: { part: part2, ...attrs } };
}
var RATE = /^(per|per[A-Z]\w*|spacingIn|stickIn|stepFt|everyIn|pieceIn|reserveFt|sectionIn|atEnds|outIn|inIn)$/;
function mergeWhy(into, w) {
  if (!w) return into;
  const copy = (x) => ({ ...x, params: { ...x.params } });
  if (!into) return copy(w);
  const fits = (x) => x.rule === w.rule && x.setting === w.setting && Object.entries(w.params).every(([k, v]) => !(k in x.params) || (typeof v === "number" && typeof x.params[k] === "number" && !RATE.test(k) || x.params[k] === v));
  const t = [into, ...into.also ?? []].find(fits);
  if (!t) {
    (into.also ??= []).push(copy(w));
    return into;
  }
  for (const [k, v] of Object.entries(w.params)) {
    const c = t.params[k];
    t.params[k] = typeof v === "number" && typeof c === "number" && !RATE.test(k) ? c + v : c ?? v;
  }
  return into;
}
var withParams = (w, more, setting) => w ? { ...w, params: { ...w.params, ...more }, ...setting ? { setting } : {} } : void 0;
var Acc = class {
  m = /* @__PURE__ */ new Map();
  add(p, q, why) {
    const cur = this.m.get(p.key);
    if (cur) {
      cur._q = cur._q.add(dec(q));
      const w = mergeWhy(cur.why, why);
      if (w) cur.why = w;
    } else this.m.set(p.key, { ...p, qty: "", _q: dec(q), ...why ? { why: mergeWhy(void 0, why) } : {} });
  }
  list() {
    const order = (s) => GUTTER_SECTIONS.indexOf(s);
    return [...this.m.values()].filter((p) => !p._q.isZero()).map(({ _q, ...p }) => ({ ...p, qty: _q.toString() })).sort((a, b) => order(a.section) - order(b.section) || a.key.localeCompare(b.key));
  }
};
function typedHeightIn(ds) {
  const w = typeof ds.heightIn === "number" && Number.isFinite(ds.heightIn) ? Math.round(ds.heightIn) : 0;
  return w > 0 ? w : void 0;
}
function downspoutLengthIn(ds, story, rules) {
  const typed = rules.dsPerStory ? typedHeightIn(ds) : ds.heightIn;
  if (typed !== void 0) return typed + rules.dsExtensionIn;
  const st = dsStoryOf(ds, story);
  const stories = rules.dsPerStory ? dsStoriesDown(ds, st) : ds.bottom.kind === "lower_roof" ? Math.max(st - 1, 0) : st;
  return stories * rules.storyHeightIn + rules.dsExtensionIn;
}
var DS_PIECE_IN = 120;
function downspoutNeedIn(ds, runStory) {
  return typedHeightIn(ds) ?? dsStoriesDown(ds, dsStoryOf(ds, runStory)) * DS_PIECE_IN;
}
function downspoutOrderIn(ds, runStory) {
  return Math.ceil(downspoutNeedIn(ds, runStory) / DS_PIECE_IN) * DS_PIECE_IN;
}
function dsStoriesDown(ds, story) {
  return ds.bottom.kind === "lower_roof" ? Math.max(story - 1, 1) : story;
}
function dsStoryOf(ds, runStory) {
  return typeof ds.story === "number" && Number.isInteger(ds.story) && ds.story >= 1 && ds.story <= 4 ? ds.story : runStory;
}
function dsKindSticks(pipes, loose, stickIn, shareOffcuts = true) {
  if (!okPos(stickIn)) throw new Error("stick length must be whole inches > 0");
  const of = (p) => Math.ceil(p.needIn / stickIn);
  const off = (p) => of(p) * stickIn - p.needIn;
  const sticks = pipes.reduce((n, p) => n + of(p), 0);
  if (!shareOffcuts) return sticks + pipes.reduce((n, p) => n + (p.extIn > off(p) ? Math.ceil(p.extIn / stickIn) : 0), 0) + downspoutSticks([...loose], stickIn, false);
  return sticks + downspoutSticks([...pipes.map((p) => p.extIn), ...loose], stickIn, true, pipes.map(off).filter((x) => x > 0));
}
function downspoutSticks(lengthsIn, stickIn, shareOffcuts = true, offcuts = []) {
  if (!okPos(stickIn)) throw new Error("stick length must be whole inches > 0");
  lengthsIn = lengthsIn.map((l) => Math.max(0, Math.round(l)));
  if (!shareOffcuts) return lengthsIn.reduce((n, l) => n + Math.ceil(l / stickIn), 0);
  let sticks = 0;
  const rest = [];
  for (const l of lengthsIn) {
    sticks += Math.floor(l / stickIn);
    const r = l % stickIn;
    if (r > 0) rest.push(r);
  }
  const free = [...offcuts].sort((a, b) => a - b);
  for (const r of rest.sort((a, b) => b - a)) {
    const i = free.findIndex((f) => f >= r);
    if (i >= 0) free[i] = free[i] - r;
    else {
      sticks += 1;
      free.push(stickIn - r);
    }
  }
  return sticks;
}
function purchaseQty(qty, packSize) {
  const p = dec(packSize);
  if (!p.gt(0)) throw new Error("pack size must be > 0");
  const q = dec(qty);
  if (q.isNegative()) throw new Error("quantity must be \u2265 0");
  return q.div(p).ceil();
}
function outletSplashRun(ds, runs) {
  if (!ds.outletOnly || ds.install === false || !ds.splashGuardOn) return void 0;
  const r = runs.get(ds.splashGuardOn);
  return r && r.install !== false && r.size ? r : void 0;
}
var GUTTER_PARTS_VERSION = "19";
function bendOf(ds) {
  if (ds.elbowBend === "field" || ds.elbowBend === "ready") return ds.elbowBend;
  return ds.shape === "rect" && ds.dsStyle === "plain" && ds.elbows === void 0 ? "field" : "ready";
}
function defaultElbowsFor(ds, rules = DEFAULT_GUTTER_RULES) {
  const of = (list) => intoDrain(ds, rules) ? list.map((e) => ({ ...e, qty: Math.min(e.qty, DRAIN_ELBOWS) })) : list;
  if (ds.shape === "round") return of(rules.defaultElbowsRound);
  if (bendOf({ ...ds, elbows: void 0 }) === "field") return rules.fieldBends > 0 ? of([{ style: "A", qty: rules.fieldBends }]) : [];
  return ds.dsStyle === "corrugated" ? of(rules.defaultElbows) : rules.defaultElbowsPlain;
}
var intoDrain = (ds, rules) => rules.counts17 && ds.bottom?.kind === "drain";
var DRAIN_ELBOWS = 2;
var DRAIN_OFFSET_IN = 1;
function defaultOffsetsFor(ds, rules = DEFAULT_GUTTER_RULES) {
  if (intoDrain(ds, rules)) return [{ lengthIn: DRAIN_OFFSET_IN, qty: 1 }];
  return ds.shape === "round" ? rules.defaultOffsetsRound : [];
}
function fieldBendOf(ds, rules = DEFAULT_GUTTER_RULES) {
  const perBendIn = Object.prototype.hasOwnProperty.call(rules.bendInBySize, ds.size) ? rules.bendInBySize[ds.size] : rules.bendInDefault;
  if (bendOf(ds) !== "field") return { bends: 0, perBendIn, offsetIn: 0, addedIn: 0 };
  let bends = 0;
  let offsetIn = 0;
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
  for (const e of fieldElbowsOf(ds, rules)) bends += num(e.qty);
  for (const o of ds.offsets ?? defaultOffsetsFor(ds, rules)) {
    const q = num(o.qty);
    if (q <= 0) continue;
    bends += 2 * q;
    offsetIn += num(o.lengthIn) * q;
  }
  return { bends, perBendIn, offsetIn, addedIn: bends * perBendIn + offsetIn };
}
function fieldElbowsOf(ds, rules = DEFAULT_GUTTER_RULES) {
  const own = (ds.elbows ?? []).filter((e) => typeof e.qty === "number" && Number.isFinite(e.qty) && e.qty > 0);
  return own.length ? own : defaultElbowsFor(ds, rules);
}
function dsRoundedIn(lengthIn, stepFt) {
  const step = stepFt * 12;
  return step > 0 ? Math.ceil(lengthIn / step) * step : lengthIn;
}
function computeGutterParts(input, over) {
  const rules = resolveGutterRules(over);
  const acc = new Acc();
  const advice = [];
  const whole = (id, field, v) => {
    if (v === void 0) return v;
    const w = Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    if (w !== v) advice.push({ code: "input_fixed", id, field });
    return w;
  };
  const spacingOrNone = (id, v) => {
    if (v === void 0 || okPos(v)) return v;
    advice.push({ code: "input_fixed", id, field: "hangerSpacingIn" });
    return void 0;
  };
  const storey = (id, v) => {
    if (Number.isInteger(v) && v >= 1) return v;
    advice.push({ code: "input_fixed", id, field: "story" });
    return 1;
  };
  input = {
    ...input,
    runs: input.runs.map((r) => ({ ...r, story: storey(r.id, r.story), lengthIn: whole(r.id, "lengthIn", r.lengthIn), guardsIn: whole(r.id, "guardsIn", r.guardsIn), hangerSpacingIn: spacingOrNone(r.id, r.hangerSpacingIn) })),
    downspouts: input.downspouts.map((d) => ({ ...d, heightIn: rules.dsPerStory && !d.heightIn ? void 0 : whole(d.id, "heightIn", d.heightIn), bottom: { ...d.bottom, lengthIn: whole(d.id, "bottom.lengthIn", d.bottom.lengthIn) } })),
    chains: input.chains?.map((c) => ({ ...c, story: storey(c.id, c.story), lengthIn: whole(c.id, "lengthIn", c.lengthIn) }))
  };
  const allRuns = new Map(input.runs.map((r) => [r.id, r]));
  const goneRuns = input.runs.filter((r) => r.install === false);
  const goneRunIds = new Set(goneRuns.map((r) => r.id));
  const goneCorners = new Set(goneRuns.flatMap((r) => r.ends.flatMap((e) => e.kind === "corner" ? [e.cornerId] : [])));
  const goneDs = input.downspouts.filter((d) => d.install === false || goneRunIds.has(d.runId));
  const goneDsIds = new Set(goneDs.map((d) => d.id));
  const tornRuns = [...input.runs.filter((r) => r.install !== false && r.tearOff), ...goneRuns];
  const tornDs = [...input.downspouts.filter((d) => !goneDsIds.has(d.id) && d.tearOff), ...goneDs];
  const goneChains = (input.chains ?? []).filter((c) => c.install === false || goneRunIds.has(c.runId));
  const tornChains = [...(input.chains ?? []).filter((c) => !goneChains.includes(c) && c.tearOff), ...goneChains].filter((c) => allRuns.has(c.runId));
  if (goneRuns.length || goneDs.length || goneChains.length)
    input = {
      ...input,
      runs: input.runs.filter((r) => !goneRunIds.has(r.id)).map((r) => r.ends.some((e) => e.kind === "corner" && goneCorners.has(e.cornerId)) ? { ...r, ends: r.ends.map((e) => e.kind === "corner" && goneCorners.has(e.cornerId) ? { kind: "cap" } : e) } : r),
      corners: input.corners.filter((c) => !goneCorners.has(c.id)),
      downspouts: input.downspouts.filter((d) => !goneDsIds.has(d.id)),
      chains: input.chains?.filter((c) => !goneChains.includes(c)),
      wyes: input.wyes?.filter((w) => !w.dsIds.some((id) => goneDsIds.has(id)))
    };
  const runs = new Map(input.runs.map((r) => [r.id, r]));
  const corners = new Map(input.corners.map((c) => [c.id, c]));
  const sealantPts = /* @__PURE__ */ new Map();
  let solderPts = 0;
  const sealantWhy = /* @__PURE__ */ new Map();
  let solderWhy;
  const JW = {
    section: ["sections", "perSection"],
    endcap: ["endcaps", "perEndcap"],
    outlet: ["outlets", "perOutlet"],
    ds: ["dsJoints", "perDsJoint"],
    corner_prefab: ["prefabCorners", "perPrefabCorner"],
    corner_cut: ["cutCorners", "perCutCorner"],
    corner_strip: ["stripCorners", "perStripCorner"]
  };
  const paintColors = /* @__PURE__ */ new Set();
  const paintOf = (x) => {
    if (rules.counts17 && painted(x) && x.color) paintColors.add(x.color);
  };
  const soldered = (material) => rules.solderedMaterials.includes(material) || rules.solderedMaterials.includes(knownMetal(material) ?? "");
  const seal = (color, cnt, per, n, each) => {
    const sc = rules.sealantByColor ? color : "-";
    sealantPts.set(sc, (sealantPts.get(sc) ?? 0) + each * n);
    sealantWhy.set(sc, mergeWhy(sealantWhy.get(sc), { rule: "sealant_points", params: { [cnt]: n, [per]: each, points: each * n } }));
  };
  const joint = (kind, s, n = 1, of = {}, solderN = n) => {
    if (n <= 0) return;
    const j = rules.joints[kind];
    const finish = painted(s) ? "painted" : "mill";
    const metal = metalOf(s.material);
    const color = finish === "painted" && s.color ? s.color : "-";
    const [cnt, per] = JW[kind] ?? [`${kind}s`, `per_${kind}`];
    const screwed = kind === "ds" ? rules.dsJoin === "screw" : rules.gutterJoin === "screw";
    const use = rules.joinInEstimate ? "both" : "purchase";
    const perDs = kind === "ds" && !rules.counts17 ? rules.dsScrewsPerDs : 0;
    if (screwed && (j.rivets > 0 || perDs > 0)) {
      const fm = fastenerMetalOf(s.material, rules);
      const tint = rules.joinColored && color !== "-" ? { finish, color } : void 0;
      const per2 = perDs > 0;
      const qty = per2 ? perDs : j.rivets * n;
      acc.add(
        { key: [fm ? `screw.${seg(fm)}.8x05` : "screw.8x05", ...tint ? [tint.color] : []].join("."), section: "consumables", unit: "ea", use, kind: "material", attrs: { part: "screw", ...fm ? { metal: fm } : {}, screw: "8x0.5", ...tint ?? {} } },
        qty,
        per2 ? { rule: "ds_screws_per_ds", params: { downspouts: 1, screws: qty }, setting: "dsScrewsPerDs" } : kind === "ds" ? { rule: "ds_joint_screws", params: { joints: n, perJoint: j.rivets, screws: j.rivets * n, ...of }, setting: "dsJoin" } : { rule: "joint_screws", params: { [cnt]: n, perJoint: j.rivets, screws: j.rivets * n }, setting: "gutterJoin" }
      );
    } else if (!screwed && j.rivets > 0) {
      acc.add(
        { key: `rivet.42.${metal}.${finish}.${color}`, section: "consumables", unit: "ea", use, kind: "material", attrs: { part: "rivet", rivet: "42", material: metal, finish, ...color !== "-" ? { color } : {} } },
        j.rivets * n,
        { rule: "rivets_per_joints", params: { [cnt]: n, [per]: j.rivets, rivets: j.rivets * n, ...of }, setting: "joints" }
      );
    }
    if (soldered(s.material)) {
      const pts = kind === "ds" ? screwed ? 0 : rules.solderPointsPerDsJoint : j.solder ?? j.sealant;
      solderPts += pts * solderN;
      if (pts > 0) solderWhy = mergeWhy(solderWhy, { rule: "solder_points", params: { [cnt]: solderN, [per]: pts, points: pts * solderN }, ...kind === "ds" ? { setting: "solderPointsPerDsJoint" } : {} });
    } else if (j.sealant > 0) seal(color, cnt, per, n, j.sealant);
    if (j.paint && finish === "painted" && s.color) paintColors.add(s.color);
  };
  const kitWhy = (p, n, h) => {
    if (p.use === "both" || p.made || p.part === "hanger") return h.main(n * p.per);
    if (p.part === "screw") return { rule: "kit_screws", params: { part: h.host, screw: p.attrs?.screw ?? "-", units: n, perUnit: p.per, screws: n * p.per }, ...p.attrs?.screw === WOOD_SCREW ? { setting: "woodScrew" } : {} };
    if (p.part === "anchor") return { rule: "kit_anchors", params: { wall: h.wall ?? "-", units: n, perUnit: p.per, anchors: n * p.per }, setting: "anchor" };
    return { rule: "kit_per_hanger", params: { part: p.part, hangers: n, per: p.per } };
  };
  const kitParts = (parts, section, n, ctx, strips2, dsId, host) => {
    for (const p of parts) {
      if (ctx.ds && rules.counts17 && p.part === "screw" && p.attrs?.screw === "8x0.5") continue;
      if (ctx.ds && rules.dsJoin === "screw" && rules.dsScrewsPerDs > 0 && p.part === "screw" && p.attrs?.screw === "8x0.5") continue;
      const wallUp = !!host?.toEstimate && (p.part === "screw" && p.attrs?.screw === WOOD_SCREW || p.part === "anchor");
      const made = kitPart(wallUp ? { ...p, attrs: { ...p.attrs, fastens: "ds" } } : p, ctx, rules);
      const tint = p.byColor && ctx.ds?.color && painted(ctx.ds) ? { finish: "painted", color: ctx.ds.color } : void 0;
      const { key, attrs } = tint ? { key: `${made.key}.${tint.color}`, attrs: { ...made.attrs, ...tint } } : made;
      const use = tint ? rules.joinInEstimate ? "both" : "purchase" : wallUp ? "both" : p.use ?? "purchase";
      if (p.stripInBySize) {
        const per = ctx.ds ? p.stripInBySize[ctx.ds.size] : void 0;
        if (per === void 0 || !strips2) {
          if (ctx.ds && dsId) advice.push({ code: "strip_size_unknown", downspoutId: dsId, size: ctx.ds.size });
          continue;
        }
        const cur = strips2.get(key);
        const inches = dec(per).mul(p.per).mul(dec(n));
        const straps = dec(n).mul(p.per).toNumber();
        if (cur) {
          cur.inches = cur.inches.add(inches);
          cur.straps += straps;
        } else strips2.set(key, { attrs, inches, straps, perStrapIn: per });
        continue;
      }
      acc.add({ key, section: CONSUMABLE_PARTS.has(p.part) ? "consumables" : section, unit: "ea", use, kind: "material", attrs, ...p.made ? { made: true } : {} }, dec(n).mul(p.per), host ? kitWhy(p, dec(n).toNumber(), host) : void 0);
    }
  };
  const purchaseIn = /* @__PURE__ */ new Map();
  const addPurchase = (s, inches, from) => {
    const k = stockKey(s);
    const cur = purchaseIn.get(k) ?? { stock: s, inches: dec(0), drawnIn: 0, cornersIn: 0, splashIn: 0, runs: 0, outN: 0, inN: 0 };
    purchaseIn.set(k, cur);
    cur.inches = cur.inches.add(dec(inches));
    const n = dec(inches).toNumber();
    if (from === "run") {
      cur.drawnIn += n;
      cur.runs += 1;
    } else if (from === "splash") cur.splashIn += n;
    else {
      cur.cornersIn += n;
      if (from === "out") cur.outN += 1;
      else cur.inN += 1;
    }
  };
  const endOutlets = /* @__PURE__ */ new Map();
  for (const ds of input.downspouts) {
    if (!ds.endOutlet) continue;
    const run = runs.get(ds.runId);
    const i = ds.endOutlet === "start" ? 0 : 1;
    const k = `${ds.runId}:${i}`;
    if (!run) continue;
    if (run.ends[i].kind !== "cap") advice.push({ code: "end_outlet_not_cap", downspoutId: ds.id });
    else if (endOutlets.has(k)) advice.push({ code: "end_outlet_taken", downspoutId: ds.id });
    else endOutlets.set(k, ds.id);
  }
  for (const r of input.runs) {
    const len = dec(r.lengthIn);
    acc.add({ key: `gutter.${stockKey(r)}`, section: "gutter", unit: "ft", use: "estimate", kind: "material", attrs: stockAttrs(r) }, ft(len));
    addPurchase(r, len, "run");
    if (!rules.seamless) {
      const joins = Math.max(Math.ceil(r.lengthIn / rules.sectionLengthIn) - 1, 0);
      if (joins > 0) {
        acc.add({ key: `slipjoint.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "slip_joint" } }, joins, { rule: "slip_joints", params: { sections: joins + 1, sectionIn: rules.sectionLengthIn, joints: joins }, setting: "sectionLengthIn" });
        joint("section", r, joins);
      }
    }
    r.ends.forEach((e, i) => {
      if (e.kind === "corner" && !corners.has(e.cornerId)) advice.push({ code: "corner_missing", runId: r.id, cornerId: e.cornerId });
      if (e.kind !== "cap" || endOutlets.has(`${r.id}:${i}`)) return;
      if (rules.sidedCapProfiles.includes(r.profile)) {
        const side = i === 0 === (r.houseSide === "R") ? "R" : "L";
        acc.add({ key: `endcap.${side}.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "end_cap", side } }, 1, { rule: "endcap_free_end", params: { side, ends: 1 } });
      } else {
        acc.add({ key: `endcap.-.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "end_cap" } }, 1, { rule: "endcap_free_end", params: { side: "-", ends: 1 } });
      }
      joint("endcap", r);
    });
    const kit = rules.hangerKits[r.hanger];
    const spacing = [r.hangerSpacingIn, rules.hangerSpacingIn[r.hanger], kit?.spacingIn].find(okPos) ?? 24;
    const hangers = len.gt(0) ? rules.hangerAtEnds ? len.div(spacing).floor().add(1) : len.div(spacing).ceil() : dec(0);
    const hangerWhy = (h) => ({ rule: "hangers_spacing", params: { runs: 1, lengthIn: r.lengthIn, spacingIn: spacing, atEnds: rules.hangerAtEnds ? 1 : 0, hangers: h }, setting: "hangerSpacingIn" });
    const hn = hangers.toNumber();
    if (kit) kitParts(kit.parts, "fasteners", hangers, { gutter: r, kitId: r.hanger }, void 0, void 0, { main: hangerWhy, host: "hanger" });
    else {
      advice.push({ code: "hanger_kit_unknown", runId: r.id, hanger: r.hanger });
      acc.add({ key: `hanger.${seg(r.hanger)}.${r.profile}.${r.size}`, section: "fasteners", unit: "ea", use: "both", kind: "material", attrs: { part: "hanger", hanger: r.hanger, profile: r.profile, size: r.size } }, hangers, hangerWhy(hn));
    }
    if (r.wedges) acc.add({ key: `wedge.${r.profile}.${r.size}`, section: "fasteners", unit: "ea", use: "purchase", kind: "material", attrs: { part: "wedge", profile: r.profile, size: r.size } }, hangers, { rule: "kit_per_hanger", params: { part: "wedge", hangers: hn, per: 1 } });
    let coveredIn = 0;
    if (r.guardsIn && r.guardsIn > 0) {
      const g = Math.min(r.guardsIn, r.lengthIn);
      coveredIn = g;
      const type = r.guardType ?? rules.defaultGuard;
      acc.add({ key: `guard.${type}.${r.profile}.${r.size}`, section: "guards", unit: "ft", use: "estimate", kind: "material", attrs: { guard: type, profile: r.profile, size: r.size } }, ft(dec(g)));
      const gk = rules.guardKits[type];
      if (gk && okPos(gk.pieceIn)) {
        const pieces = Math.ceil(g / gk.pieceIn);
        const guardWhy = (n) => ({ rule: "guard_pieces", params: { runs: 1, coveredIn: g, pieceIn: gk.pieceIn, pieces: n } });
        acc.add({ key: `guardpiece.${type}.${r.profile}.${r.size}`, section: "guards", unit: "ea", use: "purchase", kind: "material", attrs: { part: "guard", guard: type, profile: r.profile, size: r.size, lengthIn: String(gk.pieceIn) } }, pieces, guardWhy(pieces));
        kitParts(gk.parts, "guards", pieces, { gutter: r }, void 0, void 0, { main: guardWhy, host: "guard" });
      } else advice.push({ code: "guard_kit_unknown", runId: r.id, guard: type });
    }
    acc.add({ key: `labor.install.story${storyKey(r.story)}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "install", story: storyKey(r.story) } }, ft(len));
    if (coveredIn > 0) acc.add({ key: "labor.guard_install", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "guard_install" } }, ft(dec(coveredIn)));
    if (rules.fabricationLine && rules.seamless) acc.add({ key: "labor.fabricate", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "fabricate" } }, ft(len));
    paintOf(r);
    if (kit?.laborWork) acc.add({ key: `labor.${kit.laborWork}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: kit.laborWork } }, ft(len));
    const m = metalOf(r.material);
    const every = m === "aluminum" && !r.material.startsWith("alu") ? void 0 : rules.expansionJointInByMetal[m];
    if (every && r.lengthIn > every) {
      const n = Math.ceil(r.lengthIn / every) - 1;
      advice.push({ code: "expansion_joint", runId: r.id, joints: n });
      if (rules.expansionJointPart) acc.add({ key: `expjoint.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "expansion_joint" } }, n, { rule: "expansion_joint", params: { runs: 1, lengthIn: r.lengthIn, everyIn: every, joints: n }, setting: "expansionJointInByMetal" });
    }
  }
  for (const c of input.corners) {
    if (c.method === "prefab") {
      acc.add({ key: `corner.${c.kind}.${stockKey(c)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(c), part: "miter", corner: c.kind } }, 1);
      joint("corner_prefab", c);
    } else {
      if (c.method === "strip") acc.add({ key: `stripmiter.${stockKey(c)}`, section: "corners_caps", unit: "ea", use: "purchase", kind: "material", attrs: { ...stockAttrs(c), part: "strip_miter" } }, 1);
      acc.add({ key: "labor.corner_cut", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "corner_cut" } }, 1);
      addPurchase(c, c.kind === "out" ? rules.cutCornerOutAllowanceIn : rules.cutCornerAllowanceIn, c.kind === "out" ? "out" : "in");
      joint(c.method === "strip" ? "corner_strip" : "corner_cut", c);
    }
    if (c.splashGuard) {
      acc.add({ key: `splashguard.${c.profile}.${c.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_guard", profile: c.profile, size: c.size } }, 1, { rule: "splash_guard_inside", params: { corners: 1 } });
      if (rules.splashCoilIn > 0) addPurchase(c, rules.splashCoilIn, "splash");
    }
  }
  const dsPerRun = /* @__PURE__ */ new Map();
  const sticksByKind = /* @__PURE__ */ new Map();
  const kindSticks = (key, attrs) => {
    const k = sticksByKind.get(key) ?? { attrs: { ...attrs, stickIn: String(rules.dsStickIn) }, pipes: [], loose: [] };
    sticksByKind.set(key, k);
    return k;
  };
  const strips = /* @__PURE__ */ new Map();
  for (const ds of input.downspouts) {
    const run = runs.get(ds.runId);
    const own = ds.outlet && ds.outlet.size && !ds.endOutlet && !(ds.shape === "round" && ds.outlet.shape !== "round") ? ds.outlet : void 0;
    const oShape = own?.shape ?? ds.shape;
    const oSize = own?.size ?? ds.size;
    if (!run) {
      advice.push({ code: "downspout_without_run", downspoutId: ds.id });
      continue;
    }
    dsPerRun.set(run.id, (dsPerRun.get(run.id) ?? 0) + 1);
    const outlet = () => {
      if (ds.endOutlet && endOutlets.get(`${run.id}:${ds.endOutlet === "start" ? 0 : 1}`) === ds.id) {
        acc.add({ key: `endoutlet.${stockKey(run)}.${ds.shape}.${ds.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(run), part: "end_outlet", gutterSize: run.size, shape: ds.shape, size: ds.size } }, 1, { rule: "outlet_per_ds", params: { downspouts: 1 } });
      } else {
        acc.add({ key: `outlet.${stockKey(run)}.${oShape}.${oSize}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(run), part: "outlet", gutterSize: run.size, shape: oShape, size: oSize } }, 1, { rule: "outlet_per_ds", params: { downspouts: 1 } });
      }
      joint("outlet", run);
    };
    if (ds.outletOnly) {
      outlet();
      if (ds.outletScreen) acc.add({ key: `outletscreen.${oShape}.${oSize}`, section: "guards", unit: "ea", use: "both", kind: "material", attrs: { part: "outlet_screen", shape: oShape, size: oSize } }, 1);
      if (!rules.counts17) acc.add({ key: "labor.outlet_cut", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "outlet_cut" } }, 1);
      const below = outletSplashRun(ds, runs);
      if (below) {
        acc.add({ key: `splashguard.${below.profile}.${below.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_guard", profile: below.profile, size: below.size } }, 1, { rule: "splash_guard_outlet", params: { outlets: 1 } });
        if (rules.splashCoilIn > 0) addPurchase(below, rules.splashCoilIn, "splash");
      }
      continue;
    }
    if (ds.bottom.kind === "lower_roof" && dsStoryOf(ds, run.story) <= 1 && typedHeightIn(ds) === void 0) advice.push({ code: "lower_roof_from_first_story", downspoutId: ds.id });
    const lenIn = downspoutLengthIn(ds, run.story, rules);
    const fb = fieldBendOf(ds, rules);
    const pipeIn = lenIn + fb.addedIn;
    const needIn = downspoutNeedIn(ds, run.story);
    const orderIn = rules.dsPerStory ? downspoutOrderIn(ds, run.story) : dsRoundedIn(pipeIn, rules.dsRoundUpFt);
    paintOf(ds);
    const sz = [ds.shape, ds.size, ...ds.dsStyle ? [ds.dsStyle] : []].join(".");
    const color = ds.color ?? "-";
    const dsAttrs = { shape: ds.shape, size: ds.size, ...ds.dsStyle ? { dsStyle: ds.dsStyle } : {}, material: ds.material, ...ds.gauge ? { gauge: ds.gauge } : {}, ...ds.finish ? { finish: ds.finish } : {}, ...ds.color ? { color: ds.color } : {} };
    const dsKey = [sz, ds.material, ...ds.gauge ? [seg(ds.gauge)] : [], color].join(".");
    acc.add(
      { key: `ds.${dsKey}`, section: "downspouts", unit: "ft", use: "estimate", kind: "material", attrs: dsAttrs },
      ft(dec(orderIn)),
      // every downspout of the line says it (one that needed no rounding too): the reason's feet are always the line's (§2.13)
      rules.dsPerStory ? { rule: "ds_per_story", params: { downspouts: 1, lengthIn: pipeIn, stepFt: DS_PIECE_IN / 12, ft: orderIn / 12 } } : rules.dsRoundUpFt > 1 ? { rule: "ds_round_up", params: { downspouts: 1, lengthIn: pipeIn, stepFt: rules.dsRoundUpFt, ft: orderIn / 12 }, setting: "dsRoundUpFt" } : void 0
    );
    const ext = ds.bottom.kind === "extension" && (ds.bottom.lengthIn ?? 0) > 0 ? ds.bottom.lengthIn : 0;
    const extColor = ds.bottom.color;
    const extOwn = ext > 0 && (!extColor || extColor === ds.color);
    kindSticks(dsKey, dsAttrs).pipes.push({ needIn, pipeIn, extIn: extOwn ? ext : 0 });
    if (ext > 0 && !extOwn) kindSticks([sz, ds.material, ...ds.gauge ? [seg(ds.gauge)] : [], extColor].join("."), { ...dsAttrs, color: extColor }).loose.push(ext);
    if (fb.bends > 0 && rules.bentDsSealant > 0 && !soldered(ds.material)) seal(painted(ds) && ds.color ? ds.color : "-", "bentDownspouts", "perBentDownspout", 1, rules.bentDsSealant);
    if (fb.bends > 0)
      acc.add(
        { key: "labor.bend", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "bend" } },
        fb.bends,
        { rule: "bend_in_place", params: { downspouts: 1, bends: fb.bends, perBendIn: fb.perBendIn, addedIn: fb.addedIn }, setting: "bendInBySize" }
      );
    const wall = ds.wall ?? rules.defaultWall;
    const wallKitId = rules.wallKitByWall[ds.shape]?.[wall] ?? wall;
    const wk = rules.wallKits[wallKitId];
    const fasteners = Math.max(1, Math.ceil(lenIn / rules.dsFastenerSpacingIn));
    if (wk) kitParts(wk.parts, "fasteners", fasteners, { ds }, strips, ds.id, { main: (n) => ({ rule: "ds_straps_per_ds", params: { downspouts: 1, lengthIn: lenIn, everyIn: rules.dsFastenerSpacingIn, straps: n }, setting: "dsFastenerSpacingIn" }), host: wk.parts.find((x) => x.use === "both" || x.made)?.part ?? (wk.parts.some((x) => x.stripInBySize) ? "flat_coil" : "ds_strap"), wall, toEstimate: rules.wallFastenersInEstimate });
    else advice.push({ code: "wall_kit_unknown", downspoutId: ds.id, wall });
    outlet();
    let pieces = Math.ceil((rules.dsPerStory ? needIn : pipeIn) / rules.dsStickIn);
    let solderN = pieces;
    const of = {};
    if (rules.counts17) {
      pieces = Math.max(pieces - 1, 0);
      if (pieces > 0) of.sticks = pieces;
      const strap = wk?.parts.some((p) => p.part === "screw" && p.attrs?.screw === "8x0.5") ? fasteners : 0;
      if (strap > 0) {
        of.straps = strap;
        pieces += strap;
      }
    }
    const count = (what, n) => {
      pieces += n;
      solderN += n;
      if (rules.counts17) of[what] = (of[what] ?? 0) + n;
    };
    const ready = bendOf(ds) === "ready";
    for (const e of ready ? ds.elbows ?? defaultElbowsFor(ds, rules) : []) {
      if (e.qty <= 0) continue;
      count("elbows", e.qty);
      const angle = ds.shape === "rect" ? elbowAngle(e.angle) : void 0;
      acc.add({ key: angle ? `elbow.${e.style}.a${angle}.${dsKey}` : `elbow.${e.style}.${dsKey}`, section: "downspouts", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "elbow", style: e.style }, ...angle ? { orderAttrs: { angle } } : {} }, e.qty);
    }
    for (const o of ready ? ds.offsets ?? defaultOffsetsFor(ds, rules) : []) {
      if (o.qty <= 0) continue;
      count("offsets", o.qty);
      const std = rules.stdOffsetsIn.includes(o.lengthIn);
      const b2 = ds.shape === "rect" && o.style === "B";
      acc.add({ key: b2 ? `offset.B.${o.lengthIn}.${dsKey}` : `offset.${o.lengthIn}.${dsKey}`, section: "downspouts", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "offset", lengthIn: String(o.lengthIn), ...std ? {} : { custom: "1" } }, ...b2 ? { orderAttrs: { offsetStyle: "B" } } : {} }, o.qty);
    }
    for (const rd of ds.reducers ?? []) {
      if (rd.qty <= 0) continue;
      count("reducers", rd.qty);
      acc.add({ key: `reducer.${rd.to}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "reducer", to: rd.to } }, rd.qty);
    }
    const head = ds.head ?? (ds.funnel ? "funnel" : void 0);
    if (head === "funnel") acc.add({ key: `funnel.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "funnel" } }, 1);
    if (head === "conductor" && rules.counts17) acc.add({ key: `leaderhead.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "leader_head" } }, 1);
    else if (head === "conductor") acc.add({ key: `conductorhead.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "conductor_head" } }, 1);
    if (head === "y_funnel") {
      if (ds.shape === "rect" && ds.dsStyle === "corrugated") acc.add({ key: `yfunnel.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "y_funnel" } }, 1);
      else advice.push({ code: "input_fixed", id: ds.id, field: "head" });
    }
    if (LEADER_HEADS.includes(head ?? "")) acc.add({ key: `leaderhead.${head}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "leader_head", head } }, 1);
    if (ds.diverter) acc.add({ key: `diverter.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "diverter" } }, 1);
    if (ds.eaveBox) acc.add({ key: `eavebox.${ds.eaveBox}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "eave_box", eaveBox: ds.eaveBox } }, 1);
    if (ds.outletScreen) acc.add({ key: `outletscreen.${oShape}.${oSize}`, section: "guards", unit: "ea", use: "both", kind: "material", attrs: { part: "outlet_screen", shape: oShape, size: oSize } }, 1);
    const b = ds.bottom;
    const bc = b.color ? `.${b.color}` : "";
    const bAttrs = { shape: ds.shape, size: ds.size, ...b.color ? { color: b.color } : {} };
    if (b.kind === "extension" && rules.counts17) {
      const kind = ds.dsStyle ? `.${ds.dsStyle}` : "";
      acc.add({ key: `bottom.extension.${ds.shape}.${ds.size}${kind}${bc}${ext > 0 ? "" : ".nolen"}`, section: "ds_bottom", unit: "ea", use: ext > 0 ? "estimate" : "both", kind: "material", attrs: { part: b.kind, ...bAttrs }, ...ext > 0 ? { made: true } : {}, ...ds.dsStyle ? { orderAttrs: { dsStyle: ds.dsStyle } } : {} }, 1);
      count("bottoms", 1);
    } else if (b.kind === "extension" || b.kind === "splash_block" || b.kind === "flex") {
      acc.add({ key: `bottom.${b.kind}.${ds.shape}.${ds.size}${bc}`, section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: b.kind, ...bAttrs } }, 1);
      if (b.kind !== "splash_block") count("bottoms", 1);
    } else if (b.kind === "drain") {
      if (!rules.counts17) acc.add({ key: `bottom.${b.kind}.${ds.shape}.${ds.size}${bc}`, section: "ds_bottom", unit: "ft", use: "both", kind: "material", attrs: { part: b.kind, ...bAttrs } }, ft(dec(b.lengthIn ?? 0)));
      count("bottoms", 1);
      acc.add({ key: `bottom.drain_adapter.${ds.shape}.${ds.size}${b.pipe ? `.${b.pipe}` : ""}`, section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: "drain_adapter", shape: ds.shape, size: ds.size, ...b.pipe ? { pipe: b.pipe } : {} } }, 1, { rule: "adapter_per_bottom", params: { part: "drain_adapter", bottoms: 1 } });
    } else if (b.kind === "lower_roof") {
      acc.add({ key: "bottom.splash_pan", section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_pan" } }, 1);
    }
    joint("ds", ds, pieces, of, solderN);
    acc.add({ key: `labor.downspout.story${storyKey(run.story)}`, section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "downspout", story: storyKey(run.story) } }, 1);
  }
  const offAt = [];
  for (const r of tornRuns) {
    if (rules.oneRemoval) {
      offAt.push(r.story);
      continue;
    }
    const st = storyKey(r.story);
    acc.add({ key: `labor.tearoff.story${st}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff", story: st } }, ft(dec(r.lengthIn)));
    if (r.tearOffGuard) acc.add({ key: "labor.guard_remove", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "guard_remove" } }, ft(dec(r.lengthIn)));
  }
  const tearDs = (lenIn, storey2) => {
    if (rules.oneRemoval) {
      offAt.push(storey2);
      return;
    }
    const billIn = dsRoundedIn(lenIn, rules.dsRoundUpFt);
    const st = storyKey(storey2);
    acc.add(
      { key: `labor.tearoff_ds.story${st}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff_ds", story: st } },
      ft(dec(billIn)),
      rules.dsRoundUpFt > 1 ? { rule: "ds_round_up", params: { downspouts: 1, lengthIn: lenIn, stepFt: rules.dsRoundUpFt, ft: billIn / 12 }, setting: "dsRoundUpFt" } : void 0
    );
  };
  for (const d of tornDs) {
    const run = allRuns.get(d.runId);
    if (!run) {
      if (goneDsIds.has(d.id)) advice.push({ code: "downspout_without_run", downspoutId: d.id });
      continue;
    }
    tearDs(downspoutLengthIn(d, run.story, rules), dsStoryOf(d, run.story));
  }
  for (const c of tornChains) tearDs(c.lengthIn ?? c.story * rules.storyHeightIn, c.story);
  if (offAt.length) {
    const st = rules.removalByStory ? storyKey(Math.max(...offAt)) : void 0;
    acc.add({ key: `labor.system_removal${st ? `.story${st}` : ""}`, section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "system_removal", ...st ? { story: st } : {} } }, 1);
  }
  if ((tornRuns.length || tornDs.length || tornChains.length) && rules.haulLine && input.haul !== false)
    acc.add({ key: "labor.haul", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "haul" } }, 1);
  for (const { attrs, pipes, loose } of sticksByKind.values()) {
    const key = `dsstick.${[attrs.shape, attrs.size, ...attrs.dsStyle ? [attrs.dsStyle] : [], attrs.material, ...attrs.gauge ? [seg(attrs.gauge)] : [], attrs.color ?? "-"].join(".")}`;
    const sticks = rules.dsPerStory ? dsKindSticks(pipes, loose, rules.dsStickIn, rules.dsShareOffcuts) : downspoutSticks([...pipes.map((p) => p.pipeIn + p.extIn), ...loose], rules.dsStickIn, rules.dsShareOffcuts);
    const extIn = [...pipes.map((p) => p.extIn), ...loose].reduce((a, b) => a + b, 0);
    acc.add({ key, section: "downspouts", unit: "ea", use: "purchase", kind: "material", attrs }, sticks, { rule: "ds_sticks", params: { downspouts: pipes.length, lengthIn: pipes.reduce((a, p) => a + (rules.dsPerStory ? p.needIn : p.pipeIn), 0) + extIn, stickIn: rules.dsStickIn, shared: rules.dsShareOffcuts ? 1 : 0, sticks, ...extIn > 0 ? { extensionIn: extIn } : {} }, setting: "dsStickIn" });
  }
  for (const [key, { attrs, inches, straps, perStrapIn }] of strips) {
    const f = rules.wholeFeet ? wholeFt(ft(inches)) : ft(inches).ceil();
    acc.add({ key, section: "fasteners", unit: "ft", use: "purchase", kind: "material", attrs }, f, { rule: "flat_coil_straps", params: { straps, perStrapIn, ft: f.toNumber() } });
  }
  const dsById = new Map(input.downspouts.map((d) => [d.id, d]));
  for (const w of input.wyes ?? []) {
    const [a, b] = w.dsIds.map((id) => dsById.get(id));
    if (!a || !b) {
      advice.push({ code: "wye_downspout_missing", wyeId: w.id });
      continue;
    }
    if (a === b) {
      advice.push({ code: "wye_same_downspout", wyeId: w.id });
      continue;
    }
    if (a.outletOnly || b.outletOnly) {
      advice.push({ code: "wye_downspout_missing", wyeId: w.id });
      continue;
    }
    if (a.shape !== b.shape || a.size !== b.size) advice.push({ code: "wye_sizes_differ", wyeId: w.id });
    const wKey = [b.shape, b.size, ...b.dsStyle ? [b.dsStyle] : [], b.material, ...b.gauge ? [seg(b.gauge)] : [], b.color ?? "-"].join(".");
    acc.add({ key: `wye.${wKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "wye", shape: b.shape, size: b.size, material: b.material, ...b.color ? { color: b.color } : {} } }, 1);
  }
  for (const ch of input.chains ?? []) {
    const run = runs.get(ch.runId);
    if (!run) continue;
    dsPerRun.set(run.id, (dsPerRun.get(run.id) ?? 0) + 1);
    const len = dec(ch.lengthIn ?? ch.story * rules.storyHeightIn);
    acc.add({ key: "rainchain", section: "downspouts", unit: "ft", use: "both", kind: "material", attrs: { part: "rain_chain" } }, ft(len));
    acc.add({ key: `rainchain_adapter.${run.profile}.${run.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "rain_chain_adapter", profile: run.profile, size: run.size } }, 1, { rule: "adapter_per_bottom", params: { part: "rain_chain_adapter", bottoms: 1 } });
  }
  for (const r of input.runs) {
    const n = dsPerRun.get(r.id) ?? 0;
    if (n === 0 && !r.ends.some((e) => e.kind !== "cap")) advice.push({ code: "run_without_downspout", runId: r.id });
  }
  const lineOf = new Map(input.runs.map((r) => [r.id, r.id]));
  const headOf = (id) => {
    let x = id;
    while (lineOf.get(x) !== x) x = lineOf.get(x);
    return x;
  };
  const cornerRun = /* @__PURE__ */ new Map();
  for (const r of input.runs) for (const e of r.ends) if (e.kind === "corner") {
    const o = cornerRun.get(e.cornerId);
    if (o === void 0) cornerRun.set(e.cornerId, r.id);
    else lineOf.set(headOf(r.id), headOf(o));
  }
  const lines = /* @__PURE__ */ new Map();
  for (const r of input.runs) lines.set(headOf(r.id), [...lines.get(headOf(r.id)) ?? [], r]);
  for (const line of lines.values()) {
    if (line.some((r) => r.ends.some((e) => e.kind === "join"))) continue;
    const lengthIn = line.reduce((s, r) => s + r.lengthIn, 0);
    const have = line.reduce((s, r) => s + (dsPerRun.get(r.id) ?? 0), 0);
    if (have > 0 && have < Math.ceil(lengthIn / rules.maxRunPerDownspoutIn)) advice.push({ code: "run_long_for_downspouts", runId: line[0].id, lengthIn, downspouts: have });
  }
  for (const b of purchaseIn.values()) {
    const { stock, inches: base } = b;
    const wasteIn = dec(rules.wasteFt).mul(12);
    const inches = base.add(wasteIn);
    const attrs = stockAttrs(stock);
    const breakdown = { drawnIn: b.drawnIn, cornersIn: b.cornersIn, wasteIn: wasteIn.toNumber(), ...b.splashIn > 0 ? { splashIn: b.splashIn } : {} };
    const corners2 = b.outN + b.inN > 0 ? [{ rule: "corner_allowance", params: { outCount: b.outN, outIn: rules.cutCornerOutAllowanceIn, inCount: b.inN, inIn: rules.cutCornerAllowanceIn } }] : [];
    const why = { rule: "coil_reserve", params: { runs: b.runs, reserveFt: Number(rules.wasteFt) }, setting: "wasteFt", ...corners2.length ? { also: corners2 } : {} };
    if (rules.seamless) {
      acc.add({ key: `coil.${stockKey(stock)}`, section: "gutter", unit: "ft", use: "purchase", kind: "material", attrs: { ...attrs, buy: "coil" }, coilBreakdown: breakdown }, rules.wholeFeet ? wholeFt(ft(inches)) : ft(inches).ceil(), why);
    } else {
      acc.add({ key: `section.${stockKey(stock)}`, section: "gutter", unit: "ea", use: "purchase", kind: "material", attrs: { ...attrs, buy: "section", lengthIn: String(rules.sectionLengthIn) }, coilBreakdown: breakdown }, inches.div(rules.sectionLengthIn).ceil(), why);
    }
  }
  for (const [c, pts] of [...sealantPts].sort(([a], [b]) => a.localeCompare(b)))
    if (pts > 0)
      acc.add(
        { key: c === "-" ? "sealant" : `sealant.${seg(c)}`, section: "consumables", unit: "ea", use: "both", kind: "material", attrs: { part: "sealant", ...c !== "-" ? { color: c } : {} } },
        Math.ceil(pts / rules.jointsPerSealantTube),
        withParams(sealantWhy.get(c), { points: pts, perTube: rules.jointsPerSealantTube, tubes: Math.ceil(pts / rules.jointsPerSealantTube) }, "jointsPerSealantTube")
      );
  if (solderPts > 0) {
    const solderLb = Math.ceil(solderPts / rules.solderPointsPerLb);
    const kit = {
      points: solderPts,
      solderLb,
      fluxCans: Math.max(1, Math.ceil(solderLb / rules.solderLbPerFluxCan)),
      gasCylinders: Math.max(1, Math.ceil(solderPts / rules.solderPointsPerGas)),
      abrasivePacks: Math.max(1, Math.ceil(solderPts / rules.solderPointsPerAbrasive)),
      soda: rules.solderSodaPerJob,
      perLb: rules.solderPointsPerLb
    };
    acc.add(
      { key: "soldering_kit", section: "consumables", unit: "ea", use: "both", kind: "material", attrs: { part: "soldering_kit" } },
      1,
      { rule: "soldering_kit", params: kit, setting: "solderPointsPerLb", ...solderWhy ? { also: [solderWhy] } : {} }
    );
    acc.add(
      { key: "labor.solder", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "solder" } },
      solderPts,
      { rule: "solder_work", params: { points: solderPts } }
    );
  }
  const pairs = /* @__PURE__ */ new Set();
  const galvanic = (aId, aMat, bId, bMat) => {
    const ma = knownMetal(aMat), mb = knownMetal(bMat);
    if (!ma || !mb || ma === "copper" === (mb === "copper") || !["aluminum", "steel"].includes(ma === "copper" ? mb : ma)) return;
    const k = [aId, bId].sort().join("|");
    if (pairs.has(k)) return;
    pairs.add(k);
    advice.push({ code: "galvanic_pair", ids: [aId, bId], metals: [ma, mb] });
  };
  for (const d of input.downspouts) {
    const r = runs.get(d.runId);
    if (r && !d.outletOnly) galvanic(r.id, r.material, d.id, d.material);
  }
  const atCorner = /* @__PURE__ */ new Map();
  for (const r of input.runs) for (const e of r.ends) if (e.kind === "corner") atCorner.set(e.cornerId, [...atCorner.get(e.cornerId) ?? [], r]);
  for (const rs of atCorner.values()) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) galvanic(rs[i].id, rs[i].material, rs[j].id, rs[j].material);
  if (rules.touchUpPaint) for (const c of paintColors) acc.add({ key: `paint.${c}`, section: "consumables", unit: "ea", use: "purchase", kind: "material", attrs: { part: "touch_up_paint", color: c } }, 1, { rule: "touch_up_per_color", params: { color: c }, setting: "touchUpPaint" });
  return { parts: acc.list(), advice };
}
function pitchFactor(risePer12) {
  const r = dec(risePer12);
  if (r.lte(3)) return dec("1.00");
  if (r.lte(5)) return dec("1.05");
  if (r.lte(8)) return dec("1.10");
  if (r.lte(11)) return dec("1.20");
  return dec("1.30");
}
var DEFAULT_SIZING = {
  gutterCapacity: { k5: 5520, k6: 7960 },
  // #495 а: 2×2 — by the cross-section against 2×3 (4 sq in to 6: 600 × 4/6), a demo rule the company overrides
  downspoutCapacity: { "2x2": 400, "2x3": 600, "3x4": 1200 }
};
function sizeGutterRun(a, rules = DEFAULT_GUTTER_RULES, sizing = DEFAULT_SIZING) {
  const area = dec(a.planAreaSqFt).mul(pitchFactor(a.risePer12));
  const load = area.mul(dec(a.rainInHr));
  const fits = Object.entries(sizing.gutterCapacity).map(([k, v]) => [k, dec(v)]).sort((x, y) => x[1].comparedTo(y[1])).find(([, cap]) => cap.gte(load));
  const byLength = Math.ceil(a.runLengthIn / rules.maxRunPerDownspoutIn);
  const downspouts = {};
  for (const [k, v] of Object.entries(sizing.downspoutCapacity)) {
    downspouts[k] = Math.max(area.div(dec(v)).ceil().toNumber(), byLength, 1);
  }
  return { load: load.toDecimalPlaces(2, D.ROUND_HALF_UP), gutter: fits ? fits[0] : null, downspouts };
}

// ../mt/packages/estimating-engine/src/gutterPreview.ts
function gutterPreview(parts, rates, priceOf) {
  let sum2 = dec(0);
  let unpriced = 0;
  let listed = 0;
  let gutterFt = dec(0);
  for (const p of parts) {
    if (p.use === "purchase") continue;
    if (p.section === "gutter" && p.unit === "ft") gutterFt = gutterFt.add(p.qty);
    const own = priceOf?.(p);
    if (own !== void 0 && Number.isSafeInteger(own) && own >= 0) {
      listed++;
      sum2 = sum2.add(dec(p.qty).mul(own));
      continue;
    }
    const rate = rates[`${p.section}.${p.unit}`];
    if (rate === void 0) {
      unpriced++;
      continue;
    }
    sum2 = sum2.add(dec(p.qty).mul(rate));
  }
  return { totalCents: roundCents(sum2), unpriced, gutterFt: gutterFt.toString(), listed };
}

// ../mt/packages/estimating-engine/src/jobLines.ts
var taxModeFor = (taxExempt) => taxExempt ? "exempt" : "added_on_top";
var jobLineQty = (q) => dec(q).toDecimalPlaces(4, D.ROUND_HALF_UP).toString();
function jobLinesTotals(lines, tax) {
  const r = computeOption(
    lines.map((l, i) => ({ name: `line ${i + 1}`, quantity: jobLineQty(l.quantity), unitPriceCents: l.unitPriceCents, taxable: !!l.taxable })),
    { mode: "added_on_top", enabled: tax.enabled, rateBps: tax.rateBps, ratePpm: tax.ratePpm }
  );
  return { subtotal: r.subtotal, tax: r.tax, total: r.total, lineTotals: r.lineTotals };
}

// ../mt/packages/estimating-engine/src/custom.ts
var LINE_GROUPS = ["service", "labor", "material"];
var SECTIONS_MAX = 40;
var SECTION_TITLE_MAX = 60;
var SECTION_ID_MAX = 64;
var sectionIdOk = (x) => typeof x === "string" && x !== "" && Array.from(x).length <= SECTION_ID_MAX;
var isSubsection = (x) => typeof x.parentId === "string" && x.parentId !== "";
var DEFAULT_TAX_PPM = 102500;
var DEFAULT_TAX = { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } };
function depositAmount(totalCents, rule) {
  if (rule.kind === "none" || totalCents <= 0) return 0;
  if (rule.kind === "pct") {
    const b = Math.max(0, Math.min(1e4, rule.bps));
    return roundCents(dec(totalCents).mul(bps(b)));
  }
  return Math.max(0, Math.min(rule.cents, totalCents));
}
function depositSettingFromRule(rule) {
  if (!rule || typeof rule !== "object" || Array.isArray(rule)) return { kind: "none" };
  const r = rule;
  const scalar = (v) => typeof v === "number" || typeof v === "string";
  const num = (v) => scalar(v) && /^\s*-?\d+(\.\d+)?\s*$/.test(String(v)) ? Number(v) : NaN;
  if (r.kind === "pct") {
    if (scalar(r.bps)) return Number.isFinite(num(r.bps)) ? { kind: "pct", bps: num(r.bps) } : { kind: "none" };
    const v = scalar(r.value) ? String(r.value).trim() : "";
    if (/^(\d+(\.\d+)?|\.\d+)$/.test(v)) return { kind: "pct", bps: roundCents(dec(v).mul(1e4)) };
    return { kind: "pct", bps: 0 };
  }
  if (r.kind === "fixed" && Number.isFinite(num(r.cents))) return { kind: "fixed", cents: num(r.cents) };
  return { kind: "none" };
}
var toLine = (l, tax) => ({
  name: l.name,
  quantity: jobLineQty(l.quantity),
  unitPriceCents: l.unitPriceCents,
  unitCostCents: l.unitCostCents ?? 0,
  taxable: tax.enabled && tax.groups[l.group],
  isOptional: !!l.optional,
  selected: !!l.selected,
  // hidden only at $0: a priced line counts as visible, so the app never meets the engine's refusal (Р3; computeOption
  // keeps refusing a priced hidden line given to it directly)
  ...l.clientVisible === false && l.unitPriceCents === 0 ? { clientVisible: false } : {}
});
var activeLines = (lines) => lines.filter((l) => l.name.trim() !== "" || l.unitPriceCents !== 0);
function computeCustomOption(option, s) {
  const lines = activeLines(option.lines);
  const anyGroup = s.tax.enabled && LINE_GROUPS.some((g) => s.tax.groups[g]);
  const totals = computeOption(
    lines.map((l) => toLine(l, s.tax)),
    { mode: "added_on_top", enabled: anyGroup, rateBps: s.tax.rateBps, ratePpm: s.tax.ratePpm },
    s.discount
  );
  const groupSubtotals = { service: 0, labor: 0, material: 0 };
  lines.forEach((l, i) => {
    if (!l.optional || l.selected) groupSubtotals[l.group] += totals.lineTotals[i];
  });
  const deposit = depositAmount(totals.total, s.deposit);
  return { ...totals, groupSubtotals, deposit };
}
function computeAllOptional(option, s) {
  const seen = (l) => !(l.clientVisible === false && l.unitPriceCents === 0);
  const can = (l) => !!l.optional && !l.selected && seen(l) && l.unitPriceCents > 0;
  if (!activeLines(option.lines).some(can)) return null;
  return computeCustomOption({ ...option, lines: option.lines.map((l) => can(l) ? { ...l, selected: true } : l) }, s);
}
var MILLI = 1e3;
function wholeMillicents(m) {
  if (!Number.isSafeInteger(m)) throw new RangeError(`millicents must be a whole number: ${m}`);
  return m;
}
function unitCostDec(cost) {
  return typeof cost === "number" ? dec(cost) : dec(wholeMillicents(cost.millicents)).div(MILLI);
}
function millicentsToCents(millicents) {
  return roundCents(dec(wholeMillicents(millicents)).div(MILLI));
}
function centsToMillicents(cents) {
  if (!Number.isSafeInteger(cents)) throw new RangeError(`cents must be a whole number: ${cents}`);
  return wholeMillicents(cents * MILLI);
}
function exactUnitCost(extCents, qty) {
  if (!Number.isSafeInteger(extCents) || extCents < 0) throw new RangeError(`a line total in whole cents \u2265 0: ${extCents}`);
  const q = dec(qty);
  if (!q.isFinite() || q.lte(0)) throw new RangeError(`a quantity > 0: ${String(qty)}`);
  return wholeMillicents(dec(extCents).mul(MILLI).div(q).toDecimalPlaces(0, D.ROUND_HALF_UP).toNumber());
}
function catalogCost(cost, vendorTaxBps = 0) {
  return roundCents(unitCostDec(cost).mul(bps(vendorTaxBps).add(1)));
}
function costWithoutTax(grossCents, vendorTaxBps) {
  return roundCents(dec(grossCents).div(bps(vendorTaxBps).add(1)));
}
function costAtTax(costCents, fromBps, toBps) {
  return fromBps === toBps ? costCents : roundCents(dec(costCents).mul(bps(fromBps).add(1)).div(bps(toBps).add(1)));
}
function costWithoutTaxMillicents(gross, vendorTaxBps) {
  return wholeMillicents(roundCents(unitCostDec(gross).mul(MILLI).div(bps(vendorTaxBps).add(1))));
}
function catalogPrice(cost, vendorTaxBps = 0, markupBps = 0) {
  return roundCents(unitCostDec(cost).mul(bps(vendorTaxBps).add(1)).mul(bps(markupBps).add(1)));
}
function markupBpsForPrice(cost, vendorTaxBps, priceCents, maxBps = CATALOG_MARKUP_MAX_BPS) {
  const base = unitCostDec(cost).mul(bps(vendorTaxBps).add(1));
  if (base.lte(0)) return { ok: false, why: "nocost" };
  const cost0 = roundCents(base);
  if (priceCents === cost0) return { ok: true, bps: 0 };
  if (priceCents < cost0) return { ok: false, why: "below" };
  const m = dec(priceCents).div(base).sub(1).mul(1e4).toDecimalPlaces(0, D.ROUND_HALF_UP).toNumber();
  return m > maxBps ? { ok: false, why: "over" } : { ok: true, bps: m };
}
var DEFAULT_COMPANY_MATERIAL_MARKUP_BPS = 1500;
function effectiveMarkupBps(item, companyMarkupBps = DEFAULT_COMPANY_MATERIAL_MARKUP_BPS) {
  if (item.markupFromCompany && item.kind === "material") return companyMarkupBps;
  return item.markupBps ?? 0;
}
function parseMoneyToCents(input) {
  const s = input.replace(/[$,\s]/g, "");
  if (!/^\d*(\.\d*)?$/.test(s) || s === "" || s === ".") return null;
  return roundCents(dec(s).mul(100));
}
function parsePctToBps(input) {
  const s = input.replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || s === "" || s === ".") return null;
  return roundCents(dec(s).mul(100));
}
function parsePctToPpm(input) {
  const s = input.replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d*(\.\d{0,4})?$/.test(s) || s === "" || s === ".") return null;
  const p = dec(s).mul(1e4).toNumber();
  return p <= 1e6 ? p : null;
}
var taxWithRatePpm = (t, p) => ({ ...t, ratePpm: p, rateBps: bpsFromPpm(p) });
var ppmToPctText = (p) => dec(p).div(1e4).toString();
function parseQty(input) {
  const s = input.trim().replace(",", ".");
  if (!/^\d*(\.\d+)?$/.test(s) || s === "") return null;
  return dec(s).toString();
}
function partsCost(parts) {
  let sum2 = dec(0);
  for (const p of parts) {
    const q = parseQty(p.qty);
    if (p.unitCostCents === void 0 || q === null) return null;
    sum2 = sum2.add(dec(p.unitCostCents).mul(q));
  }
  return roundCents(sum2);
}
function marginPctOf(priceCents, costCents) {
  if (costCents === null || priceCents === 0) return null;
  return dec(priceCents - costCents).mul(100).div(priceCents).toDecimalPlaces(1).toFixed(1);
}
function lineProfit(l) {
  try {
    const x = toLine(l, DEFAULT_TAX);
    return lineTotal(x) - lineCost(x);
  } catch {
    return null;
  }
}
function countedSections(o) {
  const seen = /* @__PURE__ */ new Set();
  const all = Array.isArray(o.sections) ? o.sections : [];
  const first = all.slice(0, SECTIONS_MAX).filter((x) => !!x && typeof x === "object" && sectionIdOk(x.id)).filter((x) => !seen.has(x.id) && !!seen.add(x.id));
  const tops = new Set(first.filter((x) => !isSubsection(x)).map((x) => x.id));
  return first.filter((x) => !isSubsection(x) || tops.has(x.parentId));
}
function sectionSubtotals(o, s) {
  const t = computeCustomOption(o, s);
  const lines = activeLines(o.lines);
  const secs = countedSections(o);
  const byId = new Map(secs.map((x) => [x.id, x]));
  const bySection = Object.fromEntries(secs.map((x) => [x.id, 0]));
  let unsectioned = 0;
  lines.forEach((l, i) => {
    if (l.optional && !l.selected) return;
    const cents = t.lineTotals[i];
    const sec = sectionIdOk(l.sectionId) ? byId.get(l.sectionId) : void 0;
    if (!sec) {
      unsectioned += cents;
      return;
    }
    bySection[sec.id] += cents;
    if (isSubsection(sec)) bySection[sec.parentId] += cents;
  });
  return { bySection, unsectioned };
}
var CATALOG_MARKUP_MAX_BPS = 1e5;
function catalogMarkupFor(costCents, priceCents) {
  if (costCents === void 0 || !(costCents > 0)) return { ok: false, reason: "noCost" };
  if (priceCents < costCents) return { ok: false, reason: "belowCost" };
  if (priceCents > roundCents(dec(costCents).mul(bps(CATALOG_MARKUP_MAX_BPS).add(1)))) return { ok: false, reason: "aboveMax" };
  const m0 = Math.round((priceCents - costCents) * 1e4 / costCents);
  for (const m of [m0, m0 - 1, m0 + 1]) {
    if (m >= 0 && m <= CATALOG_MARKUP_MAX_BPS && catalogPrice(costCents, 0, m) === priceCents) return { ok: true, markupBps: m };
  }
  return { ok: false, reason: "noExact" };
}

// ../mt/packages/estimating-engine/src/profit.ts
function qtyOf(l) {
  try {
    const q = dec(jobLineQty(l.quantity));
    return Number.isFinite(q.toNumber()) ? q.toString() : null;
  } catch {
    return null;
  }
}
var isKnown = (l) => Number.isFinite(l.unitCostCents);
var isDiscountRow = (l) => l.unitCostCents === void 0 && l.unitPriceCents < 0;
var costUnknown = (l) => l.unitCostCents === void 0 && !isDiscountRow(l);
function priceGap(totalCents, baseCents) {
  const d = totalCents - baseCents;
  return d === 0 ? null : { dearer: d > 0, cents: Math.abs(d) };
}
function shareDiscount(discount, totals, subtotal) {
  if (discount === 0 || subtotal === 0) return totals.map(() => 0);
  const sign2 = subtotal < 0 ? -1 : 1;
  const whole = dec(subtotal).mul(sign2);
  const parts = totals.map((t, i) => {
    const num = dec(discount).mul(t).mul(sign2);
    const share = num.div(whole).floor();
    return { i, share: share.toNumber(), rest: num.minus(share.mul(whole)) };
  });
  const shares = parts.map((x) => x.share);
  let left = discount - shares.reduce((s, x) => s + x, 0);
  const order = [...parts].sort((a, b) => b.rest.cmp(a.rest) || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return shares;
}
var pctOf = (part2, whole) => whole <= 0 ? null : dec(part2).mul(100).div(whole).toDecimalPlaces(1, D.ROUND_HALF_UP).toFixed(1);
function wholePct(part2, whole) {
  if (whole <= 0) return null;
  const x = dec(part2).mul(100).div(whole);
  return part2 !== 0 && x.abs().lt(0.5) ? "<1" : x.toDecimalPlaces(0, D.ROUND_HALF_UP).toFixed(0);
}
var zero = () => ({ net: 0, cost: 0, known: 0, counted: 0, off: 0, spend: 0 });
var spendOnly = (s) => s.spend > 0 && s.spend + s.off === s.known;
var part = (s) => ({
  netCents: s.net,
  costCents: s.cost,
  profitCents: s.net - s.cost,
  marginPct: pctOf(s.net - s.cost, s.net),
  markupPct: spendOnly(s) ? null : pctOf(s.net - s.cost, s.cost),
  known: s.known,
  counted: s.counted,
  ...s.known > 0 && s.off === s.known ? { discountOnly: true } : {},
  ...spendOnly(s) ? { expenseOnly: true } : {}
});
function optionProfit(o, s) {
  const counted = activeLines(o.lines).filter((l) => !l.optional || l.selected).map((line) => ({ line, qty: qtyOf(line) })).filter((x) => x.qty === null || !dec(x.qty).isZero());
  const typed = counted.filter((x) => x.qty !== null).map((x) => x.line);
  const t = computeCustomOption({ ...o, lines: typed }, s);
  const discounts = shareDiscount(t.discount, t.lineTotals, t.subtotal);
  const some = typed.some((l) => isKnown(l) && l.unitPriceCents !== 0) || typed.some(isKnown) && !typed.some(costUnknown);
  const secs = new Map(countedSections(o).map((x) => [x.id, x]));
  const sums = new Map([...secs.keys()].map((id) => [id, zero()]));
  const total = zero();
  const unsectioned = zero();
  const costs = [];
  let i = 0;
  for (const { line, qty } of counted) {
    const at = qty === null ? -1 : i++;
    const known = at >= 0 && (isKnown(line) || some && isDiscountRow(line));
    const sec = sectionIdOk(line.sectionId) ? secs.get(line.sectionId) : void 0;
    const into = [total, sec ? sums.get(sec.id) : unsectioned];
    if (sec && isSubsection(sec)) into.push(sums.get(sec.parentId));
    if (known && isKnown(line)) costs.push({ id: line.id, group: line.group, costCents: t.lineCosts[at] });
    for (const x of into) {
      x.counted += 1;
      if (!known) continue;
      x.known += 1;
      if (isDiscountRow(line)) x.off += 1;
      if (line.unitPriceCents === 0) x.spend += 1;
      x.net += t.lineTotals[at] - discounts[at];
      x.cost += t.lineCosts[at];
    }
  }
  const revenueCents = t.subtotal - t.discount;
  const missing = counted.filter((x) => costUnknown(x.line)).map((x) => x.line.id);
  const profitCents = revenueCents - total.cost;
  return {
    whole: { revenueCents, costCents: total.cost, profitCents, pct: missing.length || typed.length < counted.length ? null : wholePct(profitCents, revenueCents), missing, costs },
    total: part(total),
    bySection: Object.fromEntries([...sums].map(([id, x]) => [id, part(x)])),
    unsectioned: part(unsectioned)
  };
}
function lineFigures(l) {
  if (l.unitPriceCents === 0 && l.clientVisible !== false) return null;
  const one = { id: "line", name: "", lines: [{ ...l, optional: false }] };
  const { total } = optionProfit(one, { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } });
  return total.known === 1 ? total : null;
}

// ../mt/packages/estimating-engine/src/contract.ts
function contractStatement(contractCents, invoices, creditNotesCents = 0) {
  const live = invoices.filter((i) => !i.void);
  const invoiced = live.reduce((s, i) => s + i.totalCents, 0);
  const billedNet = invoiced - Math.max(0, creditNotesCents);
  const paid = live.reduce((s, i) => s + Math.min(i.paidCents, i.totalCents), 0);
  return {
    contract: contractCents,
    invoiced,
    paid,
    toInvoice: Math.max(0, contractCents - billedNet),
    due: Math.max(0, invoiced - paid),
    remaining: Math.max(0, contractCents - paid)
  };
}
function progressAmount(contractCents, alreadyInvoiced, bps2) {
  const want = roundCents(dec(contractCents).mul(bps2).div(1e4));
  return Math.max(0, Math.min(want, contractCents - alreadyInvoiced));
}
function progressShare(contractCents, toInvoiceCents, bps2, billsBefore) {
  const want = roundCents(dec(contractCents).mul(bps2).div(1e4));
  const rest = Math.max(0, toInvoiceCents);
  const above = (want - rest) * 2 > billsBefore + 1;
  return { cents: above ? 0 : Math.max(0, Math.min(want, rest)), above };
}
var invoiceOwes = (invoice) => Math.max(0, invoice.totalCents - invoice.paidCents);
var invoicesOwe = (invoices) => invoices.reduce((s, i) => s + invoiceOwes(i), 0);
var acceptPayment = (invoice, amountCents) => Math.max(0, Math.min(amountCents, invoice.totalCents - invoice.paidCents));
function clientMoney(invoices, paymentsNetCents) {
  const live = invoices.filter((i) => !i.void);
  const owesCents = live.reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0);
  const invoicedCents2 = live.reduce((s, i) => s + i.totalCents, 0);
  const paidTotalCents = Math.max(0, paymentsNetCents.reduce((s, p) => s + p, 0));
  return { owesCents, paidTotalCents, invoicedCents: invoicedCents2 };
}
function visitParts(contractCents, invoices, creditNotesCents = 0) {
  const owes = (i) => Math.max(0, invoiceOwes(i) - Math.max(0, i.pendingCents ?? 0));
  const fin = invoices.findIndex((i) => !i.void && i.kind === "final");
  const parts = invoices.map((i, index) => ({ into: "invoice", index, amountCents: i.void || index === fin || i.kind === "recurring" ? 0 : owes(i) }));
  const contract = invoices.filter((i) => i.kind !== "standalone" && i.kind !== "recurring");
  parts.push(fin >= 0 ? { into: "final", index: fin, amountCents: owes(invoices[fin]) } : { into: "new", amountCents: contractStatement(contractCents, contract, creditNotesCents).toInvoice });
  return parts.filter((x) => x.amountCents > 0);
}
function canIssue(contractCents, invoices, amountCents, creditNotesCents = 0) {
  if (!(amountCents > 0)) return false;
  const invoiced = invoices.filter((i) => !i.void).reduce((s, i) => s + i.totalCents, 0) - Math.max(0, creditNotesCents);
  return invoiced + amountCents <= contractCents;
}
function invoiceTaxShare(contractCents, contractTaxCents, invoices, amountCents, base, credited = { cents: 0, taxCents: 0 }) {
  if (!(contractCents > 0) || !(contractTaxCents > 0) || !(amountCents > 0)) return 0;
  const live = invoices.filter((i) => !i.void);
  const invoiced = live.reduce((s, i) => s + i.totalCents, 0) - Math.max(0, credited.cents);
  const left = Math.max(0, contractTaxCents - live.reduce((s, i) => s + (i.taxCents ?? 0), 0) + Math.max(0, credited.taxCents));
  const prop = (cents) => roundCents(dec(cents).mul(contractTaxCents).div(contractCents));
  const baseCents = base ? base.contractCents : contractCents;
  const baseTax = base ? base.taxCents : contractTaxCents;
  const propBase = (cents) => baseCents > 0 && baseTax > 0 ? roundCents(dec(cents).mul(baseTax).div(baseCents)) : 0;
  const before = live.some((i) => !((i.taxCents ?? 0) > 0) && propBase(i.totalCents) > 0);
  const share = invoiced + amountCents >= contractCents && !before ? left : prop(amountCents);
  return Math.max(0, Math.min(share, left, amountCents));
}
var invoicedCents = (invoices) => invoices.filter((i) => !i.void).reduce((s, i) => s + i.totalCents, 0);
function jobLinesBelowInvoiced(newTotalCents, invoices, creditNotesCents = 0) {
  return newTotalCents < invoicedCents(invoices) - Math.max(0, creditNotesCents);
}

// ../mt/packages/estimating-engine/src/changeOrder.ts
var CONTRACT_KINDS = ["deposit", "progress", "final"];
function changeOrderTotals(lines, tax) {
  return computeOption(lines, tax, null);
}
var approved = (cos2) => cos2.filter((c) => c.status === "approved");
function jobContractCents(baseCents, cos2) {
  return approved(cos2).reduce((s, c) => s + c.amountCents, baseCents);
}
function jobContractTaxCents(baseTaxCents, cos2) {
  return approved(cos2).reduce((s, c) => s + c.taxCents, baseTaxCents);
}
var billing = (invoices) => invoices.filter((i) => !i.void && !i.draft && CONTRACT_KINDS.includes(i.kind ?? ""));
function changeOrderFloorCents(invoices) {
  return billing(invoices).reduce((s, i) => s + (i.kind === "final" ? Math.min(i.paidCents + Math.max(0, i.pendingCents ?? 0), i.totalCents) : i.totalCents), 0);
}
function approveChangeOrder(contractCents, invoices, amountCents) {
  if (!Number.isInteger(contractCents) || !Number.isInteger(amountCents)) throw new RangeError("change order: whole cents only");
  const next = contractCents + amountCents;
  const floorCents = changeOrderFloorCents(invoices);
  if (next < floorCents) return { ok: false, reason: "change_order_below_billed", floorCents };
  return { ok: true, contractCents: next, bill: changeOrderBill(invoices, amountCents) };
}
function changeOrderBill(invoices, amountCents) {
  const fin = invoices.find((i) => !i.void && i.kind === "final");
  if (!fin || amountCents === 0) return { kind: "none" };
  const paid = Math.min(fin.paidCents, fin.totalCents);
  const paidInFull = !fin.draft && paid >= fin.totalCents;
  if (amountCents > 0) {
    const touched = !fin.draft && (paidInFull || paid > 0 || fin.processing === true || fin.overdue === true);
    if (touched) return { kind: "new", totalCents: amountCents };
    return { kind: "final", totalCents: fin.totalCents + amountCents };
  }
  if (paidInFull) return { kind: "none" };
  const held = Math.min(fin.totalCents, paid + Math.max(0, fin.pendingCents ?? 0));
  return { kind: "final", totalCents: Math.max(held, fin.totalCents + amountCents) };
}
function approveChangeOrderCredit(contractCents, invoices, amountCents, priorCreditCents = 0) {
  if (!Number.isInteger(contractCents) || !Number.isInteger(amountCents) || !Number.isInteger(priorCreditCents)) {
    throw new RangeError("change order: whole cents only");
  }
  const next = contractCents + amountCents;
  const floorCents = changeOrderFloorCents(invoices);
  if (next < 0) return { ok: false, reason: "change_order_below_billed", floorCents };
  const creditCents = Math.max(0, floorCents - Math.max(0, priorCreditCents) - next);
  const autoApplied = [];
  let left = creditCents;
  invoices.forEach((i, index) => {
    if (left <= 0 || i.void || i.draft || i.kind === "final" || !CONTRACT_KINDS.includes(i.kind ?? "")) return;
    const owes = Math.max(0, i.totalCents - i.paidCents - Math.max(0, i.pendingCents ?? 0));
    const cents = Math.min(left, owes);
    if (cents > 0) {
      autoApplied.push({ index, cents });
      left -= cents;
    }
  });
  return { ok: true, contractCents: next, bill: changeOrderBill(invoices, amountCents), creditCents, autoApplied };
}
function changeOrderInvoiceDue(approvedDay, termsDays) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(approvedDay)) throw new RangeError("change order: a day is YYYY-MM-DD");
  const days = Number.isInteger(termsDays) && termsDays > 0 ? termsDays : 0;
  const [y, m, d] = approvedDay.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

// ../mt/packages/estimating-engine/src/signedChange.ts
function partChange(signed, agreed, change, o = {}) {
  const zero2 = dec(0), any = () => true;
  const lots = signed.map((l) => ({ q: dec(l.quantity), p: l.unitPriceCents, id: l.id, things: [] })).filter((l) => l.q.gt(0));
  const more = [];
  const off = [];
  const out = [];
  const all = (ls) => ls.reduce((a, l) => a.plus(l.q), zero2);
  const pos = (q2) => q2.gt(0) ? q2 : zero2;
  const min2 = (a, b) => a.lt(b) ? a : b;
  const pull = (from, q2, which, then, last = true) => {
    for (const l of last ? [...from].reverse() : [...from]) {
      if (!q2.gt(0)) break;
      const n = min2(l.q, q2);
      if (!n.gt(0) || !which(l)) continue;
      l.q = l.q.minus(n);
      q2 = q2.minus(n);
      then(l, n);
    }
    return q2;
  };
  const tell = (how, l, n, now) => {
    if (l.doc !== void 0) o.moved?.({ doc: l.doc, how, worth: n.times(l.p), now });
  };
  const of = (things) => (l) => !!things && l.things.some((x) => things.includes(x));
  const unsaid = (l) => !l.things.length;
  const free = (set) => (l) => !!l.things.length && !l.things.some((x) => set?.has(x));
  const isSigned = (l) => l.id !== void 0;
  const home = (l, n, p, things) => {
    const own = lots.find((x) => x.id === l.id && l.id !== void 0);
    if (own) own.q = own.q.plus(n);
    else more.push({ q: n, p, things });
  };
  for (const a of agreed) {
    const q2 = dec(a.quantity), things = a.things ?? [], doc = (l) => l.doc !== void 0 && l.doc === a.doc;
    if (q2.gt(0)) {
      const back2 = (l, n) => {
        tell("back", l, n, false);
        home(l, n, a.unitPriceCents, things);
      };
      let left = q2;
      if (a.back) for (const w of [of(things), doc, free(a.still?.out), any]) left = pull(off, left, (l) => isSigned(l) && w(l), back2);
      else left = things.length ? pull(off, left, (l) => !isSigned(l) && of(things)(l), back2) : pull(off, left, unsaid, back2);
      if (left.gt(0) && !a.back) more.push({ q: left, p: a.unitPriceCents, things });
    } else {
      const went = (l, n) => {
        const lot = { q: n, p: a.unitPriceCents, things, his: things.some((x) => a.still?.out.has(x)), ...l.id !== void 0 ? { id: l.id } : {}, ...a.doc !== void 0 ? { doc: a.doc } : {} };
        off.push(lot);
        tell("off", lot, n, false);
      };
      let left = q2.neg();
      const fromMore = () => {
        for (const w of [of(things), free(a.still?.in), any]) left = pull(more, left, w, went);
      };
      if (a.id === void 0) fromMore();
      else left = pull(lots, left, (l) => l.id === a.id, went, false);
      left = pull(lots, left, any, went, false);
      if (a.id !== void 0) fromMore();
    }
  }
  const settle = (still, now) => {
    if (still) {
      for (const l of off) if (l.his && l.id === void 0 && l.q.gt(0) && free(still.out)(l)) {
        tell("back", l, l.q, now);
        l.q = zero2;
      }
    }
  };
  settle(o.still, false);
  const add2 = (x) => {
    if (x.q.isZero()) return x;
    out.push(x);
    return x;
  };
  const take = (things, discounted) => (l, n) => {
    const now = add2({ q: n.neg(), unitPriceCents: l.p, discounted, ...l.id !== void 0 ? { id: l.id } : {}, ...things.length ? { things: [...things] } : {} });
    off.push({ q: n, p: l.p, things, now, ...l.id !== void 0 ? { id: l.id } : {} });
  };
  const give = (things, guess = false) => (l, n) => {
    tell("back", l, n, true);
    home(l, n, l.p, things);
    if (l.now) l.now.q = l.now.q.plus(n);
    else add2({ q: n, unitPriceCents: l.p, discounted: isSigned(l), ...l.id !== void 0 ? { id: l.id } : {}, ...things.length ? { things: [...things] } : {}, ...guess ? { guess: true } : {} });
  };
  const isNew = (q2, things, p = o.addCents ?? signed[0]?.unitPriceCents ?? 0) => {
    if (!q2.gt(0)) return;
    add2({ q: q2, unitPriceCents: p, discounted: false, ...signed[0] ? { id: signed[0].id } : {}, ...things.length ? { things: [...things] } : {} });
    more.push({ q: q2, p, things });
  };
  const m = change === "all" ? { none: true } : typeof change === "object" && !("minus" in change) ? change : { rest: change };
  const q = (x) => dec(x?.q ?? 0), t = (x) => x?.things ?? [];
  let rest = dec(m.rest ?? 0).plus(pos(q(m.added))).plus(pos(q(m.signed))).minus(pos(q(m.back).neg())).minus(pos(q(m.again).neg())).minus(pos(q(m.fresh).neg()));
  let added = pos(q(m.added).neg()), taken = pos(q(m.signed).neg()), fresh = pos(q(m.fresh));
  const net = (plus) => {
    const a = min2(plus, taken), b = min2(plus.minus(a), added);
    taken = taken.minus(a);
    added = added.minus(b);
    return plus.minus(a).minus(b);
  };
  const both = min2(fresh, pos(rest.neg()));
  fresh = net(fresh.minus(both));
  rest = rest.gt(0) ? net(rest) : rest.plus(both);
  let inPlace = m.ofAdded === void 0 ? zero2 : pos(dec(m.ofAdded).minus(all(more)));
  const short = m.over === void 0 ? zero2 : pos(all(more).minus(all(off.filter(isSigned))).minus(m.over));
  const goneIn = free(m.still?.in), goneOut = free(m.still?.out);
  added = pull(more, added, of(t(m.added)), take(t(m.added), false));
  for (const w of [unsaid, goneIn]) added = pull(more, added, w, take(t(m.added), false));
  const mine = min2(added, inPlace);
  inPlace = inPlace.minus(mine);
  added = added.minus(mine).plus(pull(lots, mine, any, take(t(m.added), true), false));
  added = pull(more, added, any, take(t(m.added), false));
  pull(lots, added, any, take(t(m.added), true), false);
  taken = pull(more, taken, of(t(m.signed)), take(t(m.signed), false));
  taken = pull(lots, taken, any, take(t(m.signed), true), false);
  for (const w of [unsaid, goneIn]) taken = pull(more, taken, w, take(t(m.signed), false));
  if (rest.lt(0)) pull(more, pull(lots, rest.neg(), any, take([], true), false), unsaid, take([], false));
  let back = pull(off, pos(q(m.back)), of(t(m.back)), give(t(m.back)));
  back = pos(back.minus(short));
  back = pull(off, back, (l) => isSigned(l) && goneOut(l), give(t(m.back)));
  back = pull(off, back, unsaid, give(t(m.back), true));
  inPlace = min2(back, inPlace);
  isNew(inPlace, t(m.back));
  isNew(pull(off, back.minus(inPlace), isSigned, give(t(m.back), true)), t(m.back));
  isNew(pull(off, pos(q(m.again)), of(t(m.again)), give(t(m.again))), t(m.again));
  isNew(pull(off, pos(rest), unsaid, give([])), []);
  isNew(fresh, t(m.fresh));
  if (m.overNow !== void 0) pull(off, pos(dec(m.overNow).minus(all(more)).plus(all(off.filter(isSigned)))), isSigned, give(t(m.back)));
  if (m.none || m.asSigned) pull(more, all(more), any, take([], false));
  if (m.none) pull(lots, all(lots), any, take(t(m.signed), true), false);
  if (m.asSigned) pull(off, all(off), isSigned, give(t(m.back)));
  settle(m.still, true);
  return out.filter((x) => !x.q.isZero()).reduce((a, x) => {
    const had = a.find((y) => y.unitPriceCents === x.unitPriceCents && y.discounted === x.discounted && y.id === x.id && y.q.gt(0) === x.q.gt(0) && !y.guess === !x.guess);
    if (!had) return [...a, { ...x }];
    had.q = had.q.plus(x.q);
    if (x.things) had.things = [.../* @__PURE__ */ new Set([...had.things ?? [], ...x.things])];
    return a;
  }, []).map(({ q: n, ...x }) => ({ quantity: n.toString(), ...x }));
}
function signedChangeTotals(lines, tax, discount, keepCents = 0, back = { taxable: 0, untaxed: 0 }) {
  if (![keepCents, back.taxable, back.untaxed].every(Number.isSafeInteger)) throw new RangeError("signed change: whole cents only");
  const own = lines.map((l) => ({ ...l, cents: lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents }) }));
  const sum2 = (f) => own.filter(f).reduce((s, l) => s + l.cents, 0);
  const pct = discount?.kind === "pct" ? bps(discountBps(discount.value)) : dec(0);
  const offT = roundCents(dec(sum2((l) => l.discounted && l.taxable)).mul(pct));
  const offAll = roundCents(dec(sum2((l) => l.discounted)).mul(pct));
  const disc = { taxable: 0 - offT || 0, untaxed: offT - offAll || 0 };
  const netT = sum2((l) => l.taxable) + disc.taxable - back.taxable, netU = sum2((l) => !l.taxable) + disc.untaxed - back.untaxed;
  const totals = (t, u) => changeOrderTotals([{ name: "", quantity: 1, unitPriceCents: t, taxable: true }, { name: "", quantity: 1, unitPriceCents: u }], tax);
  const keepMax = Math.max(0, netT < 0 ? -(netT + netU) : -totals(netT, netU).total) || 0;
  const kept = Math.min(Math.max(0, keepCents), keepMax);
  const keepT = Math.min(kept, Math.max(0, -netT));
  const end = totals(netT + keepT, netU + kept - keepT);
  return { discount: disc, keep: { taxable: keepT, untaxed: kept - keepT }, back: { taxable: 0 - back.taxable || 0, untaxed: 0 - back.untaxed || 0 }, keepMax, subtotalCents: end.subtotal || 0, taxCents: end.tax || 0, totalCents: end.total || 0 };
}
function keptBack(docs, already) {
  const due = (k) => Math.max(0, docs.reduce((s, d) => {
    const off = dec(d.off), back = dec(d.back);
    return !off.gt(0) || !back.gt(0) ? s : s + (back.gte(off) ? d.kept[k] : roundCents(dec(d.kept[k]).mul(back).div(off)));
  }, 0) - already[k]);
  return { taxable: due("taxable"), untaxed: due("untaxed") };
}

// ../mt/packages/estimating-engine/src/creditNote.ts
function creditNoteTaxCents(creditCents, coAmountCents, coTaxCents) {
  if (!(creditCents > 0) || !(coAmountCents < 0) || !(coTaxCents < 0)) return 0;
  return Math.min(creditCents, roundCents(dec(creditCents).mul(-coTaxCents).div(-coAmountCents)));
}
function creditNoteRemaining(cn) {
  const remainingCents = Math.max(0, cn.amountCents - cn.refundedCents - cn.appliedCents);
  return { remainingCents, status: remainingCents > 0 ? "open" : "closed" };
}
function creditRefundLimit(remainingCents, refundAvailableCents, jobReceivedNetCents) {
  return Math.max(0, Math.min(remainingCents, refundAvailableCents, jobReceivedNetCents));
}
function creditApplyLimit(remainingCents, invoiceOwesCents) {
  return Math.max(0, Math.min(remainingCents, invoiceOwesCents));
}
function autoApplyOrder(invoices, of) {
  const rank = (i) => of.jobId != null && i.jobId === of.jobId ? 0 : of.propertyId != null && i.propertyId === of.propertyId ? 1 : 2;
  return invoices.map((i, at) => ({ i, at, r: rank(i) })).sort((a, b) => a.r - b.r || a.at - b.at).map((x) => x.i.id);
}
function nextInvoiceDeduct(notes, jobId, owesCents, limit) {
  const own = (n) => (n.jobId ?? null) === (jobId ?? null);
  const at = (n) => Date.parse(n.createdAt);
  const order = notes.filter((n) => creditNoteRemaining(n).remainingCents > 0 && (!!n.autoCredit || own(n) && !n.payBack)).sort((a, b) => Number(!own(a)) - Number(!own(b)) || at(a) - at(b) || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) || (a.id < b.id ? -1 : 1));
  const out = [];
  let owes = owesCents;
  const money = /* @__PURE__ */ new Map();
  for (const n of order) {
    let cents = creditApplyLimit(creditNoteRemaining(n).remainingCents, owes);
    if (cents <= 0) break;
    if (limit && (limit.separate || !own(n))) {
      const job = n.jobId ?? null;
      const has = money.get(job) ?? Math.max(0, limit.moneyOf(job));
      cents = Math.min(cents, has);
      money.set(job, has - cents);
      if (cents <= 0) continue;
    }
    out.push({ id: n.id, cents });
    owes -= cents;
  }
  return out;
}
function creditNoteStatement(cn) {
  return {
    minusCents: -cn.amountCents,
    refundedCents: cn.refundedCents,
    appliedCents: cn.appliedCents,
    waitingCents: creditNoteRemaining(cn).remainingCents
  };
}

// ../mt/packages/estimating-engine/src/reports.ts
function assertCents(c) {
  if (!Number.isSafeInteger(c)) throw new Error(`not integer cents: ${c}`);
}
function sumCents(xs) {
  let s = 0;
  for (const c of xs) {
    assertCents(c);
    s += c;
  }
  assertCents(s);
  return s;
}
function totalsBy(items) {
  const m = /* @__PURE__ */ new Map();
  for (const { key, cents } of items) {
    assertCents(cents);
    const t = m.get(key) ?? { key, cents: 0, count: 0 };
    t.cents += cents;
    t.count += 1;
    m.set(key, t);
  }
  return [...m.values()].sort((a, b) => b.cents - a.cents || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
var AGING_BUCKETS = ["current", "d1_30", "d31_60", "d61_90", "d90p"];
function agingBucket(daysOverdue) {
  if (daysOverdue <= 0) return "current";
  if (daysOverdue <= 30) return "d1_30";
  if (daysOverdue <= 60) return "d31_60";
  if (daysOverdue <= 90) return "d61_90";
  return "d90p";
}
function owedByClient(invoices) {
  const m = /* @__PURE__ */ new Map();
  for (const i of invoices) {
    assertCents(i.totalCents);
    assertCents(i.paidCents);
    const owes = Math.max(0, i.totalCents - i.paidCents);
    if (owes === 0) continue;
    const r = m.get(i.customerId) ?? { customerId: i.customerId, owesCents: 0, overdueCents: 0, maxDaysOverdue: 0, invoices: 0, buckets: { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 } };
    r.owesCents += owes;
    r.invoices += 1;
    r.buckets[agingBucket(i.daysOverdue)] += owes;
    if (i.daysOverdue > 0) {
      r.overdueCents += owes;
      r.maxDaysOverdue = Math.max(r.maxDaysOverdue, i.daysOverdue);
    }
    m.set(i.customerId, r);
  }
  return [...m.values()].sort((a, b) => b.owesCents - a.owesCents || (a.customerId < b.customerId ? -1 : 1));
}
function salesFunnel(xs) {
  const sent = xs.filter((x) => x.sent).length;
  const signedList = xs.filter((x) => x.signed);
  const signed = signedList.length;
  return {
    sent,
    signed,
    signedCents: sumCents(signedList.map((x) => x.cents)),
    signedPct: sent > 0 ? Math.floor((signed * 200 + sent) / (2 * sent)) : 0
  };
}
function centsToDecimal(c) {
  assertCents(c);
  const sign2 = c < 0 ? "-" : "";
  const a = Math.abs(c);
  return `${sign2}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}
function divHalfUp(a, b) {
  const s = a < 0 ? -1 : 1;
  return s * Math.floor((Math.abs(a) * 2 + b) / (2 * b));
}
var emptyRow = (key) => ({ key, leads: 0, won: 0, wonPct: 0, sent: 0, signed: 0, signedCents: 0, jobs: 0, invoices: 0, revenueCents: 0, avgCents: 0 });
function categoryTotals(facts, noneKey) {
  const m = /* @__PURE__ */ new Map();
  const jobs = /* @__PURE__ */ new Map();
  const allJobs = /* @__PURE__ */ new Set();
  const total = emptyRow("");
  for (const f of facts) {
    const r = m.get(f.key) ?? emptyRow(f.key);
    for (const x of [r, total]) {
      if (f.kind === "lead") {
        x.leads += 1;
        if (f.won) x.won += 1;
      } else if (f.kind === "estimate") {
        assertCents(f.cents);
        if (f.sent) x.sent += 1;
        if (f.signed) {
          x.signed += 1;
          x.signedCents += f.cents;
        }
      } else {
        assertCents(f.cents);
        x.invoices += 1;
        x.revenueCents += f.cents;
      }
    }
    if (f.kind === "invoice") {
      const s = jobs.get(f.key) ?? /* @__PURE__ */ new Set();
      s.add(f.jobId);
      jobs.set(f.key, s);
      allJobs.add(f.jobId);
    }
    m.set(f.key, r);
  }
  const finish = (x, nJobs) => {
    assertCents(x.revenueCents);
    assertCents(x.signedCents);
    x.jobs = nJobs;
    x.wonPct = x.leads > 0 ? divHalfUp(x.won * 100, x.leads) : 0;
    x.avgCents = nJobs > 0 ? divHalfUp(x.revenueCents, nJobs) : 0;
    return x;
  };
  const rows = [...m.values()].map((r) => finish(r, jobs.get(r.key)?.size ?? 0)).sort(
    (a, b) => (a.key === noneKey ? 1 : 0) - (b.key === noneKey ? 1 : 0) || b.revenueCents - a.revenueCents || b.leads - a.leads || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  );
  return { rows, total: finish(total, allJobs.size) };
}

// ../mt/packages/estimating-engine/src/purchase.ts
function purchasePacks(qty, packSize) {
  const q = dec(qty);
  if (q.isNegative()) throw new Error("quantity must be \u2265 0");
  const hasPack = packSize !== void 0 && packSize !== null && String(packSize).trim() !== "" && dec(packSize).gt(0);
  const p = hasPack ? dec(packSize) : dec(1);
  return { packs: q.div(p).ceil().toString(), checkPack: !hasPack };
}
function sumQty(qs) {
  return qs.reduce((a, x) => a.plus(dec(x)), dec(0)).toString();
}
function packCostCents(unitCostCents, packSize) {
  const hasPack = packSize !== void 0 && packSize !== null && String(packSize).trim() !== "" && dec(packSize).gt(0);
  return roundCents(dec(unitCostCents).times(hasPack ? dec(packSize) : dec(1)));
}
function orderCostCents(lines) {
  return lines.reduce((a, l) => a + roundCents(dec(l.qty).times(dec(l.costCents))), 0);
}
var DEFAULT_PO_TAX_PPM = DEFAULT_TAX_PPM;
function poTotals(lines, taxRatePpm2) {
  if (!ppmOk(taxRatePpm2)) throw new RangeError("purchase order: the tax rate is whole ppm 0\u20261 000 000");
  const priced = lines.filter((l) => typeof l.costCents === "number" && Number.isFinite(l.costCents));
  const subtotalCents = orderCostCents(priced);
  const taxCents = roundCents(dec(subtotalCents).mul(ppm(taxRatePpm2)));
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents, unpriced: lines.length - priced.length };
}

// ../mt/packages/estimating-engine/src/orderNeed.ts
var packOf = (p) => p !== void 0 && p !== null && String(p).trim() !== "" && dec(p).gt(0) ? dec(p) : dec(1);
var STEPS = 2e3;
function wholePacks(extra, bySize) {
  const packs = [...bySize].map(([p, n]) => ({ p: dec(p), n: n.floor() })).filter((x) => x.n.gt(0)).sort((a, b) => b.p.cmp(a.p));
  let best = dec(0);
  let steps = 0;
  const go = (i, sum2) => {
    if (sum2.gt(best)) best = sum2;
    const x = packs[i];
    if (!x || best.eq(extra)) return;
    const fit = extra.minus(sum2).div(x.p).floor();
    for (let k = fit.lt(x.n) ? fit : x.n; !k.isNegative(); k = k.minus(1)) {
      if (++steps > STEPS || best.eq(extra)) return;
      go(i + 1, sum2.plus(k.times(x.p)));
    }
  };
  go(0, dec(0));
  return best;
}
function orderNeed(i) {
  const need = dec(i.need);
  const mine = dec(i.own ?? 0);
  const skip = dec(i.skip ?? 0);
  if (need.isNegative() || mine.isNegative() || skip.isNegative()) throw new Error("quantity must be \u2265 0");
  const zero2 = dec(0);
  const own = i.skipped ? zero2 : mine.gt(need) ? need : mine;
  const want = need.minus(own);
  let ordered = zero2;
  const bySize = /* @__PURE__ */ new Map();
  for (const l of i.ordered ?? []) {
    const q = dec(l.qty);
    if (q.isNegative()) throw new Error("quantity must be \u2265 0");
    if (q.isZero()) continue;
    const p = packOf(l.packSize);
    ordered = ordered.plus(q.times(p));
    bySize.set(p.toString(), (bySize.get(p.toString()) ?? zero2).plus(q));
  }
  const left = want.minus(ordered);
  const missing = left.gt(0) ? left : zero2;
  const dropped = i.skipped || skip.gt(missing) ? missing : skip;
  const order = missing.minus(dropped);
  const over = left.isNegative() ? wholePacks(left.negated(), bySize) : zero2;
  return {
    own: own.toString(),
    ownFree: mine.minus(own).toString(),
    ordered: ordered.toString(),
    order: order.toString(),
    dropped: dropped.toString(),
    ...purchasePacks(order, i.packSize),
    over: over.toString()
  };
}
var packsToUnits = (packs, packSize) => dec(packs).times(packOf(packSize)).toString();

// ../mt/packages/estimating-engine/src/index.ts
var ENGINE_VERSION = "0.1.3";
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AGING_BUCKETS,
  ANCHORS,
  CATALOG_MARKUP_MAX_BPS,
  CONTRACT_KINDS,
  D,
  DEFAULT_COMPANY_MATERIAL_MARKUP_BPS,
  DEFAULT_ELBOW_ANGLE,
  DEFAULT_GUARD_KITS,
  DEFAULT_GUTTER_RULES,
  DEFAULT_HANGER_BY_MOUNT,
  DEFAULT_HANGER_KITS,
  DEFAULT_JOINTS,
  DEFAULT_PO_TAX_PPM,
  DEFAULT_SIZING,
  DEFAULT_SPIKE_LENGTH_IN,
  DEFAULT_TAX,
  DEFAULT_TAX_PPM,
  DEFAULT_WALL_KITS,
  DEFAULT_WALL_KIT_BY_WALL,
  DRAIN_ELBOWS,
  DRAIN_OFFSET_IN,
  DS_PIECE_IN,
  DS_ROUND_STEPS_FT,
  ENGINE_VERSION,
  FormulaError,
  GUARD_CHOICES,
  GUTTER_MOUNTS,
  GUTTER_PARTS_VERSION,
  GUTTER_SECTIONS,
  KITS_BEFORE_17,
  LEADER_HEADS,
  LINE_GROUPS,
  PPM_MAX,
  RULES_BEFORE_17,
  RULES_BEFORE_18,
  RULES_BEFORE_19,
  SECTIONS_MAX,
  SECTION_ID_MAX,
  SECTION_TITLE_MAX,
  SPIKE_LENGTHS,
  ValidationError,
  WHY_RULES,
  WOOD_SCREW,
  WOOD_SCREWS,
  acceptPayment,
  activeLines,
  agingBucket,
  approveChangeOrder,
  approveChangeOrderCredit,
  autoApplyOrder,
  bendOf,
  bps,
  bpsFromPpm,
  canIssue,
  catalogCost,
  catalogMarkupFor,
  catalogPrice,
  categoryTotals,
  ceilTo,
  centsToDecimal,
  centsToMillicents,
  changeOrderFloorCents,
  changeOrderInvoiceDue,
  changeOrderTotals,
  clientMoney,
  computeAllOptional,
  computeCustomOption,
  computeDeposit,
  computeGutterParts,
  computeOption,
  contractStatement,
  costAtTax,
  costUnknown,
  costWithoutTax,
  costWithoutTaxMillicents,
  countedSections,
  creditApplyLimit,
  creditNoteRemaining,
  creditNoteStatement,
  creditNoteTaxCents,
  creditRefundLimit,
  dec,
  defaultElbowsFor,
  defaultHangerKit,
  defaultOffsetsFor,
  depositAmount,
  depositSettingFromRule,
  depositTaxPart,
  discountBps,
  downspoutLengthIn,
  downspoutNeedIn,
  downspoutOrderIn,
  downspoutSticks,
  dsKindSticks,
  dsRoundedIn,
  dsStoriesDown,
  dsStoryOf,
  effectiveMarkupBps,
  evalFormula,
  evaluate,
  exactUnitCost,
  fieldBendOf,
  fieldElbowsOf,
  fmtUsd,
  gutterPreview,
  invoiceOwes,
  invoiceTaxShare,
  invoicedCents,
  invoicesOwe,
  isSubsection,
  jobContractCents,
  jobContractTaxCents,
  jobLineQty,
  jobLinesBelowInvoiced,
  jobLinesTotals,
  keptBack,
  knownMetal,
  lineCost,
  lineFigures,
  lineProfit,
  lineTotal,
  marginPctOf,
  markupBpsForPrice,
  metalOf,
  millicentsToCents,
  nextInvoiceDeduct,
  optionProfit,
  orderCostCents,
  orderNeed,
  outletSplashRun,
  owedByClient,
  packCostCents,
  packsToUnits,
  parse,
  parseMoneyToCents,
  parsePctToBps,
  parsePctToPpm,
  parseQty,
  partChange,
  partsCost,
  pitchFactor,
  poTotals,
  ppm,
  ppmOk,
  ppmToPctText,
  pretaxFromInclusive,
  priceGap,
  progressAmount,
  progressShare,
  purchasePacks,
  purchaseQty,
  purchaseTax,
  refundAllocation,
  resolveGutterRules,
  roundCents,
  salesFunnel,
  sectionIdOk,
  sectionSubtotals,
  signedChangeTotals,
  sizeGutterRun,
  sumCents,
  sumQty,
  taxModeFor,
  taxRatePpm,
  taxWithRatePpm,
  totalsBy,
  typedHeightIn,
  unitCostDec,
  visitParts,
  wholeFt,
  wholePct
});
/*! Bundled license information:

decimal.js/decimal.mjs:
  (*!
   *  decimal.js v10.4.3
   *  An arbitrary-precision Decimal type for JavaScript.
   *  https://github.com/MikeMcl/decimal.js
   *  Copyright (c) 2022 Michael Mclaughlin <M8ch88l@gmail.com>
   *  MIT Licence
   *)
*/
