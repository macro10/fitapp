// Body weight page (/body-weight), opened from Home's profile sheet.
// Quick add (wheels for whole + tenths or a typed number, prefilled from the last entry, date pill that
// opens the native picker; one entry per day, so a date that already has one is replaced), "change vs 30 days ago", an all-time chart, and the list with delete + Undo.
// Entries are stored in the unit entered (ADR 0002) and shown in the user's Weight Unit.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarDays, ChevronDown, Scale, Trash2Icon } from "lucide-react";
import { TopBar } from "./ui/top-bar";
import { Button } from "./ui/button";
import { WheelPicker, WheelPickerWrapper } from "./ui/wheel-picker";
import { undoToast } from "./ui/undo-toast";
import { toast } from "../hooks/use-toast";
import { deleteBodyWeightEntry, getBodyWeightEntries, saveBodyWeightEntry } from "../api";
import { useWeightUnit } from "../contexts/PreferencesContext";
import { convertWeight, formatWeight, formatWeightNumber, roundWeight } from "../utils/weight";
import { formatShortDate } from "../utils/formatDate";
import {
  WHEEL_RANGE, changeVs30DaysAgo, entryWeight, formatDayLabel, prefillWeight, sortNewestFirst, toDateKey,
  wheelParts,
} from "../utils/bodyWeight";

/** A weight as the readout shows it: always one decimal ("195.0"). */
const toReadout = (n) => Number(n).toFixed(1);

const MAX_WEIGHT = 9999.9; // backend: 5 digits, 1 decimal
const WHEEL_ITEM_HEIGHT = 40; // same as the logger's wheels

const wholeOptions = Object.fromEntries(
  Object.entries(WHEEL_RANGE).map(([unit, { min, max }]) => [
    unit,
    Array.from({ length: max - min + 1 }, (_, i) => ({ label: String(min + i), value: String(min + i) })),
  ])
);
const tenthOptions = Array.from({ length: 10 }, (_, i) => ({ label: `.${i}`, value: String(i) }));

/** Whole + tenths wheels for a body weight (a typed value outside the wheel range shows clamped). */
function WeightWheels({ weight, unit, onChange }) {
  const { whole, tenth } = wheelParts(weight, unit);
  return (
    <div className="rounded-lg border bg-background" data-testid="bw-wheels">
      <WheelPickerWrapper className="w-full border-0 bg-transparent">
        <WheelPicker
          options={wholeOptions[unit] ?? wholeOptions.lb}
          value={String(whole)}
          onValueChange={(v) => onChange(roundWeight(Number(v) + tenth / 10))}
          infinite={false}
          optionItemHeight={WHEEL_ITEM_HEIGHT}
        />
        <WheelPicker
          options={tenthOptions}
          value={String(tenth)}
          onValueChange={(v) => onChange(roundWeight(whole + Number(v) / 10))}
          infinite
          optionItemHeight={WHEEL_ITEM_HEIGHT}
        />
      </WheelPickerWrapper>
    </div>
  );
}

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
      return toReadout(roundWeight(n));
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
    typeWeight(toReadout(prefillWeight(entries, unit) ?? WHEEL_RANGE[unit]?.start ?? WHEEL_RANGE.lb.start));
  }, [status, entries, unit]);

  const goBack = () => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate("/");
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
      typeWeight(toReadout(n));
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
        <form onSubmit={submit} aria-label="Add body weight" className="space-y-4 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Log weight</h2>
            {/* The native date input sits invisibly over the pill, so a tap opens the system picker */}
            <label className="relative inline-flex h-9 items-center gap-1.5 rounded-full border bg-background px-3 text-sm font-medium focus-within:ring-2 focus-within:ring-ring">
              <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span data-testid="bw-date-label">{date ? formatDayLabel(date, today) : "Pick a date"}</span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <input id="bw-date" aria-label="Date" type="date" max={today} value={date}
                onChange={(e) => setPickedDate(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </label>
          </div>

          <div className="flex items-baseline justify-center gap-1.5">
            <input
              id="bw-weight"
              aria-label={`Weight (${unit})`}
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0.1"
              max={MAX_WEIGHT}
              value={weight}
              onChange={(e) => typeWeight(e.target.value)}
              className="w-36 rounded-md bg-transparent text-right text-4xl font-bold tabular-nums outline-none [appearance:textfield] focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="w-8 text-lg font-medium text-muted-foreground">{unit}</span>
          </div>

          <WeightWheels weight={weight} unit={unit} onChange={(n) => typeWeight(toReadout(n))} />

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
            {entries.length === 1 && (
              <p data-testid="bw-trend-hint" className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                Log another weigh-in to see your trend chart.
              </p>
            )}
            <section aria-label="Entries">
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">History</h2>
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
