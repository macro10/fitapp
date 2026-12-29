// Areas on Progress, "what should I train next?": each muscle group's sets of the last 7 days against its Set Goal.
import { useEffect, useRef } from "react";
import { useScreenState, useSheetState } from "../../../contexts/NavigationContext";
import { useAreas } from "../../../hooks/useAreas";
import { areAllGoalsMet, areaFill, goalsMetText } from "../../../utils/setGoals";
import { Button } from "../../ui/button";
import AreaFigure from "./areas/AreaFigure";
import AreaInfo from "./areas/AreaInfo";
import AreaRows from "./areas/AreaRows";
import SetGoalSheet from "./areas/SetGoalSheet";

const FRONT_ONLY = ["chest", "core"]; // not drawn on the back
const sideFor = (group, side) => {
  if (group === "back") return "back";
  return FRONT_ONLY.includes(group) ? "front" : side;
};

const BODY_AND_ROWS = "flex flex-wrap items-center px-2.5 py-4";

function Areas({ balance, failed, saveLevel }) {
  const { groups, order, next_area: nextArea } = balance;
  // Kept with the screen: still there after a look at the Area page. Nothing picked: what to train next.
  const [picked, setPicked] = useScreenState("area", null);
  const [pickedSide, setSide] = useScreenState("area-side", null);
  const [goalOpen, setGoalOpen] = useSheetState("set-goal");
  const selected = picked ?? nextArea ?? order[0];
  const side = pickedSide ?? sideFor(selected, "front");
  const byName = Object.fromEntries(groups.map((g) => [g.muscle_group, g]));

  const pick = (group) => {
    setPicked(group);
    setSide(sideFor(group, side));
  };
  const changeLevel = (group, level) => {
    pick(group); // stays on this group, also when another one is next now
    saveLevel(group, level);
  };

  return (
    <>
      <div className={BODY_AND_ROWS}>
        <AreaFigure
          fills={Object.fromEntries(groups.map((g) => [g.muscle_group, g.muscle_group === selected ? "hsl(var(--foreground))" : areaFill(g)]))}
          side={side}
          onPick={pick}
          onSide={setSide}
        />
        <AreaRows groups={order.map((name) => byName[name])} selected={selected} onPick={pick} />
      </div>
      <AreaInfo
        group={byName[selected]}
        nextArea={nextArea}
        allMet={!picked && areAllGoalsMet(groups)}
        failed={failed}
        onOpenGoal={() => setGoalOpen(true)}
        onLevel={changeLevel}
      />
      <SetGoalSheet
        group={byName[selected]}
        open={goalOpen}
        onOpenChange={setGoalOpen}
        onChoose={(level) => {
          setGoalOpen(false);
          changeLevel(selected, level);
        }}
      />
    </>
  );
}

function Header({ titleRef, count }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 px-5">
      <h2
        ref={titleRef}
        id="areas-title"
        tabIndex={-1}
        className="rounded text-lg font-semibold leading-6 tracking-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-lg"
      >
        Last 7 days
      </h2>
      {count && <span className="text-[13px] leading-[18px] tabular-nums text-muted-foreground">{count}</span>}
    </div>
  );
}

const UNKNOWN = ["shoulders", "chest", "back", "arms", "legs", "core"].map((name) => (
  { muscle_group: name, recent_sets: 0, days_since: 0, level: "normal", goal: 10 }
));

/** The card's own parts, unseen: exactly as tall as the card will be, at any width and text size. */
function Loading() {
  return (
    <div role="status" aria-label="Loading muscle balance" className="animate-pulse rounded-3xl bg-muted pt-5">
      <div aria-hidden="true" className="invisible">
        <Header count={goalsMetText(UNKNOWN)} />
        <div className={BODY_AND_ROWS}>
          <AreaFigure fills={{}} side="front" />
          <AreaRows groups={UNKNOWN} />
        </div>
        <AreaInfo group={UNKNOWN[0]} />
      </div>
    </div>
  );
}

export default function MuscleBalanceCard() {
  const { data, status, reload, failed, saveLevel } = useAreas();
  const title = useRef(null);
  const retried = useRef(false);

  useEffect(() => {
    if (!retried.current || status === "loading") return;
    retried.current = false;
    // The tapped Retry button is gone; whoever moved on meanwhile stays there.
    if (document.activeElement === document.body) title.current.focus();
  }, [status]);

  if (status === "loading") return <Loading />;

  const trained = status === "ready" && data.groups.some((g) => g.state !== "none");
  const retry = () => {
    retried.current = true;
    reload();
  };

  return (
    <section aria-labelledby="areas-title" className="rounded-3xl bg-card pt-5">
      <Header titleRef={title} count={trained && goalsMetText(data.groups)} />
      {status === "error" && (
        <div role="alert" className="space-y-2 px-5 pb-5 pt-3 text-sm">
          <p>Couldn't load your muscle balance.</p>
          <Button variant="outline" className="h-11" onClick={retry}>Retry</Button>
        </div>
      )}
      {status === "ready" && !trained && (
        <p className="px-5 pb-5 pt-3 text-sm leading-5 text-muted-foreground">Your muscle groups show up here after your first strength workout.</p>
      )}
      {trained && <Areas balance={data} failed={failed} saveLevel={saveLevel} />}
    </section>
  );
}
