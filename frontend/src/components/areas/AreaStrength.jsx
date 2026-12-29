// The strength part of the Area page: hero lift, period and lifts list. Period, lift and the open "Older" are kept
// with the history entry, so they are still there on return from the exercise page.
import { useScreenState } from "../../contexts/NavigationContext";
import { anExercise, selectLift } from "../../utils/areaLifts";
import { shortLiftName } from "../../utils/shortNames";
import { LiftHero } from "./LiftHero";
import { LiftsList } from "./LiftsList";
import { PeriodSwitch } from "./PeriodSwitch";

export function AreaStrength({ group, strength }) {
  const [view, setView] = useScreenState(`area:${group}`, { period: "3m", lift: null, older: null });
  const lift = selectLift(strength, view.period, view.lift);
  if (!lift) {
    return (
      <div className="rounded-3xl bg-card px-4 py-8 text-center">
        <h2 className="font-semibold">No lifts yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">Log {anExercise(group)} and its best set shows here.</p>
      </div>
    );
  }
  const olderOpen = view.older ?? lift.status === "older";
  return (
    <div>
      <LiftHero lift={lift} name={shortLiftName(lift, { among: strength.lifts })} period={view.period} />
      {/* another period keeps the lift on screen, even when that period has another main lift */}
      <PeriodSwitch value={view.period} onChange={(period) => setView({ ...view, period, lift: lift.exercise_id })} />
      <div className="mt-7">
        <LiftsList lifts={strength.lifts} period={view.period} selectedId={lift.exercise_id}
          onSelect={(id) => setView({ ...view, lift: id, older: olderOpen })}
          olderOpen={olderOpen} onToggleOlder={() => setView({ ...view, lift: lift.exercise_id, older: !olderOpen })} />
      </div>
    </div>
  );
}
