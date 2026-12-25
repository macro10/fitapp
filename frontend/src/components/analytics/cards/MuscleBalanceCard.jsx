// "Areas" on Progress: each muscle group's sets of the last 7 days against the user's own usual week.
// The groups stand in words under the state they are in; the body map and swatches only repeat it in color.
import { useRef, useState } from "react";
import { getMuscleBalance } from "../../../api";
import { useKeptData } from "../../../hooks/useKeptData";
import { Link } from "react-router-dom";
import { useNav } from "../../../contexts/NavigationContext";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { Button } from "../../ui/button";
import { usePreferences } from "../../../contexts/PreferencesContext";
import { GENDERS } from "../../../utils/gender";
import BodyMap, { BodyFigure } from "../charts/BodyMap";

const NEUTRAL = { fill: "fill-muted-foreground/75", dot: "bg-muted-foreground/75" };
const COLORS = {
  above: { fill: "fill-primary", dot: "bg-primary" },
  usual: { fill: "fill-primary/60", dot: "bg-primary/60" },
};
const colorOf = (group) => COLORS[group.state] ?? NEUTRAL;

const nameOf = ({ muscle_group: name }) => name[0].toUpperCase() + name.slice(1);

// The order the states are listed in, with their words
const STATES = [
  ["above", "More than usual"],
  ["usual", "As usual"],
  ["less", "Less than usual"],
  ["resting", "Resting"],
  ["new", "Just started"],
  ["none", "Not trained yet"],
];
const STATE_LABELS = Object.fromEntries(STATES);
/** "Chest, more than usual": a group's name on the map and in the list. */
const areaLabel = (group) => [nameOf(group), STATE_LABELS[group.state]?.toLowerCase()].filter(Boolean).join(", ");

/** The body map; both figures to pick from until the user has chosen one. */
function Figure({ fills, labels, onPick }) {
  const { gender, setGender, loadFailed, reload } = usePreferences();
  const [saveFailed, setSaveFailed] = useState(false);
  const area = useRef(null);

  const pick = async (value) => {
    setSaveFailed(false);
    area.current.focus(); // the tapped button makes way for the map
    setSaveFailed(!(await setGender(value)));
  };

  let content;
  if (gender) {
    content = <BodyMap gender={gender} fills={fills} labels={labels} onPick={onPick} />;
  } else if (gender === null) {
    content = (
      <div role="group" aria-labelledby="pick-figure" className="space-y-2">
        <p id="pick-figure" className="text-center text-sm font-medium">Pick your figure</p>
        <div className="flex justify-center gap-2">
          {GENDERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => pick(value)}
              className="flex min-w-0 max-w-[136px] flex-1 flex-col items-center gap-2 rounded-xl border p-3 text-sm font-medium hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BodyFigure gender={value} view="front" fills={fills} className="w-full" />
              {label}
            </button>
          ))}
        </div>
        {saveFailed && (
          <p role="alert" className="text-center text-sm text-muted-foreground">Couldn't save your figure. Tap it to try again.</p>
        )}
      </div>
    );
  } else if (loadFailed) {
    content = (
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>Couldn't load your figure.</p>
        <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else {
    content = <div className="mx-auto aspect-[280/296] max-w-[280px] animate-pulse rounded-xl bg-muted" />;
  }
  return <div ref={area} tabIndex={-1} role="group" aria-label="Your figure" className="focus:outline-none">{content}</div>;
}

function Balance({ groups }) {
  const nav = useNav();
  const byState = STATES
    .map(([state, label]) => ({ state, label, members: groups.filter((g) => g.state === state) }))
    .filter(({ members }) => members.length > 0);

  return (
    <>
      <Figure
        fills={Object.fromEntries(groups.map((g) => [g.muscle_group, colorOf(g).fill]))}
        labels={Object.fromEntries(groups.map((g) => [g.muscle_group, areaLabel(g)]))}
        onPick={(group) => nav.go(`/areas/${group}`)}
      />
      <ul aria-label="Areas by state" className="space-y-1">
        {byState.map(({ state, label, members }) => (
          <li key={state}>
            <p className="flex items-center gap-2 text-[13px] leading-[18px] text-muted-foreground">
              <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", colorOf({ state }).dot)} />
              {label}
            </p>
            <ul aria-label={label} className="flex flex-wrap gap-x-5 pl-4">
              {members.map((g) => (
                <li key={g.muscle_group}>
                  <Link
                    to={`/areas/${g.muscle_group}`}
                    aria-label={areaLabel(g)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {nameOf(g)}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function MuscleBalanceCard() {
  const { data: groups = [], status, reload } = useKeptData("muscle-balance", async () => (
    (await getMuscleBalance(toDateKey())).groups
  ), { refreshOnVisible: true }); // a page reopened on another day must show that day's week

  if (status === "loading") {
    // As tall as the card will be: the map scales with the width, the rest doesn't
    return (
      <div role="status" aria-label="Loading muscle balance" className="animate-pulse rounded-2xl bg-muted p-5">
        <div className="mx-auto aspect-[280/296] max-w-[280px]" />
        <div className="h-[13.5rem]" />
      </div>
    );
  }

  const trained = status === "ready" && groups.some((g) => g.state !== "none");

  return (
    <section aria-labelledby="areas-title" className="space-y-3 rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="areas-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Areas</h2>
        {trained && <span className="text-[13px] leading-[18px] text-muted-foreground">last 7 days vs your usual</span>}
      </div>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your muscle balance.</p>
          <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
        </div>
      )}
      {status === "ready" && !trained && (
        <p className="text-sm leading-5 text-muted-foreground">Your muscle groups show up here after your first strength workout.</p>
      )}
      {trained && <Balance groups={groups} />}
    </section>
  );
}
