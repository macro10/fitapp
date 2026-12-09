// Body weight page (/body-weight), opened from Home's profile sheet.
// Quick add (prefilled from the last entry, 0.1 steps, editable date; one entry per day, so a date that
// already has one is replaced), "change vs 30 days ago", an all-time chart, and the list with delete + Undo.
// Entries are stored in the unit entered (ADR 0002) and shown in the user's Weight Unit.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Minus, Plus, Scale, Trash2Icon } from "lucide-react";
import { TopBar } from "./ui/top-bar";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { undoToast } from "./ui/undo-toast";
import { toast } from "../hooks/use-toast";
import { deleteBodyWeightEntry, getBodyWeightEntries, saveBodyWeightEntry } from "../api";
import { useWeightUnit } from "../contexts/PreferencesContext";
import { convertWeight, formatWeight, formatWeightNumber, roundWeight } from "../utils/weight";
import { formatShortDate } from "../utils/formatDate";
import {
  changeVs30DaysAgo, entryWeight, prefillWeight, sortNewestFirst, toDateKey,
} from "../utils/bodyWeight";

const MAX_WEIGHT = 9999.9; // backend: 5 digits, 1 decimal

/** Entries with `entry` put in (replacing any on its date), newest first. */
const upsert = (entries, entry) =>
  sortNewestFirst([...entries.filter((e) => e.date !== entry.date && e.id !== entry.id), entry]);

function ChangeVs30Days({ change, unit }) {
  if (change == null) return null;
  const sign = change > 0 ? "+" : change < 0 ? "−" : "±";
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5" data-testid="change-30d">
      <dt className="text-xs text-muted-foreground">Change vs 30 days ago</dt>
      <dd className="text-lg font-semibold tabular-nums">
        {sign}{formatWeight(Math.abs(change), unit)}
      </dd>
    </div>
  );
}

