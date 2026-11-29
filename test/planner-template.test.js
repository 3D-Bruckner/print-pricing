// The planner's model of the print business (planner/print-orders.json, a stream template the planner imports) must price an order the
// way exactPrice does. Its price formulas are arithmetic, parentheses and round(x, digits), which read the same as JavaScript, so this
// test evaluates them here instead of needing the planner.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { exactPrice, RATES } from "../src/index.js";

const template = JSON.parse(readFileSync(new URL("../planner/print-orders.json", import.meta.url), "utf8"));
const { variables, formulas } = template.definition;
const defaults = Object.fromEntries(variables.map((v) => [v.key, v.default]));
const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits;
const PRICE = ["timePart", "materialPart", "single", "multi", "revenuePerOrder"];

function revenuePerOrder(values) {
  const names = { ...defaults, ...values };
  for (const name of PRICE) {
    const f = formulas.find((x) => x.name === name);
    assert.ok(f, `the template has no formula ${name}`);
    assert.match(f.expression, /^[\w\s.+\-*/(),]+$/, `${name} uses only arithmetic and round`);
    names[name] = new Function("round", ...Object.keys(names), `return ${f.expression};`)(round, ...Object.values(names));
  }
  return names.revenuePerOrder;
}

test("the template is a planner stream template", () => {
  assert.equal(template.format, "planner-stream");
  assert.equal(template.version, 1);
});

test("its rates are print-pricing's", () => {
  assert.deepEqual(
    [defaults.ratePerKgPla, defaults.ratePerKgPetg, defaults.ratePerHour, defaults.rateOrderFee, defaults.rateMulticolorSurcharge],
    [RATES.perKg.PLA, RATES.perKg.PETG, RATES.perHour, RATES.orderFee, RATES.multicolorSurcharge],
  );
});

test("it prices an order like exactPrice", () => {
  for (const material of ["PLA", "PETG"])
    for (const multicolor of [false, true])
      for (let weightGrams = 0; weightGrams <= 1500; weightGrams += 37)
        for (let hours = 0; hours <= 48; hours += 1.75) {
          const planned = revenuePerOrder({
            gramsPlaPerOrder: material === "PLA" ? weightGrams : 0,
            gramsPetgPerOrder: material === "PETG" ? weightGrams : 0,
            printHoursPerOrder: hours,
            multicolorShare: multicolor ? 1 : 0,
          });
          const charged = exactPrice({ weightGrams, printTimeMinutes: hours * 60, multicolor, material });
          assert.ok(Math.abs(planned - charged) < 1e-9, `${weightGrams} g ${material}, ${hours} h, multicolour ${multicolor}: ${planned} ≠ ${charged}`);
        }
});
