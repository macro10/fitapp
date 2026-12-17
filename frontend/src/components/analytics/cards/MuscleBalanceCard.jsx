// "Muscle balance" on Progress: each muscle group's sets of the last 7 days against the user's own usual week.
// The list says everything in words; the body map and dots only repeat it in color.
import { useCallback, useEffect, useRef, useState } from "react";
import { getMuscleBalance } from "../../../api";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { formatShortDate } from "../../../utils/formatDate";
import { Button } from "../../ui/button";
import { usePreferences } from "../../../contexts/PreferencesContext";
import { GENDERS } from "../../../utils/gender";
import BodyMap, { BodyFigure } from "../charts/BodyMap";
import MuscleGroupSheet, { setCount } from "./MuscleGroupSheet";

const NEUTRAL = { fill: "fill-muted-foreground/75", dot: "bg-muted-foreground/75" };
const COLORS = {
  above: { fill: "fill-primary", dot: "bg-primary" },
  usual: { fill: "fill-primary/60", dot: "bg-primary/60" },
};
const colorOf = (group) => COLORS[group.state] ?? NEUTRAL;

const nameOf = ({ muscle_group: name }) => name[0].toUpperCase() + name.slice(1);

function stateLabel({ state, last_trained, recent_sets }) {
  if (state === "above") return "Above";
  if (state === "usual") return "Usual";
  if (state === "none") return "Not yet";
  if (state === "new") return setCount(recent_sets);
  // less or resting. A date alone would read as "trained recently", so only for a group without sets this week
  if (!recent_sets && last_trained) return `Last: ${formatShortDate(last_trained)}`;
  return state === "less" ? "Less" : setCount(recent_sets);
}

/** The body map; both figures to pick from until the user has chosen one. */
function Figure({ fills, outlined, onPick }) {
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
    content = <BodyMap gender={gender} fills={fills} outlined={outlined} onPick={onPick} />;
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
  const [picked, setPicked] = useState(null); // the muscle group last opened: the sheet still shows it while closing
  const [open, setOpen] = useState(false);
  const rows = useRef({}); // muscle group -> its button
  const fromMap = useRef(false);

  const show = (group, { map = false } = {}) => {
    fromMap.current = map;
    setPicked(group);
    setOpen(true);
  };
  const focusRow = (e) => {
    e.preventDefault();
    rows.current[picked]?.focus({ preventScroll: fromMap.current }); // after a tap on the map, the map stays in view
  };

  return (
    <>
      <Figure
        fills={Object.fromEntries(groups.map((g) => [g.muscle_group, colorOf(g).fill]))}
        outlined={open ? picked : null}
        onPick={(group) => show(group, { map: true })}
      />
      {/* Two columns; one where they would be too narrow for the names (large text) */}
      <ul aria-label="Muscle groups" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(7rem,40%)),1fr))] gap-x-4">
        {groups.map((g) => (
          <li key={g.muscle_group}>
            <button
              type="button"
              ref={(el) => { rows.current[g.muscle_group] = el; }}
              aria-haspopup="dialog"
              onClick={() => show(g.muscle_group)}
              className="-mx-2 flex min-h-[52px] w-[calc(100%+1rem)] flex-col justify-center rounded-lg px-2 text-left text-sm leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", colorOf(g).dot)} />
                {nameOf(g)}
              </span>{" "}
              <span className="pl-4 text-[13px] text-muted-foreground num">{stateLabel(g)}</span>
            </button>
          </li>
        ))}
      </ul>
      <MuscleGroupSheet group={picked} open={open} onOpenChange={setOpen} onCloseAutoFocus={focusRow} />
    </>
  );
}

export default function MuscleBalanceCard() {
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [groups, setGroups] = useState([]);

  const latest = useRef(0); // an older answer must not replace a newer one

  // `quiet`: a refresh keeps the list on screen, also when it fails
  const load = useCallback(async ({ quiet = false } = {}) => {
    const call = ++latest.current;
    if (!quiet) setStatus("loading");
    try {
      const balance = await getMuscleBalance(toDateKey());
      if (call !== latest.current) return;
      setGroups(balance.groups);
      setStatus("ready");
    } catch {
      if (call === latest.current) setStatus((s) => (quiet && s === "ready" ? s : "error"));
    }
  }, []);
  useEffect(() => {
    load();
    // Like the Consistency card: a page reopened on another day must show that day's week
    const onVisible = () => {
      if (document.visibilityState === "visible") load({ quiet: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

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
    <section aria-labelledby="muscle-balance-title" className="space-y-3 rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="muscle-balance-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Muscle balance</h2>
        {trained && <span className="text-[13px] leading-[18px] text-muted-foreground">vs your usual</span>}
      </div>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your muscle balance.</p>
          <Button variant="outline" className="h-11" onClick={() => load()}>Retry</Button>
        </div>
      )}
      {status === "ready" && !trained && (
        <p className="text-sm leading-5 text-muted-foreground">Your muscle groups show up here after your first strength workout.</p>
      )}
      {trained && <Balance groups={groups} />}
    </section>
  );
}
