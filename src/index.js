// The price of a 3D print from the slicer's weight and time. One calculator for everything that shows or suggests a price. Pure and without
// dependencies, so it runs in a browser as well as on a server.
//
// The formula itself is text (PRICE_FORMULAS), evaluated here by a small evaluator. The planner (MarcelBruckner-Business/planner) puts the
// same text into its model of the print business, so the price it plans with and the price customers pay are one formula, not two copies.

/** The selling rates in euros. Keep them in step with the "(pro Kilo)", "Druckzeit (pro Stunde)" and "Auftragspauschale" products in Invoice Ninja. */
export const RATES = Object.freeze({
  perKg: Object.freeze({ PLA: 45, PETG: 50 }),
  perHour: 1,
  orderFee: 2,
  /** Added to filament and time for multi-colour prints: AMS wear and handling. Flush waste and colour-change time are already in the slicer's numbers. */
  multicolorSurcharge: 0.1,
});

/** How far a rough estimate may be off, either way. */
export const ESTIMATE_SPREAD = 0.125;

/**
 * The price as formulas, in order, each one able to use the ones before. Inputs: gramsPla and gramsPetg (slicer grams, flush waste
 * included), printHours, multicolorShare (1 for a multi-colour print, 0 for one colour, a share in between for a mix of prints) and the
 * rates as ratePerKgPla, ratePerKgPetg, ratePerHour, rateOrderFee and rateMulticolorSurcharge. Only + - * /, parentheses and round(x, digits).
 */
export const PRICE_FORMULAS = Object.freeze(
  [
    ["timePart", "printHours * ratePerHour"],
    ["materialPart", "gramsPla / 1000 * ratePerKgPla + gramsPetg / 1000 * ratePerKgPetg"],
    ["single", "materialPart + timePart + rateOrderFee"],
    // The surcharge covers wear and handling of the print, so it leaves out the order fee.
    ["multi", "(single - rateOrderFee) * (1 + rateMulticolorSurcharge) + rateOrderFee"],
    ["price", "(1 - multicolorShare) * round(single, 2) + multicolorShare * round(multi, 2)"],
  ].map(([name, expression]) => Object.freeze({ name, expression })),
);

/** The rates under the names the formulas use. */
export const rateValues = (rates = RATES) => ({
  ratePerKgPla: rates.perKg.PLA,
  ratePerKgPetg: rates.perKg.PETG,
  ratePerHour: rates.perHour,
  rateOrderFee: rates.orderFee,
  rateMulticolorSurcharge: rates.multicolorSurcharge,
});

/** Evaluates one expression of the formula language above with the given names. Throws on anything else. */
export function evaluate(expression, names) {
  const tokens = expression.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|\S/g) ?? [];
  let i = 0;
  const fail = (why) => {
    throw new Error(`print-pricing: ${why} in the expression "${expression}"`);
  };
  const expect = (t) => (tokens[i] === t ? i++ : fail(`"${t}" expected`));
  const atom = () => {
    const t = tokens[i++];
    if (t === undefined) return fail("an end too early");
    if (t === "(") {
      const v = sum();
      expect(")");
      return v;
    }
    if (t === "-") return -atom();
    if (/^\d/.test(t)) return Number(t);
    if (t === "round") {
      expect("(");
      const x = sum();
      expect(",");
      const scale = 10 ** sum();
      expect(")");
      return Math.round(x * scale) / scale;
    }
    if (/^[A-Za-z_]/.test(t)) return Object.hasOwn(names, t) ? names[t] : fail(`the unknown name ${t}`);
    return fail(`"${t}"`);
  };
  const product = () => {
    let v = atom();
    while (tokens[i] === "*" || tokens[i] === "/") v = tokens[i++] === "*" ? v * atom() : v / atom();
    return v;
  };
  const sum = () => {
    let v = product();
    while (tokens[i] === "+" || tokens[i] === "-") v = tokens[i++] === "+" ? v + product() : v - product();
    return v;
  };
  const v = sum();
  if (i < tokens.length) fail(`"${tokens[i]}"`);
  return v;
}

/** Every formula's value for the inputs, unrounded but for price. */
export function priceValues(inputs, rates = RATES) {
  const names = { ...inputs, ...rateValues(rates) };
  for (const f of PRICE_FORMULAS) names[f.name] = evaluate(f.expression, names);
  return names;
}

const addOnsTotal = (addOns = []) => addOns.reduce((sum, a) => sum + a.pricePerPiece * a.quantity, 0);
const toCents = (x) => Math.round(x * 100) / 100;

const valuesOf = ({ weightGrams, printTimeMinutes, multicolor, material }, rates) =>
  priceValues(
    {
      gramsPla: material === "PETG" ? 0 : weightGrams,
      gramsPetg: material === "PETG" ? weightGrams : 0,
      printHours: printTimeMinutes / 60,
      multicolorShare: multicolor ? 1 : 0,
    },
    rates,
  );

/** A single-colour price with the multi-colour surcharge on everything but the order fee. */
export const multicolorPrice = (singleColorPrice, rates = RATES) =>
  evaluate(PRICE_FORMULAS.find((f) => f.name === "multi").expression, { single: singleColorPrice, ...rateValues(rates) });

/** What the formula gives, to the cent. Quotes and invoices use this amount. Add-ons come after the surcharge: it covers the print, not bought parts. */
export function exactPrice(input, rates = RATES) {
  const v = valuesOf(input, rates);
  return toCents((input.multicolor ? v.multi : v.single) + addOnsTotal(input.addOns));
}

/** A price as customers see it: rounded up to whole euros (from the cents, so a float's 6.0000001 stays 6). */
export const roundUpEuros = (price) => Math.ceil(Math.round(price * 100) / 100);

/** The price customers see for a print: the exact one rounded up, at least 1 €. */
export function customerPrice(input, rates = RATES) {
  return Math.max(1, roundUpEuros(exactPrice(input, rates)));
}

/** What a price is made of, in euros and unrounded. */
export function priceParts(input, rates = RATES) {
  const v = valuesOf(input, rates);
  return {
    material: v.materialPart,
    time: v.timePart,
    multicolor: input.multicolor ? v.multi - v.single : 0,
    addOns: addOnsTotal(input.addOns),
    fee: rates.orderFee,
  };
}

/** A rough price range around the formula's price, unrounded. */
export function estimateRange(input, rates = RATES) {
  const v = valuesOf(input, rates);
  const price = (input.multicolor ? v.multi : v.single) + addOnsTotal(input.addOns);
  return { low: price * (1 - ESTIMATE_SPREAD), high: price * (1 + ESTIMATE_SPREAD) };
}
