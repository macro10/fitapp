// "Lifts you both do" on a friend's page: each one's best logged set, side by side. Nothing says who is ahead.
import { pressSelfClass } from "../ui/link-card";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { friendLiftsKey } from "../../utils/keptFriends";
import { getKept, setKept } from "../../utils/keptPages";
import { formatWeight } from "../../utils/weight";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

const FIRST = 5;

const inReps = (reps) => `${reps} ${reps === 1 ? "rep" : "reps"}`;

/** A best set as shown and as read aloud; `weight` null = most reps, `added` = on top of body weight. */
function setTexts({ weight, reps, weight_unit, added }, unit) {
  if (weight === null) return { shown: inReps(reps), spoken: inReps(reps) };
  const amount = formatWeight(weight, unit, weight_unit);
  if (!added) return { shown: `${amount} × ${reps}`, spoken: `${amount} for ${inReps(reps)}` };
  return {
    shown: weight > 0 ? `BW + ${amount} × ${reps}` : `BW × ${reps}`,
    spoken: `body weight${weight > 0 ? ` plus ${amount}` : ""} for ${inReps(reps)}`,
  };
}

function Best({ who, text }) {
  return (
    <span className="flex min-w-0 flex-col text-sm">
      <span className="text-muted-foreground [overflow-wrap:anywhere]">{who}</span>
      <span className="num">{text}</span>
    </span>
  );
}

function Lift({ lift: { exercise, yours, theirs }, username, unit }) {
  const you = setTexts(yours, unit);
  const them = setTexts(theirs, unit);
  return (
    <li>
      <Link
        to={`/exercises/${exercise.id}`}
        aria-label={`${exercise.name}: you ${you.spoken}, ${username} ${them.spoken}`}
        className={`-mx-2 flex min-h-[44px] flex-col justify-center gap-1 rounded-lg px-2 py-2 ${pressSelfClass}`}
      >
        <span className="text-[0.9375rem] font-medium leading-5 [overflow-wrap:anywhere]">{exercise.name}</span>
        {/* Two equal columns; one below the other on a narrow screen or with large text */}
        <span className="grid gap-x-3 gap-y-1 [grid-template-columns:repeat(auto-fit,minmax(min(100%,7rem),1fr))]">
          <Best who="You" text={you.shown} />
          <Best who={username} text={them.shown} />
        </span>
      </Link>
    </li>
  );
}

/** `lifts`: the page's `{ items, more }`. Whether all are shown is kept, so going back finds the same page. */
export default function SharedLifts({ lifts: { items, more }, user }) {
  const unit = useWeightUnit();
  const [all, setAll] = useState(() => getKept(friendLiftsKey(user.id)) === true);
  if (items.length === 0) return null;

  const toggle = () => {
    setKept(friendLiftsKey(user.id), !all);
    setAll(!all);
  };
  return (
    <Card className="mt-6 flex flex-col gap-2 rounded-2xl p-5">
      <h2 id="friend-lifts" className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Lifts you both do</h2>
      <ul aria-labelledby="friend-lifts" className="flex flex-col">
        {(all ? items : items.slice(0, FIRST)).map((lift) => (
          <Lift key={lift.exercise.id} lift={lift} username={user.username} unit={unit} />
        ))}
      </ul>
      {all && more && <p className="text-sm text-muted-foreground">The {items.length} you trained most recently.</p>}
      {items.length > FIRST && (
        <Button variant="ghost" className="h-auto min-h-[44px] w-full rounded-xl" onClick={toggle}>
          {all ? "Show fewer" : "Show all"}
        </Button>
      )}
    </Card>
  );
}
