// "Muscle balance" on Progress: each muscle group's sets of the last 7 days against the user's own usual week.
// The list says everything in words; the body map and dots only repeat it in color.
import { useCallback, useEffect, useRef, useState } from "react";
import { getMuscleBalance } from "../../../api";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { formatShortDate } from "../../../utils/formatDate";
import { Button } from "../../ui/button";
import BodyMap from "../charts/BodyMap";

const NEUTRAL = { fill: "fill-muted-foreground/75", dot: "bg-muted-foreground/75" };
const COLORS = {
  above: { fill: "fill-primary", dot: "bg-primary" },
  usual: { fill: "fill-primary/60", dot: "bg-primary/60" },
};
const colorOf = (group) => COLORS[group.state] ?? NEUTRAL;

const nameOf = ({ muscle_group: name }) => name[0].toUpperCase() + name.slice(1);
const setCount = (n) => `${n} ${n === 1 ? "set" : "sets"}`;

function stateLabel({ state, last_trained, recent_sets }) {
  if (state === "above") return "Above";
  if (state === "usual") return "Usual";
  if (state === "none") return "Not yet";
  if (state === "new") return setCount(recent_sets);
  // less or resting. A date alone would read as "trained recently", so only for a group without sets this week
  if (!recent_sets && last_trained) return `Last: ${formatShortDate(last_trained)}`;
  return state === "less" ? "Less" : setCount(recent_sets);
}

function detail({ recent_sets, usual_sets }) {
  const recent = `${setCount(recent_sets)} in the last 7 days`;
  return usual_sets ? `${recent}, usually ${usual_sets}` : recent;
}

function Balance({ groups }) {
  const [picked, setPicked] = useState(null); // a muscle group's name
  const shown = groups.find((g) => g.muscle_group === picked);

  return (
    <>
      {/* The list moves under the map where both don't fit side by side */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <BodyMap fills={Object.fromEntries(groups.map((g) => [g.muscle_group, colorOf(g).fill]))} />
        <ul aria-label="Muscle groups" className="min-w-0 flex-1 basis-[164px]">
          {groups.map((g) => (
            <li key={g.muscle_group}>
              <button
                type="button"
                aria-pressed={g.muscle_group === picked}
                onClick={() => setPicked(g.muscle_group === picked ? null : g.muscle_group)}
                className={cn(
                  "-mx-2 flex min-h-[44px] w-[calc(100%+1rem)] flex-wrap items-center justify-between gap-x-2 rounded-lg px-2 text-left text-sm leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  g.muscle_group === picked && "bg-muted"
                )}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", colorOf(g).dot)} />
                  {nameOf(g)}
                </span>{" "}
                <span className="text-[13px] text-muted-foreground num">{stateLabel(g)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div role="status" className="text-sm leading-5 text-muted-foreground num">
        {shown && <><span className="sr-only">{nameOf(shown)}: </span><span>{detail(shown)}</span></>}
      </div>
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
    return <div role="status" aria-label="Loading muscle balance" className="h-80 animate-pulse rounded-2xl bg-muted" />;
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
