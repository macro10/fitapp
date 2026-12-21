// Dev-only gallery (/dev/components): every shared component with realistic FitApp data and all its variants,
// so the UI atlas can show them side by side. Not linked anywhere; App.jsx only routes it outside production
// or when localStorage devGallery = "1". Sections have ids (#stat-tiles ...) the atlas scrolls to.
import { useState } from "react";
import { SectionLabel } from "../ui/section-label";
import { StatTiles, workoutStatItems } from "../ui/stat-tiles";
import { TrendChart } from "../ui/trend-chart";
import { WeekDaysNext, WeekDayLetters } from "../ui/week-days-next";
import { PrRow, prRowProps } from "../ui/pr-row";
import { ChoiceGroup } from "../ui/choice-group";
import { convertWeight, formatWeight } from "../../utils/weight";

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// One week, today = Thursday. marks: d done, r rest, m missed, b break, t today, T today done, f future.
function week(marks) {
  return [...marks].map((m, i) => ({
    name: NAMES[i], letter: NAMES[i][0],
    active: m === "d" || m === "T", isToday: m === "t" || m === "T", isFuture: m === "f",
    onBreak: m === "b", missed: m === "m",
  }));
}

const BENCH_E1RM = [176, 180, 178, 185, 188, 186, 192, 195, 194, 199, 203, 205].map((value, i) => ({
  x: `2026-${String(Math.floor(i / 2) + 7).padStart(2, "0")}-${i % 2 ? "18" : "04"}`, value,
}));
const BODY_WEIGHT = [198.4, 197.8, 197.0, 196.6, 196.8, 195.9, 195.2, 194.8].map((value, i) => ({
  x: `2026-${String(i + 5).padStart(2, "0")}-12`, value,
}));
const avg = (rows) => Math.round((rows.reduce((s, r) => s + r.value, 0) / rows.length) * 10) / 10;
const lb = (v) => formatWeight(v, "lb", "lb");
const kg = (v) => formatWeight(convertWeight(v, "lb", "kg"), "kg", "kg");

const PRS = [
  { kind: "heaviest", value: 225, previous_best: 215, unit: "lb", exercise_name: "Bench Press" },
  { kind: "e1rm", value: 253.5, previous_best: 246, unit: "lb", exercise_name: "Squat" },
  { kind: "reps", value: 15, previous_best: 12, unit: "reps", exercise_name: "Pull-Up" },
  { kind: "added", value: 25, previous_best: 20, unit: "lb", exercise_name: "Dips" },
  { kind: "distance", value: 8.2, previous_best: 7.5, unit: "km", exercise_name: "Running" },
  { kind: "pace", value: 312, previous_best: 325, unit: "km", exercise_name: "Running" },
];

function Variant({ title, children }) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function Section({ id, title, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4 space-y-4 border-t pt-6">
      <SectionLabel id={`${id}-h`}>{title}</SectionLabel>
      {children}
    </section>
  );
}

const AB = "grid gap-4 sm:grid-cols-2";

function StatTilesSection() {
  const strength = { volume: 12450, exerciseCount: 5, setCount: 17 };
  return (
    <Section id="stat-tiles" title="Stat tiles">
      <Variant title="Workout, lb"><StatTiles label="Workout stats" items={workoutStatItems(strength, "lb")} /></Variant>
      <Variant title="Workout, kg"><StatTiles label="Workout stats in kg" items={workoutStatItems(strength, "kg")} /></Variant>
      <Variant title="With cardio (4 tiles)">
        <StatTiles label="Workout stats with cardio" items={workoutStatItems({ ...strength, durationSec: 1500 }, "lb")} />
      </Variant>
      <Variant title="Cardio only">
        <StatTiles label="Cardio stats" items={workoutStatItems({ exerciseCount: 1, setCount: 0, durationSec: 2280 }, "lb", { showVolume: false })} />
      </Variant>
      <Variant title="Big numbers">
        <StatTiles label="All-time stats" items={workoutStatItems({ volume: 1284300, exerciseCount: 112, setCount: 1938 }, "lb")} />
      </Variant>
    </Section>
  );
}

function TrendChartSection() {
  const kgRows = BENCH_E1RM.map((r) => ({ ...r, value: convertWeight(r.value, "lb", "kg") }));
  const kgFmt = (v) => formatWeight(v, "kg", "kg");
  return (
    <Section id="trend-chart" title="Trend chart">
      <div className={AB}>
        <Variant title="Option A: line">
          <TrendChart look="line" label="Est. 1RM" data={BENCH_E1RM} formatValue={lb} formatTick={(v) => Math.round(v)} />
        </Variant>
        <Variant title="Option B: area">
          <TrendChart look="area" label="Est. 1RM (area)" data={BENCH_E1RM} formatValue={lb} formatTick={(v) => Math.round(v)} />
        </Variant>
        <Variant title="Option A: body weight + average">
          <TrendChart look="line" label="Body weight" data={BODY_WEIGHT} formatValue={lb} average={avg(BODY_WEIGHT)} height={180} />
        </Variant>
        <Variant title="Option B: body weight + average">
          <TrendChart look="area" label="Body weight (area)" data={BODY_WEIGHT} formatValue={lb} average={avg(BODY_WEIGHT)} height={180} />
        </Variant>
      </div>
      <Variant title="kg">
        <TrendChart label="Est. 1RM in kg" data={kgRows} formatValue={kgFmt} formatTick={(v) => Math.round(v)} height={180} />
      </Variant>
      <Variant title="One entry"><TrendChart label="Longest distance" data={[{ x: "2026-12-14", value: 5.2 }]} formatValue={(v) => `${v} km`} height={160} /></Variant>
      <Variant title="Loading"><TrendChart label="Est. 1RM" data={[]} loading formatValue={lb} height={160} /></Variant>
      <Variant title="Empty"><TrendChart label="Est. 1RM" data={[]} formatValue={kg} empty="Log a set of 12 reps or fewer to see this" height={160} /></Variant>
    </Section>
  );
}

