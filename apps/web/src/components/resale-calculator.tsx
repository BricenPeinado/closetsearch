import { useState } from "react";
import { currencyFractionDigits, formatMinorMoney } from "../product-formatting";

function minor(input: string, digits: number) {
  const match = /^(\d{1,10})(?:\.(\d+))?$/.exec(input.trim());
  if (!match || (match[2]?.length ?? 0) > digits) return;
  return BigInt(match[1] + (match[2] ?? "").padEnd(digits, "0"));
}

export function resaleScenario(
  purchase: number,
  sale: string,
  fees: string,
  expenses: string,
  digits: number,
) {
  const proceeds = minor(sale, digits);
  const points = minor(fees, 2);
  const costs = minor(expenses, digits);
  if (
    proceeds === undefined ||
    points === undefined ||
    costs === undefined ||
    proceeds <= 0n ||
    points > 10000n ||
    !Number.isSafeInteger(purchase) ||
    purchase <= 0
  )
    return;
  const fee = (proceeds * points + 5000n) / 10000n;
  const result = Number(proceeds - fee - costs - BigInt(purchase));
  return Number.isSafeInteger(result) ? { fee: Number(fee), result } : undefined;
}

export function ResaleCalculator({ amount, currency }: { amount: number; currency: string }) {
  const [sale, setSale] = useState("");
  const [fees, setFees] = useState("");
  const [expenses, setExpenses] = useState("");
  const digits = currencyFractionDigits(currency);
  const purchase = Math.round(amount * 10 ** digits);
  const format = (n: number) => formatMinorMoney(n, currency, undefined, digits);
  const scenario = resaleScenario(purchase, sale, fees, expenses, digits);
  return (
    <details className="resale-calculator">
      <summary>Estimate resale proceeds</summary>
      <p>
        Purchase price {format(purchase)} · {currency}. Enter your own selling price, fee percentage
        and total extra costs, including shipping, tax and repairs. Enter 0 if there are none.
      </p>
      <div>
        <label>
          Resale price ({currency})
          <input
            inputMode="decimal"
            value={sale}
            onChange={(e) => setSale(e.target.value)}
            maxLength={14}
          />
        </label>
        <label>
          Selling fee (%)
          <input
            inputMode="decimal"
            value={fees}
            onChange={(e) => setFees(e.target.value)}
            maxLength={6}
          />
        </label>
        <label>
          Other costs ({currency})
          <input
            inputMode="decimal"
            value={expenses}
            onChange={(e) => setExpenses(e.target.value)}
            maxLength={14}
          />
        </label>
      </div>
      <output aria-live="polite">
        {scenario
          ? "Selling fee " +
            format(scenario.fee) +
            " · Estimated " +
            (scenario.result < 0 ? "loss " : "profit ") +
            format(Math.abs(scenario.result))
          : sale && fees && expenses
            ? "Check the amounts and enter a fee between 0 and 100%."
            : "Enter all three amounts to see the estimate."}
      </output>
      <small>
        This calculation uses your assumptions. Actual selling prices and costs can differ.
      </small>
    </details>
  );
}
