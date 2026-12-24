// "Lifts you both do" on a friend's page: a table of each one's best logged set. Nothing says who is ahead.
import { pressClass, SurfaceLink } from "../ui/link-card";
import { useState } from "react";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { friendLiftsKey } from "../../utils/keptFriends";
import { getKept, setKept } from "../../utils/keptPages";
import { shortLiftName } from "../../utils/shortNames";
import { formatWeightNumber, normalizeUnit } from "../../utils/weight";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

const FIRST = 5;

// One line per lift while the card has room: the name (cut off with an ellipsis, whole for screen readers) and the
// two values under their headers. In a narrow card (320 px, large text; the table is the query container) the name
// gets a line of its own and the two values share the next one, in the same two halves as their headers. A value
// never wraps: where a half is too narrow for it at the text size (large text), the values get as small as they fit.
// The parts aren't laid out as a table, so each names its table role: such a table loses its roles in some browsers.
const ROW = "flex items-center gap-x-2 [@container(max-width:17rem)]:grid [@container(max-width:17rem)]:grid-cols-2";
const VALUE_COLUMN = "min-w-0 shrink-0 basis-[var(--value-column)] p-0 text-right";
const HEADER = "text-[0.8125rem] font-medium leading-5 text-muted-foreground";

/** A best set without its unit (the card's header has it); `weight` null = most reps, `added` = on top of body weight. */
function setText({ weight, reps, weight_unit, added }, unit) {
  if (weight === null) return `${reps} ${reps === 1 ? "rep" : "reps"}`;
  const amount = formatWeightNumber(weight, unit, weight_unit);
  if (!added) return `${amount} × ${reps}`;
  return weight > 0 ? `BW + ${amount} × ${reps}` : `BW × ${reps}`;
}

// Both value columns are as wide as the longest value needs ("245 × 5" about 67 px, "BW + 25 × 5" about 106 px),
// so a long value stays under its header and the name keeps the rest. In rem.
function valueColumn(items, unit) {
  const longest = Math.max(7, ...items.flatMap(({ yours, theirs }) => [yours, theirs]).map((set) => (set ? setText(set, unit).length : 1)));
  return longest * 0.6;
}

// The table's sizes: the column width, and the value text size in a narrow card: the usual one, or the one at which
// the longest value fills its half of the row (50cqw less half the gap).
function tableSizes(items, unit) {
  const column = valueColumn(items, unit);
  return {
    "--value-column": `${column.toFixed(2)}rem`,
    "--value-size": `min(0.9375rem, calc((50cqw - 0.25rem) * ${(0.9375 / column).toFixed(3)}))`,
  };
}

function Value({ set, unit }) {
  return (
    <td role="cell" className={`num whitespace-nowrap font-semibold [@container(max-width:17rem)]:text-[length:var(--value-size)] ${VALUE_COLUMN}`}>
      {set ? setText(set, unit) : <><span aria-hidden="true">–</span><span className="sr-only">no value</span></>}
    </td>
  );
}

function Lift({ lift: { exercise, yours, theirs }, name, unit }) {
  return (
    <tr role="row" className={`relative min-h-[48px] gap-y-1 border-t border-border py-2 ${ROW} ${pressClass}`}>
      <th
        role="rowheader"
        scope="row"
        className="min-w-0 flex-1 truncate p-0 text-left font-medium leading-5 [@container(max-width:17rem)]:col-span-full [@container(max-width:17rem)]:whitespace-normal"
      >
        <SurfaceLink to={`/exercises/${exercise.id}`}>
          {name === exercise.name ? name : <><span aria-hidden="true">{name}</span><span className="sr-only">{exercise.name}</span></>}
        </SurfaceLink>
      </th>
      <Value set={yours} unit={unit} />
      <Value set={theirs} unit={unit} />
    </tr>
  );
}

/** `lifts`: the page's `{ items, more }`. Whether all are shown is kept, so going back finds the same page. */
export default function SharedLifts({ lifts: { items, more }, user }) {
  const unit = useWeightUnit();
  const [all, setAll] = useState(() => getKept(friendLiftsKey(user.id)) === true);
  if (items.length === 0) return null;

  const among = items.map((lift) => lift.exercise);
  // The unit is said once, in the header; without a weight in any row (most reps only) there is nothing it explains.
  const hasWeights = items.some(({ yours, theirs }) => [yours, theirs].some((set) => set && set.weight !== null));
  const toggle = () => {
    setKept(friendLiftsKey(user.id), !all);
    setAll(!all);
  };
  return (
    <Card className="mt-6 flex flex-col gap-3 rounded-2xl p-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="friend-lifts" className="flex-auto text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Lifts you both do</h2>
        {hasWeights && <span id="friend-lifts-unit" className="whitespace-nowrap text-[0.8125rem] text-muted-foreground">{normalizeUnit(unit)} × reps</span>}
      </div>
      <table
        role="table"
        aria-labelledby="friend-lifts"
        aria-describedby={hasWeights ? "friend-lifts-unit" : undefined}
        style={tableSizes(items, unit)}
        className="block w-full text-[0.9375rem] [container-type:inline-size]"
      >
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- display: block takes the role away in some browsers */}
        <thead role="rowgroup" className="block">
          <tr role="row" className={`pb-2 ${ROW}`}>
            <th role="columnheader" scope="col" className="min-w-0 flex-1 p-0 [@container(max-width:17rem)]:col-span-full"><span className="sr-only">Lift</span></th>
            <th role="columnheader" scope="col" className={`${HEADER} ${VALUE_COLUMN}`}>You</th>
            <th role="columnheader" scope="col" title={user.username} className={`truncate ${HEADER} ${VALUE_COLUMN}`}>{user.username}</th>
          </tr>
        </thead>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- as above */}
        <tbody role="rowgroup" className="block">
          {(all ? items : items.slice(0, FIRST)).map((lift) => (
            <Lift key={lift.exercise.id} lift={lift} name={shortLiftName(lift.exercise, { among })} unit={unit} />
          ))}
        </tbody>
      </table>
      {all && more && <p className="text-sm text-muted-foreground">The {items.length} you trained most recently.</p>}
      {items.length > FIRST && (
        <Button variant="ghost" className="h-auto min-h-[44px] w-full rounded-xl" onClick={toggle}>
          {all ? "Show fewer" : "Show all"}
        </Button>
      )}
    </Card>
  );
}
