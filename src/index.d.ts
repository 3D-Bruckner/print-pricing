export type Material = "PLA" | "PETG";

export type Rates = {
  readonly perKg: Readonly<Record<Material, number>>;
  readonly perHour: number;
  readonly orderFee: number;
  readonly multicolorSurcharge: number;
};

/** An extra part that counts towards the price. */
export type AddOnLine = { pricePerPiece: number; quantity: number };

export type PriceInput = {
  /** Slicer total in grams, flush waste included. */
  weightGrams: number;
  printTimeMinutes: number;
  multicolor: boolean;
  material: Material;
  addOns?: readonly AddOnLine[];
};

export type PriceParts = { material: number; time: number; multicolor: number; addOns: number; fee: number };

export const RATES: Rates;
/** The inputs the formulas read, besides the rates. */
export type PriceInputs = { gramsPla: number; gramsPetg: number; printHours: number; multicolorShare: number };
export type PriceFormula = { readonly name: "timePart" | "materialPart" | "single" | "multi" | "price"; readonly expression: string };
/** The price as formulas, in order; the planner uses the same text. */
export const PRICE_FORMULAS: readonly PriceFormula[];
export function rateValues(rates?: Rates): Record<"ratePerKgPla" | "ratePerKgPetg" | "ratePerHour" | "rateOrderFee" | "rateMulticolorSurcharge", number>;
export function evaluate(expression: string, names: Record<string, number>): number;
export function priceValues(inputs: PriceInputs, rates?: Rates): Record<PriceFormula["name"], number> & Record<string, number>;
export const ESTIMATE_SPREAD: number;
export function multicolorPrice(singleColorPrice: number, rates?: Rates): number;
export function exactPrice(input: PriceInput, rates?: Rates): number;
export function roundUpEuros(price: number): number;
export function customerPrice(input: PriceInput, rates?: Rates): number;
export function priceParts(input: PriceInput, rates?: Rates): PriceParts;
export function estimateRange(input: PriceInput, rates?: Rates): { low: number; high: number };
