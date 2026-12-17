// The Feed's items, day by day. A workout with a record, a reaction or a comment is a full post; a routine one is a single line,
// and lines in a row share one card. Both open the read-only workout.
import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { ProgressRing } from "../ui/progress-ring";
import { UserAvatar } from "../ui/user-avatar";
import MiniBodyMap from "../analytics/charts/MiniBodyMap";
import { usePreferences, useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { CREW_PATH, targetReachedText } from "../../utils/crew";
import { gainText, groupByDay, headlineText, trainedText } from "../../utils/feed";
import { formatVolume } from "../../utils/weight";
import { cardioText } from "../../utils/workoutSummary";
import { relativeDay } from "../../utils/workoutWeeks";
import { OPEN_COMMENTS, WRITE_COMMENT } from "./Comments";
import { ReactionButtons, ReactionCounts, useReactions } from "./Reactions";

export const friendWorkoutPath = (workoutId) => `/friends/workouts/${workoutId}`;

const linkStyle =
  "transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** "12 sets"; '' for none, so a 0 never shows. */
const counted = (n, word) => (n > 0 ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
const userName = (item) => (item.is_own ? "You" : item.user.username);
const workoutName = (item) => (item.name || "").trim() || "Untitled Workout";

/**
 * The top of a post with the body map at its right, on the viewer's own figure. The map only takes free room: it has no
 * height of its own, and where the text would have to wrap for it, it wraps below itself and is cut off there.
 */
function WithBodyMap({ muscles, children }) {
  const { gender } = usePreferences();
  if (!gender || !muscles?.main.length) return children;
  return (
    <div className="flex flex-wrap gap-x-3 overflow-hidden">
      <div className="min-w-0 flex-[1_1_max-content]">{children}</div>
      <div className="h-0">
        <MiniBodyMap gender={gender} muscles={muscles} className="h-[68px] w-[54px]" />
      </div>
    </div>
  );
}

/** The newest comment in at most two lines, and how many there are; opens the workout at its comments. */
function LatestComment({ item }) {
  const { user, text } = item.latest_comment;
  return (
    <Link
      to={friendWorkoutPath(item.workout_id)}
      state={OPEN_COMMENTS}
      data-testid="latest-comment"
      className={cn("flex min-h-[44px] flex-col justify-center px-4 py-1.5 text-sm", linkStyle)}
    >
      <span className="line-clamp-2 break-words">
        <bdi className="font-medium">{user.username}</bdi>: <bdi>{text}</bdi>
      </span>{" "}
      {item.comment_count > 1 && <span className="text-xs text-muted-foreground num">{item.comment_count} comments</span>}
    </Link>
  );
}

function CommentButton({ item }) {
  return (
    <Link
      to={friendWorkoutPath(item.workout_id)}
      state={WRITE_COMMENT}
      aria-label={`Comment on ${item.is_own ? "your" : `${item.user.username}'s`} ${workoutName(item)}`}
      className={cn("inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground", linkStyle)}
    >
      <MessageCircle className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

function Post({ item }) {
  const unit = useWeightUnit();
  const reactions = useReactions(item.workout_id, item);
  const volume = Number(item.total_volume) || 0;
  const { headline } = item;
  const stats = [
    counted(headline?.more_records, "more record"),
    counted(item.exercise_count, "exercise"),
    counted(item.total_sets, "set"),
    volume > 0 && formatVolume(volume, unit, { label: true }),
    cardioText(item),
  ].filter(Boolean);
  const trained = trainedText(item.muscles);

  const { value, what } = headline ? headlineText(headline, unit) : {};
  const gain = headline && gainText(headline, unit);
  const recordValue = value && (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-2 num">
      <span className="text-2xl font-semibold tracking-tight">{value}</span>{" "}
      {gain && <span className="text-sm font-medium text-primary">{gain}</span>}
    </p>
  );
  const recordName = headline && (
    <p data-testid="headline" className={cn("break-words", value ? "text-sm" : "mt-3 font-semibold")}>
      {headline.exercise_name}, {what}
    </p>
  );
  const statsLine = stats.length > 0 && (
    <p data-testid="feed-item-stats" className={cn("text-xs text-muted-foreground num", headline ? "mt-1" : "mt-3")}>
      {stats.join(" · ")}
    </p>
  );
  // the first of them goes beside the map, the others below it over the full width
  const [first, ...others] = [recordValue, recordName, statsLine].filter(Boolean);

  return (
    <>
      <Link to={friendWorkoutPath(item.workout_id)} className={cn("block px-4 pb-1 pt-4", linkStyle)}>
        <WithBodyMap muscles={item.muscles}>
          <div className="flex items-center gap-3">
            <UserAvatar user={item.user} className="h-9 w-9" />
            <div className="min-w-0 flex-1 break-words text-sm">
              <div className="font-medium">{userName(item)}</div>
              <div className="text-muted-foreground">{workoutName(item)}</div>
            </div>
          </div>
          {first}
        </WithBodyMap>{" "}
        {others.map((line, i) => <Fragment key={i}>{line} </Fragment>)}
        {trained && <span className="sr-only">{trained}</span>}
      </Link>
      {item.latest_comment && <LatestComment item={item} />}
      <div className="flex min-h-[12px] flex-wrap items-center px-1 pb-1">
        {item.is_own
          ? <ReactionCounts workout={item} className="px-3 py-2" />
          : <ReactionButtons reactions={reactions} className="contents" />}
        {item.comment_count !== undefined && <CommentButton item={item} />} {/* else an older server */}
      </div>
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

/** The day the Crew reached its target. Never by whom: a member may be no friend of the viewer (ADR 0007). */
function CrewMoment({ moment: { crew_name, trained_days, target } }) {
  return (
    <Link to={CREW_PATH} className={cn("flex min-h-[44px] items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-sm", linkStyle)}>
      <ProgressRing done={trained_days} target={target} className="h-7 w-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{targetReachedText(crew_name)}</span>{" "}
        <span className="block text-xs text-muted-foreground num">{trained_days} of {target} {target === 1 ? "day" : "days"}</span>
      </span>
    </Link>
  );
}

function Day({ day, items, moment, isPost }) {
  const label = relativeDay(day);
  const id = `feed-day-${day}`;
  const isLine = (item) => item !== undefined && !isPost(item);
  return (
    <section>
      {label && <h2 id={id} className="mb-2 text-sm font-medium tracking-normal text-muted-foreground md:text-sm">{label}</h2>}
      {moment && <CrewMoment moment={moment} />}
      {items.length > 0 && (
        <ul aria-labelledby={label ? id : undefined} className={cn(moment && "mt-2")}>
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
      )}
    </section>
  );
}

/** `moments`, `more`: see groupByDay. */
export function FeedDays({ items, moments, more }) {
  // once a post, always a post while on screen: taking back a reaction must not shrink it under the finger
  const [posts] = useState(() => new Set());
  for (const item of items) if (item.headline || item.kudos_count > 0 || item.comment_count > 0) posts.add(item.workout_id);

  return (
    <div className="space-y-5">
      {groupByDay(items, moments, more).map(({ day, items: dayItems, moment }) => (
        <Day key={day} day={day} items={dayItems} moment={moment} isPost={(item) => posts.has(item.workout_id)} />
      ))}
    </div>
  );
}
