import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import type { TripCategoryTotal } from "@/lib/trips";

/**
 * Per-category spending breakdown for a trip: a donut (center = total
 * spent) and dense rows — color dot, name, share %, amount, thin
 * progress bar. Dense, tabular and restrained, in the IB screen's
 * spirit: no gradients, no large emoji, the category's own color only
 * on the dot, the donut and the bar.
 */
export function TripCategoryBreakdown({
  rows,
  total,
  format,
}: {
  rows: TripCategoryTotal[];
  total: number;
  /** The same amount formatting the page uses (trip currency). */
  format: (n: number) => string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="md:flex md:items-center md:gap-6">
        <div className="h-48 md:w-56 md:shrink-0 relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="amount"
                nameKey="name"
                innerRadius={58}
                outerRadius={86}
                paddingAngle={3}
                stroke="#18181b"
                strokeWidth={2}
              >
                {rows.map((r) => (
                  <Cell key={r.key} fill={r.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <p className="text-[11px] text-zinc-500">סך הכל</p>
            <p className="text-lg font-bold tabular-nums text-zinc-100">{format(total)}</p>
          </div>
        </div>

        <div className="flex-1 divide-y divide-zinc-800 mt-2 md:mt-0">
          {rows.map((r) => (
            <div key={r.key} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-center gap-2.5 text-sm">
                <span className="size-2.5 rounded-full shrink-0" style={{ background: r.color }} />
                <span className="flex-1 min-w-0 truncate font-medium text-zinc-100">{r.name}</span>
                <span className="text-xs text-zinc-500 tabular-nums shrink-0 w-11 text-start">
                  {Math.round(r.share)}%
                </span>
                <span className="font-semibold tabular-nums shrink-0 w-24 text-start text-zinc-100">
                  {format(r.amount)}
                </span>
              </div>
              <div className="h-1 rounded-full bg-zinc-800 mt-1.5 overflow-hidden" dir="ltr">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${r.share}%`, background: r.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
