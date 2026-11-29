import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, PencilLine, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useEffect, useState } from "react";
import { fetchTransactionsForTrip, type Transaction } from "@/lib/db";
import {
  computeTripCategoryTotals,
  deleteTrip,
  fetchTrip,
  fetchTripSpending,
  tripDurationDays,
  tripStatus,
  tripStatusLabel,
} from "@/lib/trips";
import { fetchRateToIls } from "@/lib/fx";
import { countryFlag } from "@/lib/flags";
import { txTypeLabel } from "@/lib/finance";
import { usePaymentMethods } from "@/lib/payment_methods";
import { useMemberLabels } from "@/lib/person";
import { cn } from "@/lib/utils";
import { amountInTripCurrency, updateTripCurrency } from "@/lib/trips";
import { TripCategoryBreakdown } from "@/components/trips/TripCategoryBreakdown";
import { TripCsvImport } from "@/components/trips/TripCsvImport";

export const Route = createFileRoute("/travel/$tripId")({
  head: () => ({ meta: [{ title: "טיול" }] }),
  component: TripDashboard,
});

function money(n: number, currency = "ILS") {
  return n.toLocaleString("he-IL", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
}

function TripDashboard() {
  const { tripId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const memberLabels = useMemberLabels();
  const { data: paymentMethods = [] } = usePaymentMethods();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: trip, isLoading: tripLoading } = useQuery({
    queryKey: ["trip", tripId],
    queryFn: () => fetchTrip(tripId),
    enabled: !!tripId,
  });
  const { data: spending } = useQuery({
    queryKey: ["trip", tripId, "spending"],
    queryFn: () => fetchTripSpending(tripId),
    enabled: !!tripId,
  });
  const { data: txs = [], isLoading: txLoading } = useQuery({
    queryKey: ["trip", tripId, "transactions"],
    queryFn: () => fetchTransactionsForTrip(tripId),
    enabled: !!tripId,
  });
  const { data: rate } = useQuery({
    queryKey: ["fx", trip?.currency],
    queryFn: () => fetchRateToIls(trip!.currency),
    enabled: !!trip?.currency,
    staleTime: 60 * 60 * 1000,
  });

  // A trip always follows the single currency its expenses were recorded in (e.g. EUR home-currency import).
  const txCurs = new Set(txs.map((t) => t.currency));
  const mismatch = trip && txCurs.size === 1 && !txCurs.has(trip.currency) ? [...txCurs][0]! : null;
  useEffect(() => {
    if (!mismatch) return;
    void updateTripCurrency(tripId, mismatch)
      .then(() => qc.invalidateQueries({ queryKey: ["trip", tripId] }))
      .catch((e) => console.error(e));
  }, [mismatch, tripId, qc]);
  const cur = mismatch ?? trip?.currency ?? "ILS";

  const deleteMutation = useMutation({
    mutationFn: () => deleteTrip(tripId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trips"] });
      toast.success("הטיול נמחק");
      navigate({ to: "/travel" });
    },
    onError: (e) => {
      console.error(e);
      toast.error("שגיאה במחיקה");
    },
  });

  if (tripLoading) {
    return (
      <AppShell>
        <p className="text-center text-sm text-zinc-500 py-10">טוען…</p>
      </AppShell>
    );
  }
  if (!trip) return null;

  const status = tripStatus(trip);
  const durationDays = tripDurationDays(trip);
  void spending;
  const ils = (n: number) => money(n, cur);
  const spentIls = txs.reduce((s, t) => s + (amountInTripCurrency(t, cur, rate) ?? 0), 0);
  // Same conversion and transaction set as spentIls, so the rows sum to the page total.
  const categoryTotals = computeTripCategoryTotals(txs, cur, rate);
  const hasBudget = trip.budget > 0;
  const budgetIls = hasBudget ? trip.budget : null;
  const remainingIls = budgetIls != null ? budgetIls - spentIls : null;
  const avgDaily = durationDays > 0 ? spentIls / durationDays : 0;

  const dateFmt = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString("he-IL", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <AppShell>
      <div className="bg-zinc-950 text-zinc-100 md:rounded-2xl md:border md:border-zinc-800 overflow-hidden">
        <header className="px-4 pt-4 pb-2 flex items-center gap-2">
          <Link to="/travel" className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-semibold truncate flex items-center gap-1.5">
              <span>{countryFlag(trip.country)}</span>
              {trip.name}
            </h1>
            <p className="text-xs text-zinc-500">
              {dateFmt(trip.start_date)} – {dateFmt(trip.end_date)} · {tripStatusLabel[status]} ·{" "}
              נשמר ב
              {cur === "ILS"
                ? "שקלים ₪"
                : cur === "EUR"
                  ? "יורו €"
                  : cur === "USD"
                    ? "דולר $"
                    : `-${cur}`}
            </p>
          </div>
          <Link
            to="/travel/$tripId/edit"
            params={{ tripId }}
            className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400"
          >
            <PencilLine className="size-4" />
          </Link>
          <button
            onClick={() => setConfirmDelete(true)}
            className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400"
          >
            <Trash2 className="size-4" />
          </button>
        </header>

        <div className="px-4 pb-6 space-y-5">
          {/* Overview — dense data strip, IB style */}
          <div className="rounded-2xl border border-zinc-800 overflow-hidden">
            <div className="grid grid-cols-3 gap-px bg-zinc-800">
              {hasBudget && (
                <StatCell label="תקציב" value={budgetIls != null ? ils(budgetIls) : "…"} />
              )}
              <StatCell label="הוצא בפועל" value={ils(spentIls)} />
              {hasBudget && (
                <StatCell
                  label="נותר"
                  value={remainingIls != null ? ils(remainingIls) : "…"}
                  valueClassName={
                    remainingIls != null && remainingIls < 0 ? "text-rose-400" : undefined
                  }
                />
              )}
              <StatCell label="תנועות" value={String(txs.length)} />
              <StatCell label="משך הטיול" value={`${durationDays} ימים`} />
              <StatCell label="ממוצע יומי" value={ils(avgDaily)} />
            </div>
          </div>

          {/* Category breakdown */}
          {categoryTotals.rows.length > 0 && (
            <div>
              <h2 className="text-xs font-medium text-zinc-500 mb-2">הוצאות לפי קטגוריה</h2>
              <TripCategoryBreakdown
                rows={categoryTotals.rows}
                total={categoryTotals.total}
                format={ils}
              />
            </div>
          )}

          {/* Timeline */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-medium text-zinc-500">תנועות הטיול</h2>
              <TripCsvImport tripId={tripId} tripCurrency={trip.currency} />
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 divide-y divide-zinc-800 overflow-hidden">
              {txLoading ? (
                <p className="text-center text-sm text-zinc-500 py-10">טוען…</p>
              ) : txs.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <p className="text-sm text-zinc-500">אין עדיין תנועות משויכות לטיול הזה</p>
                  <Link
                    to="/transactions/new"
                    search={{ trip: tripId }}
                    className="text-zinc-100 text-sm font-medium"
                  >
                    + הוספת הוצאה
                  </Link>
                </div>
              ) : (
                txs.map((tx) => (
                  <TripTxRow
                    key={tx.id}
                    tx={tx}
                    tripCurrency={cur}
                    rate={rate}
                    memberLabels={memberLabels}
                    paymentMethods={paymentMethods}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את "{trip.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              התנועות המשויכות לא יימחקו — הן פשוט יפסיקו להיות מקושרות לטיול. לא ניתן לשחזר את
              הטיול עצמו.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              מחק
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

function StatCell({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="bg-zinc-900 px-3 py-2.5">
      <p className="text-[11px] text-zinc-500">{label}</p>
      <p className={cn("text-sm font-semibold tabular-nums text-zinc-100 mt-0.5", valueClassName)}>
        {value}
      </p>
    </div>
  );
}

function TripTxRow({
  tx,
  tripCurrency,
  rate,
  memberLabels,
  paymentMethods,
}: {
  tx: Transaction;
  tripCurrency: string;
  rate: number | undefined;
  memberLabels: Record<string, string>;
  paymentMethods: { key: string; label: string }[];
}) {
  const isIn = tx.type === "income";
  const pmLabel = paymentMethods.find((p) => p.key === tx.payment_method)?.label;
  const dateFmt = new Date(tx.occurred_at + "T00:00:00").toLocaleDateString("he-IL", {
    day: "numeric",
    month: "short",
  });

  return (
    <Link
      to="/transactions/edit/$id"
      params={{ id: tx.id }}
      className="flex items-center gap-3 px-3 py-2.5 hover:bg-zinc-800/60"
    >
      <span
        className="size-2.5 rounded-full shrink-0"
        style={{ background: tx.category?.color ?? "#888" }}
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate text-zinc-100">{tx.title}</p>
        <p className="text-[11px] text-zinc-500 truncate">
          {tx.category?.name ?? txTypeLabel[tx.type]} · {dateFmt}
          {pmLabel ? ` · ${pmLabel}` : ""}
        </p>
      </div>
      <p
        className={cn(
          "font-semibold tabular-nums shrink-0 text-zinc-100",
          isIn ? "text-emerald-400" : undefined,
        )}
      >
        {isIn ? "+" : "−"}
        {money(
          amountInTripCurrency(tx, tripCurrency, rate) ?? Number(tx.amount_ils),
          amountInTripCurrency(tx, tripCurrency, rate) == null ? "ILS" : tripCurrency,
        )}
      </p>
    </Link>
  );
}
