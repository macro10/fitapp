// The Feed's items, day by day. A workout with a record or a reaction is a full post; a routine one is a single line,
// and lines in a row share one card. Both open the read-only workout.
import { useState } from "react";
import { Link } from "react-router-dom";
import { UserAvatar } from "../ui/user-avatar";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { gainText, groupByDay, headlineText } from "../../utils/feed";
import { formatVolume } from "../../utils/weight";
import { cardioText } from "../../utils/workoutSummary";
import { relativeDay } from "../../utils/workoutWeeks";
import { ReactionButtons, ReactionCounts, useReactions } from "./Reactions";

export const friendWorkoutPath = (workoutId) => `/friends/workouts/${workoutId}`;

const linkStyle =
  "transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** "12 sets"; '' for none, so a 0 never shows. */
const counted = (n, word) => (n > 0 ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
const userName = (item) => (item.is_own ? "You" : item.user.username);
const workoutName = (item) => (item.name || "").trim() || "Untitled Workout";

function Headline({ headline }) {
  const unit = useWeightUnit();
  const { value, what } = headlineText(headline, unit);
  const gain = gainText(headline, unit);
  return (
    <div data-testid="headline" className="mt-3">
      {value && (
        <p className="flex flex-wrap items-baseline gap-x-2 num">
          <span className="text-2xl font-semibold tracking-tight">{value}</span>{" "}
          {gain && <span className="text-sm font-medium text-primary">{gain}</span>}
        </p>
      )}{" "}
      <p className={cn("break-words", value ? "text-sm" : "font-semibold")}>
        {headline.exercise_name}, {what}
      </p>
    </div>
  );
}

function Post({ item }) {
  const unit = useWeightUnit();
  const reactions = useReactions(item.workout_id, item);
  const volume = Number(item.total_volume) || 0;
  const stats = [
    counted(item.headline?.more_records, "more record"),
    counted(item.exercise_count, "exercise"),
    counted(item.total_sets, "set"),
    volume > 0 && formatVolume(volume, unit, { label: true }),
    cardioText(item),
  ].filter(Boolean);

  return (
    <>
      <Link to={friendWorkoutPath(item.workout_id)} className={cn("block px-4 pt-4", linkStyle, item.is_own ? "pb-4" : "pb-1")}>
        <div className="flex items-center gap-3">
          <UserAvatar user={item.user} className="h-9 w-9" />
          <div className="min-w-0 flex-1 break-words text-sm">
            <div className="font-medium">{userName(item)}</div>
            <div className="text-muted-foreground">{workoutName(item)}</div>
          </div>
        </div>
        {item.headline && <Headline headline={item.headline} />}
        {stats.length > 0 && (
          <p data-testid="feed-item-stats" className={cn("text-xs text-muted-foreground num", item.headline ? "mt-1" : "mt-3")}>
            {stats.join(" · ")}
          </p>
        )}
        {item.is_own && <ReactionCounts workout={item} className="mt-3" />}
      </Link>
      {!item.is_own && <ReactionButtons reactions={reactions} className="px-1 pb-1" />}
    </>
  );
}

/** One row: who, which workout, and its size in one number. */
function Line({ item }) {
  return (
    <Link to={friendWorkoutPath(item.workout_id)} className={cn("flex min-h-[44px] items-center gap-3 px-4 py-2 text-sm", linkStyle)}>
      <UserAvatar user={item.user} className="h-7 w-7 text-xs" />
      {/* With large text the size goes below the name */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 flex-1 basis-24 break-words">
          <span className="font-medium">{userName(item)}</span>{" "}
          <span className="text-muted-foreground">{workoutName(item)}</span>
        </span>{" "}
        <span className="text-xs text-muted-foreground num">
          {counted(item.total_sets, "set") || cardioText(item) || counted(item.exercise_count, "exercise")}
        </span>
      </span>
    </Link>
  );
}

function Day({ day, items, isPost }) {
  const label = relativeDay(day);
  const id = `feed-day-${day}`;
  const isLine = (item) => item !== undefined && !isPost(item);
  return (
    <section>
      {label && <h2 id={id} className="mb-2 text-sm font-medium tracking-normal text-muted-foreground md:text-sm">{label}</h2>}
      <ul aria-labelledby={label ? id : undefined}>
        {items.map((item, i) => {
          const line = isLine(item);
          const joinsPrevious = line && isLine(items[i - 1]);
          const joinsNext = line && isLine(items[i + 1]);
          return (
            <li
              key={item.workout_id}
              data-testid="feed-item"
              className={cn(
                "overflow-hidden border bg-card",
                joinsPrevious ? "border-t-0" : "rounded-t-2xl",
                !joinsPrevious && i > 0 && "mt-2",
                !joinsNext && "rounded-b-2xl"
              )}
            >
              {line ? <Line item={item} /> : <Post item={item} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function FeedDays({ items }) {
  // once a post, always a post while on screen: taking back a reaction must not shrink it under the finger
  const [posts] = useState(() => new Set());
  for (const item of items) if (item.headline || item.kudos_count > 0) posts.add(item.workout_id);

  return (
    <div className="space-y-5">
      {groupByDay(items).map(({ day, items: dayItems }) => (
        <Day key={day} day={day} items={dayItems} isPost={(item) => posts.has(item.workout_id)} />
      ))}
    </div>
  );
}
