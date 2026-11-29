import { describe, expect, it } from "vitest";
import {
  computeTripCategoryTotals,
  UNCATEGORIZED_COLOR,
  UNCATEGORIZED_KEY,
  UNCATEGORIZED_LABEL,
  type TripCategoryTx,
} from "./trips";

const cat = (id: string, name: string, color: string) => ({ id, name, color });
const tx = (
  amount: number,
  currency: string,
  amount_ils: number,
  category: { id: string; name: string; color: string } | null,
): TripCategoryTx => ({ amount, currency, amount_ils, category });

describe("computeTripCategoryTotals", () => {
  it("groups by category in the trip currency", () => {
    const { rows, total } = computeTripCategoryTotals(
      [
        tx(100, "EUR", 400, cat("food", "אוכל", "#e11d48")),
        tx(400, "ILS", 400, cat("food", "אוכל", "#e11d48")),
        tx(50, "EUR", 200, cat("transport", "תחבורה", "#2563eb")),
      ],
      "EUR",
      4,
    );
    expect(total).toBe(250);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      key: "food",
      name: "אוכל",
      color: "#e11d48",
      amount: 200,
      share: 80,
    });
    expect(rows[1]).toEqual({
      key: "transport",
      name: "תחבורה",
      color: "#2563eb",
      amount: 50,
      share: 20,
    });
  });

  it("groups transactions without a category under ללא קטגוריה", () => {
    const { rows, total } = computeTripCategoryTotals(
      [tx(30, "ILS", 30, null), tx(70, "ILS", 70, cat("food", "אוכל", "#e11d48"))],
      "ILS",
      undefined,
    );
    expect(total).toBe(100);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.name).toBe("אוכל");
    expect(rows[1]).toEqual({
      key: UNCATEGORIZED_KEY,
      name: UNCATEGORIZED_LABEL,
      color: UNCATEGORIZED_COLOR,
      amount: 30,
      share: 30,
    });
  });

  it("excludes transactions that fail conversion, exactly like the page total", () => {
    const { rows, total } = computeTripCategoryTotals(
      [
        tx(100, "EUR", 400, cat("food", "אוכל", "#e11d48")),
        tx(10, "USD", 35, cat("food", "אוכל", "#e11d48")),
      ],
      "EUR",
      undefined,
    );
    expect(total).toBe(100);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.amount).toBe(100);
  });

  it("returns empty rows and zero total for an empty list", () => {
    expect(computeTripCategoryTotals([], "EUR", 4)).toEqual({ rows: [], total: 0 });
  });

  it("rows always sum to the total", () => {
    const { rows, total } = computeTripCategoryTotals(
      [
        tx(123.45, "EUR", 500, cat("a", "א", "#111111")),
        tx(67.89, "EUR", 300, cat("b", "ב", "#222222")),
        tx(10, "ILS", 10, null),
      ],
      "EUR",
      4,
    );
    const sum = rows.reduce((s, r) => s + r.amount, 0);
    expect(sum).toBeCloseTo(total, 10);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(100, 10);
  });

  it("sorts rows by amount, largest first", () => {
    const { rows } = computeTripCategoryTotals(
      [
        tx(50, "ILS", 50, cat("a", "א", "#111111")),
        tx(200, "ILS", 200, cat("b", "ב", "#222222")),
        tx(100, "ILS", 100, cat("c", "ג", "#333333")),
      ],
      "ILS",
      undefined,
    );
    expect(rows.map((r) => r.key)).toEqual(["b", "c", "a"]);
  });
});