function BodyWeightChart({ entries, unit }) {
  const data = useMemo(
    () => [...entries].reverse().map((e) => ({
      date: e.date,
      label: formatShortDate(e.date),
      weight: roundWeight(entryWeight(e, unit)),
    })),
    [entries, unit]
  );
  if (data.length < 2) return null;
  return (
    <section aria-label="Body weight chart" className="rounded-xl border bg-card p-2">
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" vertical={false} />
          <XAxis dataKey="label" tickLine={false} tick={{ fontSize: 12 }} minTickGap={24} />
          <YAxis domain={["auto", "auto"]} tickFormatter={(v) => formatWeightNumber(v, unit)} tickLine={false} tick={{ fontSize: 12 }} width={48} />
          <Tooltip formatter={(v) => [formatWeight(v, unit), "Body weight"]} />
          <Line type="monotone" dataKey="weight" stroke="hsl(var(--primary))" strokeWidth={2} dot={data.length <= 31} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}

export default function BodyWeightPage() {
  const unit = useWeightUnit();
  const navigate = useNavigate();
  const location = useLocation();
  const [entries, setEntries] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [weight, setWeight] = useState("");
  const [pickedDate, setPickedDate] = useState(null); // null = today (stays current if left open); '' = cleared
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const prefilled = useRef(false);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  // The input is always in the current unit: re-convert it if the preference changes (e.g. arrives late)
  // `exactWeight` keeps the unrounded converted value so switching back and forth doesn't drift.
  const inputUnit = useRef(unit);
  const exactWeight = useRef(null);
  useEffect(() => {
    if (inputUnit.current === unit) return;
    const from = inputUnit.current;
    inputUnit.current = unit;
    setWeight((w) => {
      const n = convertWeight(exactWeight.current ?? w, from, unit);
      if (w === "" || !Number.isFinite(n)) return w;
      exactWeight.current = n;
      return String(roundWeight(n));
    });
  }, [unit]);
  const typeWeight = (value) => {
    exactWeight.current = null;
    setWeight(value);
    setFormError(null);
  };

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setEntries(sortNewestFirst(await getBodyWeightEntries()));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Prefill once, from the last entry in the user's unit
  useEffect(() => {
    if (status !== "ready" || prefilled.current) return;
    prefilled.current = true;
    const p = prefillWeight(entries, unit);
    if (p != null) typeWeight(String(p));
  }, [status, entries, unit]);

  const goBack = () => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate("/");
  };

  const nudge = (delta) => {
    const n = Number(weight);
    const base = weight !== "" && Number.isFinite(n) ? n : 0;
    typeWeight(String(Math.max(0, roundWeight(base + delta))));
  };

  const today = toDateKey();
  const date = pickedDate === null ? today : pickedDate;
  const replacing = entries.some((e) => e.date === date);

  const submit = async (ev) => {
    ev.preventDefault();
    const n = roundWeight(Number(weight));
    if (weight === "" || !Number.isFinite(n) || n <= 0 || n > MAX_WEIGHT) {
      setFormError(`Enter a weight between ${formatWeight(0.1, unit)} and ${formatWeight(MAX_WEIGHT, unit)}`);
      return;
    }
    if (!date) {
      setFormError("Pick a date");
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const saved = await saveBodyWeightEntry({ date, weight: n, weight_unit: unit });
      setEntries((prev) => upsert(prev, saved));
      typeWeight(String(n));
    } catch {
      toast({ title: "Couldn't save body weight", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry) => {
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    try {
      await deleteBodyWeightEntry(entry.id);
    } catch {
      // put it back unless a newer entry for that date was saved meanwhile
      setEntries((prev) => (prev.some((e) => e.date === entry.date) ? prev : upsert(prev, entry)));
      toast({ title: "Couldn't delete entry", variant: "destructive" });
      return;
    }
    undoToast({
      title: `${formatShortDate(entry.date)} entry deleted`,
      onUndo: async () => {
        // Restoring would replace an entry saved for that date since the delete: keep the newer one
        if (entriesRef.current.some((e) => e.date === entry.date)) {
          toast({ title: `Kept your newer ${formatShortDate(entry.date)} entry` });
          return;
        }
        try {
          const restored = await saveBodyWeightEntry({
            date: entry.date, weight: entry.weight, weight_unit: entry.weight_unit,
          });
          setEntries((prev) => upsert(prev, restored));
        } catch {
          toast({ title: "Couldn't restore entry", variant: "destructive" });
        }
      },
    });
  };

  const change = changeVs30DaysAgo(entries, unit);

  return (
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      <TopBar title="Body weight" onBack={goBack} />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-4">
        <form onSubmit={submit} aria-label="Add body weight" className="space-y-3 rounded-xl border bg-card p-3">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor="bw-weight" className="text-xs text-muted-foreground">
                Weight ({unit})
              </label>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0"
                  aria-label="Decrease by 0.1" onClick={() => nudge(-0.1)}>
                  <Minus className="h-4 w-4" />
                </Button>
                <Input
                  id="bw-weight"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0.1"
                  max={MAX_WEIGHT}
                  value={weight}
                  onChange={(e) => typeWeight(e.target.value)}
                  className="text-center text-lg font-semibold tabular-nums"
                />
                <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0"
                  aria-label="Increase by 0.1" onClick={() => nudge(0.1)}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="w-[9.5rem]">
              <label htmlFor="bw-date" className="text-xs text-muted-foreground">Date</label>
              <Input id="bw-date" type="date" max={today} value={date}
                onChange={(e) => setPickedDate(e.target.value)} />
            </div>
          </div>
          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          <Button type="submit" className="h-12 w-full rounded-xl text-base" disabled={saving || status !== "ready"}>
            {replacing ? "Replace entry" : "Add entry"}
          </Button>
        </form>

        {status === "loading" && (
          <div role="status" aria-label="Loading body weight" className="h-32 animate-pulse rounded-xl bg-muted" />
        )}
        {status === "error" && (
          <div role="alert" className="space-y-2 rounded-xl border p-4 text-sm">
            <p>Couldn't load your body weight.</p>
            <Button variant="outline" onClick={load}>Retry</Button>
          </div>
        )}
        {status === "ready" && entries.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center">
            <Scale className="h-6 w-6 text-muted-foreground" />
            <p className="font-medium">No body weight entries yet</p>
            <p className="text-sm text-muted-foreground">Add your first entry above to start tracking your trend.</p>
          </div>
        )}
        {status === "ready" && entries.length > 0 && (
          <>
            {change != null && (
              <dl className="grid grid-cols-1">
                <ChangeVs30Days change={change} unit={unit} />
              </dl>
            )}
            <BodyWeightChart entries={entries} unit={unit} />
            <section aria-label="Entries">
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Entries</h2>
              <ul className="divide-y rounded-xl border bg-card">
                {entries.map((e) => (
                  <li key={e.id} className="flex min-h-[3rem] items-center justify-between gap-2 pl-3 pr-1">
                    <span className="text-sm">{formatShortDate(e.date)}</span>
                    <span className="flex items-center gap-1">
                      <span className="font-semibold tabular-nums">{formatWeight(e.weight, unit, e.weight_unit)}</span>
                      <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground"
                        aria-label={`Delete ${formatShortDate(e.date)} entry`} onClick={() => remove(e)}>
                        <Trash2Icon className="h-4 w-4" />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