const CREW = [
  { name: "You", marks: "drdtfff" },
  { name: "NoahTheBoss", marks: "ddrTfff" },
  { name: "Ging", marks: "bbbtfff" },
];

function WeekDaysSection() {
  const letters = week("rrrtfff");
  return (
    <Section id="week-days" title="Week days">
      {["a", "b"].map((look) => (
        <div key={look} className="space-y-4 rounded-xl border p-3">
          <p className="text-sm font-semibold">{look === "a" ? "Option A (Progress look)" : "Option B (Home look)"}</p>
          <Variant title="md, today open"><WeekDaysNext look={look} label={`This week ${look}`} days={week("drdtfff")} /></Variant>
          <Variant title="md, today done"><WeekDaysNext look={look} label={`Today done ${look}`} days={week("ddrTfff")} /></Variant>
          <Variant title="md, past week, missed days"><WeekDaysNext look={look} label={`Last week ${look}`} days={week("dmdrdmr")} /></Variant>
          <Variant title="md, on a break"><WeekDaysNext look={look} label={`Break week ${look}`} days={week("ddbbbbb")} /></Variant>
          <Variant title="sm, crew rows">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground" aria-hidden="true">Crew</span>
                <WeekDayLetters days={letters} />
              </div>
              {CREW.map((m) => (
                <div key={m.name} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm">{m.name}</span>
                  <WeekDaysNext size="sm" look={look} label={`${m.name} this week ${look}`} days={week(m.marks)} />
                </div>
              ))}
            </div>
          </Variant>
        </div>
      ))}
    </Section>
  );
}

function PrRowSection() {
  return (
    <Section id="pr-row" title="PR row">
      <Variant title="Records, lb (with trophy)">
        <div className="space-y-2 rounded-xl border bg-card p-3">
          {PRS.map((pr) => <PrRow key={pr.kind} mark sub={pr.exercise_name} {...prRowProps(pr, "lb")} />)}
        </div>
      </Variant>
      <Variant title="kg, no trophy">
        <div className="space-y-2 rounded-xl border bg-card p-3">
          {PRS.slice(0, 2).map((pr) => <PrRow key={pr.kind} {...prRowProps(pr, "kg")} />)}
        </div>
      </Variant>
      <Variant title="First record (no previous) / friend's bodyweight Est. 1RM (no value)">
        <div className="space-y-2 rounded-xl border bg-card p-3">
          <PrRow mark {...prRowProps({ kind: "heaviest", value: 135, previous_best: null, unit: "lb" })} sub="Overhead Press" />
          <PrRow mark {...prRowProps({ kind: "e1rm", value: null, previous_best: null, unit: "lb" })} sub="Pull-Up" />
        </div>
      </Variant>
      <Variant title="Long names">
        <div className="rounded-xl border bg-card p-3">
          <PrRow mark label="Heaviest" sub="Barbell Incline Bench Press (Close Grip)" value="1,005 lb" prev="1,000 lb" />
        </div>
      </Variant>
    </Section>
  );
}

const MUSCLES = ["All", "Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Cardio"].map((m) => ({ value: m.toLowerCase(), label: m }));

function ChoiceGroupSection() {
  const [unit, setUnit] = useState("lb");
  const [muscle, setMuscle] = useState("all");
  const [share, setShare] = useState("70");
  const [range, setRange] = useState("12w");
  return (
    <Section id="choice-group" title="Choice group">
      <ChoiceGroup label="Weight unit (segmented, md)" value={unit} onChange={setUnit}
        options={[{ value: "lb", label: "lb" }, { value: "kg", label: "kg" }]} />
      <ChoiceGroup label="Range (segmented, sm)" size="sm" value={range} onChange={setRange}
        options={[{ value: "4w", label: "4 wk" }, { value: "12w", label: "12 wk" }, { value: "6m", label: "6 mo" }, { value: "1y", label: "1 yr" }, { value: "all", label: "All" }]} />
      <ChoiceGroup label="Body weight share (segmented, lg, descriptions)" size="lg" value={share} onChange={setShare}
        options={[{ value: "50", label: "50%", description: "Push-up" }, { value: "70", label: "70%", description: "Dips" }, { value: "100", label: "100%", description: "Pull-up" }]} />
      <ChoiceGroup label="Muscle group (chips, sm)" variant="chips" size="sm" value={muscle} onChange={setMuscle} options={MUSCLES} />
      <ChoiceGroup label="Muscle group (chips, md, label hidden)" labelHidden variant="chips" value={muscle} onChange={setMuscle} options={MUSCLES.slice(0, 4)} />
    </Section>
  );
}

export default function ComponentGallery() {
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 pb-24 pt-6">
      <div>
        <h1 className="text-2xl font-bold">Component gallery</h1>
        <p className="text-sm text-muted-foreground">Dev only. Shared components with every variant.</p>
      </div>
      <StatTilesSection />
      <TrendChartSection />
      <WeekDaysSection />
      <PrRowSection />
      <ChoiceGroupSection />
    </main>
  );
}
