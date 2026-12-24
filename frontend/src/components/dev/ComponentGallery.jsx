// Dev-only gallery (/dev/components): every shared component with realistic FitApp data and all its variants,
// so the UI atlas can show them side by side. Not linked anywhere; App.jsx only routes it outside production
// or when localStorage devGallery = "1". Sections have ids (#stat-tiles ...) the atlas scrolls to.
import { useState } from "react";
import { SectionLabel } from "../ui/section-label";
import { StatTiles, workoutStatItems } from "../ui/stat-tiles";
import { TrendChart } from "../ui/trend-chart";
import { WeekDays, WeekDayLetters } from "../ui/week-days";
import { PrRow, prRowProps } from "../ui/pr-row";
import { ChoiceGroup } from "../ui/choice-group";
import { SessionHistory } from "../ui/session-history";
import { LinkCard, LinkRow } from "../ui/link-card";
import { InfoCard } from "../ui/card";
import { Button } from "../ui/button";
import { StatDetailSheet } from "../ui/stat-detail-sheet";
import { MoreHorizontal } from "lucide-react";
import { convertWeight, formatWeight } from "../../utils/weight";
import { shortLiftName, shortWorkoutTitle } from "../../utils/shortNames";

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
const WEEKS = ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"];
const WEEKLY_VOLUME = [18200, 22400, 0, 24800, 26100, 21900, 28300, 31200].map((value, i) => ({
  x: WEEKS[i], value, secondary: [9100, 7470, 0, 8270, 8700, 10950, 9430, 10400][i],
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
      <Variant title="Est. 1RM"><TrendChart label="Est. 1RM" unit="lb" data={BENCH_E1RM} formatValue={lb} /></Variant>
      <Variant title="Body weight + average">
        <TrendChart label="Body weight" unit="lb" data={BODY_WEIGHT} formatValue={lb} average={avg(BODY_WEIGHT)} height={180} />
      </Variant>
      <Variant title="Weekly volume + average per workout">
        <TrendChart label="Weekly volume" unit="lb" data={WEEKLY_VOLUME} formatValue={lb} secondary={{ label: "Average per workout" }} />
      </Variant>
      <Variant title="kg">
        <TrendChart label="Est. 1RM in kg" unit="kg" data={kgRows} formatValue={kgFmt} height={180} />
      </Variant>
      <Variant title="One entry"><TrendChart label="Longest distance" unit="km" data={[{ x: "2026-12-14", value: 5.2 }]} formatValue={(v) => `${v} km`} height={160} /></Variant>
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
      <div className="space-y-4">
          <Variant title="md, today open"><WeekDays label="This week" days={week("drdtfff")} /></Variant>
          <Variant title="md, today done"><WeekDays label="Today done" days={week("ddrTfff")} /></Variant>
          <Variant title="md, past week, missed days"><WeekDays label="Last week" days={week("dmdrdmr")} /></Variant>
          <Variant title="md, on a break"><WeekDays label="Break week" days={week("ddbbbbb")} /></Variant>
          <Variant title="sm, crew rows">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground" aria-hidden="true">Crew</span>
                <WeekDayLetters days={letters} />
              </div>
              {CREW.map((m) => (
                <div key={m.name} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm">{m.name}</span>
                  <WeekDays size="sm" label={`${m.name} this week`} days={week(m.marks)} />
                </div>
              ))}
            </div>
          </Variant>
      </div>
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

const SESSIONS = [
  ["2026-12-18", "5 · 5 · 5 @ 185 lb", 185, 2775, ["heaviest"]], ["2026-12-15", "8 · 8 · 6 @ 165 lb", 165, 3630, []],
  ["2026-12-11", "6 @ 175 · 10 · 10 @ 155 lb", 175, 4150, []], ["2026-12-08", "10 · 10 · 10 @ 150 lb", 150, 4500, []],
  ["2026-12-04", "8 · 8 · 8 @ 155 lb", 155, 3720, []], ["2026-12-01", "12 · 10 · 10 @ BW + 25 lb", null, null, []],
  ["2026-11-27", "5 · 5 @ 170 lb", 170, 1700, []], ["2026-11-24", "8 · 8 @ 150 lb", 150, 2400, []],
].map(([date, detail, top, volume, prKinds]) => ({ id: date, date, detail, prKinds, metrics: { top, volume } }));
const SESSION_METRICS = [
  { key: "top", label: "Top set", unit: "lb", formatValue: (v) => formatWeight(v, "lb") },
  { key: "volume", label: "Volume", unit: "lb", formatValue: (v) => formatWeight(v, "lb") },
];

function SessionHistorySection() {
  const [entries, setEntries] = useState(SESSIONS.slice(0, 4).map((r, i) => ({ id: r.id, date: r.date, value: formatWeight(180 - i, "lb") })));
  return (
    <Section id="session-history" title="Session history">
      <Variant title="Chart + metric switch, PR mark, Show all after 7">
        <div className="rounded-xl border bg-card px-3 py-3">
          <SessionHistory label="Bench Press history" rows={SESSIONS} metrics={SESSION_METRICS} />
        </div>
      </Variant>
      <Variant title="One-line session rows: unit in the header, trophy on the best row shown (also after Show all)">
        <div className="rounded-xl border bg-card">
          <SessionHistory compact linkRows oneLine markBest label="Gallery sessions" limit={3} valueHeader="Est. 1RM (lb)"
            rows={[["2026-12-19", "3 × 8 @ 195", 247], ["2026-12-12", "8 · 8 · 6 @ 190", 240.7], ["2026-12-05", "3 × 10 @ BW + 25", 234.3],
              ["2026-11-28", "12 · 10 · 10 · 11 @ 120 · 8 @ 100", 251], ["2026-11-21", "3 × 15 @ 95", null]].map(([date, detail, e1rm], i) => ({
              id: i, date, detail, to: "/recaps",
              ...(e1rm == null ? {} : { value: String(e1rm), valueLabel: "Est. 1RM", valueUnit: "lb", rank: e1rm }),
            }))} />
        </div>
      </Variant>
      <Variant title="Compact with Delete (body weight)">
        <SessionHistory compact label="Gallery entries" className="rounded-xl border bg-card px-3" rows={entries}
          onRowAction={(row) => setEntries((p) => p.filter((e) => e.id !== row.id))} emptyText="All deleted." />
      </Variant>
      <Variant title="Link rows with titles (recaps, goals)">
        <SessionHistory compact label="Gallery weeks" className="rounded-xl border bg-card px-3"
          rows={[{ id: 1, date: "2026-12-14", dateLabel: "Dec 14 – 20", detail: "4 workouts · so far", value: "3 days trained", to: "/recaps" },
            { id: 2, date: "2026-12-07", dateLabel: "Barbell Incline Bench Press (Close Grip)", detail: "Reached Dec 9", value: "225 lb × 5", to: "/goals/reached" }]} />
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

// Three card kinds (ui-conventions rule 12): Link Card / Link Row open a page, Info Card never does,
// an Action Card is an Info Card whose buttons are the only targets.
function MoreButton() {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label="More actions">
      <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
    </Button>
  );
}

function CardsSection() {
  return (
    <Section id="cards" title="Cards">
      <Variant title="Link Card (chevron)">
        <LinkCard to="/" title="Chest and Back Workout">
          <p className="text-sm text-muted-foreground">Tue, Dec 1 · 5 exercises · 18 sets</p>
        </LinkCard>
      </Variant>
      <Variant title="Link Card, no chevron, with an inline action">
        <LinkCard to="/" title="Legs Workout" chevron={false} actions={<MoreButton />}>
          <p className="text-sm text-muted-foreground">Yesterday · 4 exercises · 14 sets</p>
        </LinkCard>
      </Variant>
      <Variant title="Link Rows in a list (chevron / no chevron / action)">
        <div className="divide-y overflow-hidden rounded-2xl border bg-card">
          <LinkRow to="/" title="Bench Press"><p className="text-sm text-muted-foreground">3 × 8 @ 185 lb</p></LinkRow>
          <LinkRow to="/" title="Barbell Row" chevron={false}><p className="text-sm text-muted-foreground">3 × 10 @ 135 lb</p></LinkRow>
          <LinkRow to="/" title="Overhead Press" actions={<MoreButton />}><p className="text-sm text-muted-foreground">4 × 6 @ 95 lb</p></LinkRow>
        </div>
      </Variant>
      <Variant title="Info Card (never tappable)">
        <InfoCard className="rounded-2xl px-5 py-4">
          <p className="font-semibold">This week</p>
          <p className="text-sm text-muted-foreground">3 workouts · 12,450 lb volume</p>
        </InfoCard>
      </Variant>
      <Variant title="Action Card (Info Card with buttons)">
        <InfoCard className="space-y-3 rounded-2xl px-5 py-4">
          <p className="font-semibold">Weekly goal</p>
          <p className="text-sm text-muted-foreground">Set how many days a week you want to train.</p>
          <Button type="button" className="min-h-[44px] w-full">Set a goal</Button>
        </InfoCard>
      </Variant>
    </Section>
  );
}

const STAT_FULL = {
  title: "This week",
  value: "3",
  unit: "workouts",
  meaning: "Workouts logged since Monday.",
  trend: { label: "Workouts per week", unit: "", data: [{ x: "2026-11-30", value: 2 }, { x: "2026-12-07", value: 4 }, { x: "2026-12-14", value: 3 }], formatValue: (v) => `${v}` },
  comparison: "1 more than last week",
};

function StatDetailVariant({ label, ...props }) {
  const [open, setOpen] = useState(false);
  return (
    <Variant title={label}>
      <Button type="button" variant="outline" className="min-h-[44px] w-full" onClick={() => setOpen(true)}>Open: {label}</Button>
      <StatDetailSheet open={open} onOpenChange={setOpen} {...props} />
    </Variant>
  );
}

function StatDetailSection() {
  return (
    <Section id="stat-detail" title="Stat detail sheet">
      <StatDetailVariant label="Full" {...STAT_FULL} />
      <StatDetailVariant label="Value and meaning only" {...{ ...STAT_FULL, trend: undefined, comparison: undefined }} />
      <StatDetailVariant label="Loading" {...STAT_FULL} loading />
      <StatDetailVariant label="Error" {...STAT_FULL} error onRetry={() => {}} />
    </Section>
  );
}

const LIFT_NAMES = [
  "Barbell Bench Press - Medium Grip",
  "Dumbbell Bench Press",
  "Smith Machine Upright Row",
  "Cable Seated Lateral Raise",
  "Machine Shoulder (Military) Press",
  "Barbell Squat",
  "EZ-Bar Curl",
  "Incline Dumbbell Flyes",
  "Dips - Chest Version",
  "Squats - With Bands",
  { name: "Barbell Bench Press (paused, my way)", is_custom: true },
];
const LIFTS_TOGETHER = ["Barbell Incline Bench Press - Medium Grip", "Smith Machine Incline Bench Press", "Kettlebell Arnold Press"];
const WORKOUT_NAMES = ["Chest Workout", "Back and Shoulder Workout", "Cardio Workout", "Untitled Workout", "Morning Workout", "Push day"];

function NameTable({ caption, rows }) {
  return (
    <table className="w-full table-fixed rounded-xl border bg-card text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th scope="col" className="px-3 py-2 font-medium">Full name</th>
          <th scope="col" className="px-3 py-2 font-medium">On a card</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([full, short]) => (
          <tr key={full} className="border-t align-top">
            <th scope="row" className="break-words px-3 py-2 font-normal text-muted-foreground">
              {full}
            </th>
            <td className="break-words px-3 py-2 font-medium">{short}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ShortNamesSection() {
  const name = (lift) => (typeof lift === "string" ? lift : lift.name);
  return (
    <Section id="short-names" title="Short names">
      <Variant title="Lifts (equipment and grip dropped; the last one is custom)">
        <NameTable caption="Lift names" rows={LIFT_NAMES.map((lift) => [name(lift), shortLiftName(lift)])} />
      </Variant>
      <Variant title="Lifts shown together (same short name keeps the equipment word)">
        <NameTable caption="Lift names in one list"
          rows={LIFTS_TOGETHER.map((lift) => [lift, shortLiftName(lift, { among: LIFTS_TOGETHER })])} />
      </Variant>
      <Variant title="Workout titles (renamed ones as typed)">
        <NameTable caption="Workout titles" rows={WORKOUT_NAMES.map((title) => [title, shortWorkoutTitle(title)])} />
      </Variant>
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
      <SessionHistorySection />
      <CardsSection />
      <StatDetailSection />
      <ShortNamesSection />
    </main>
  );
}
