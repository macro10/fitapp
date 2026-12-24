// The Feed's items, day by day. A workout with a record, a reaction or a comment is a full post; a routine one is a single line,
// and lines in a row share one card. Both open the read-only workout.
import { Fragment, useId, useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { ProgressRing } from "../ui/progress-ring";
import { UserAvatar } from "../ui/user-avatar";
import MiniBodyMap from "../analytics/charts/MiniBodyMap";
import { usePreferences, useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { CREW_PATH, targetReachedText } from "../../utils/crew";
import { challengeReachedText } from "../../utils/crewChallenge";
import { gainText, groupByDay, headlineText, recordLabel, trainedText } from "../../utils/feed";
import { shortLiftName, shortWorkoutTitle } from "../../utils/shortNames";
import { formatVolume } from "../../utils/weight";
import { cardioText } from "../../utils/workoutSummary";
import { relativeDay } from "../../utils/workoutWeeks";
import { OPEN_COMMENTS, WRITE_COMMENT } from "./Comments";
import { AvatarLink, PersonName } from "./PersonName";
import { ReactionButtons, ReactionCounts, useReactions } from "./Reactions";
import { SectionLabel } from "../ui/section-label";
import PrMark, { prChip } from "../ui/pr-mark";
import { pressClass, pressSelfClass, SurfaceLink } from "../ui/link-card";

export const friendWorkoutPath = (workoutId) => `/friends/workouts/${workoutId}`;

const linkStyle = cn(
  pressSelfClass,
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
);

/** "12 sets"; '' for none, so a 0 never shows. */
const counted = (n, word) => (n > 0 ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
const workoutName = (item) => (item.name || "").trim() || "Untitled Workout";

/** Who trained: a friend's name opens their page, unless this is it. */
function Who({ item, linkPeople, area }) {
  if (item.is_own) return <span className="font-medium">You</span>;
  return <PersonName user={item.user} isFriend={linkPeople} area={area} className="inline-block max-w-full font-medium" />;
}

// What a screen reader says for the link to the workout: the whole item, by the ids of its parts (only those it has). Not one
// id around them all: the link is in there itself, and its own text would be left out.
const partIds = (id, parts) => parts.filter(Boolean).map((part) => `${id}-${part}`).join(" ");

// What a tap on a friend's name takes besides the name: up to the item's edge and left to the avatar, never the line below.
// That line is the workout's title, and a short one ("Back") would lie under it.
const PERSON_AREA = "after:-left-3 after:bottom-0 after:right-0";

/** The workout's short title, a link over the whole item; read out with its full name. */
function WorkoutLink({ item, id, parts }) {
  const full = workoutName(item);
  const short = shortWorkoutTitle(full);
  return (
    <SurfaceLink to={friendWorkoutPath(item.workout_id)} aria-labelledby={partIds(id, parts)} className="text-muted-foreground focus-visible:after:ring-inset">
      {short === full ? <span id={`${id}-workout`}>{full}</span> : (
        <>
          <span aria-hidden="true">{short}</span>{" "}
          <span id={`${id}-workout`} className="sr-only">{full}</span>
        </>
      )}
    </SurfaceLink>
  );
}

/**
 * The top of a post with the body map at its right, on the viewer's own figure. The map only takes free room: it has no
 * height of its own, and where the text would have to wrap for it, it wraps below itself and is cut off there.
 */
function WithBodyMap({ muscles, children }) {
  const { gender } = usePreferences();
  if (!gender || !muscles?.main.length) return children;
  return (
    <div className="-mt-4 flex flex-wrap gap-x-3 overflow-hidden pt-4">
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

function Post({ item, linkPeople }) {
  const unit = useWeightUnit();
  const reactions = useReactions(item.workout_id, item);
  const id = useId();
  const volume = Number(item.total_volume) || 0;
  const { headline } = item;
  // One meta line of two facts at most: sets and volume, or the cardio time. With a record the card shows none.
  const size = [counted(item.total_sets, "set"), volume > 0 && formatVolume(volume, unit, { label: true })].filter(Boolean);
  const cardio = cardioText(item);
  const stats = size.length ? size : [cardio || counted(item.exercise_count, "exercise")].filter(Boolean);
  const cardioUnseen = size.length > 0 && cardio; // read out only
  const trained = trainedText(item.muscles);

  const value = headline && headlineText(headline, unit).value;
  const gain = headline && gainText(headline, unit);
  const more = headline?.more_lifts > 0 ? headline.more_lifts : 0; // other lifts with a record: the line names one lift
  // Shown: the value with its gain, then the lift once. The kind of record is in the words read out (`-record`).
  const recordValue = value && (
    <p data-testid="record-value" aria-hidden="true" className="mt-3 flex flex-wrap items-baseline gap-x-2 num">
      <span className="text-2xl font-semibold tracking-tight">{value}</span>{" "}
      {gain && <span className="text-sm font-medium text-primary">{gain}</span>}
    </p>
  );
  const recordLine = headline && (
    <p data-testid="headline" className={cn("flex min-w-0 items-center gap-2 text-sm", value ? "mt-1" : "mt-3")}>
      <span id={`${id}-record`} className="sr-only">{recordLabel(headline, unit)}</span>
      <PrMark iconClassName="h-4 w-4" />
      <span aria-hidden="true" data-testid="record-lift" className={cn("min-w-0 truncate", value ? "font-medium" : "font-semibold")}>
        {shortLiftName({ name: headline.exercise_name, is_custom: headline.is_custom })}
      </span>
      {more > 0 && (
        <span aria-hidden="true" data-testid="more-records" className={cn(prChip, "shrink-0 whitespace-nowrap num")}>+{more} more</span>
      )}
    </p>
  );
  const statsLine = stats.length > 0 && (
    <p id={`${id}-stats`} data-testid="feed-item-stats" className={headline ? "sr-only" : "mt-3 text-xs text-muted-foreground num"}>
      {stats.join(" · ")}
      {cardioUnseen && <span className="sr-only"> · {cardio}</span>}
    </p>
  );
  // the first of them goes beside the map, the others below it over the full width
  const [first, ...others] = [recordValue, recordLine, statsLine].filter(Boolean);

  return (
    <>
      <div className={cn("relative px-4 pb-1 pt-4", pressClass)}>
        <WithBodyMap muscles={item.muscles}>
          <div className="flex items-center gap-3">
            <AvatarLink user={item.user} isFriend={linkPeople && !item.is_own}>
              <UserAvatar user={item.user} className="h-9 w-9" />
            </AvatarLink>
            <div className="min-w-0 flex-1 break-words text-sm">
              <div id={`${id}-who`}><Who item={item} linkPeople={linkPeople} area={cn(PERSON_AREA, "after:-top-4")} /></div>
              <div><WorkoutLink item={item} id={id} parts={["who", "workout", headline && "record", stats.length > 0 && "stats", trained && "trained"]} /></div>
            </div>
          </div>
          {first}
        </WithBodyMap>{" "}
        {others.map((line, i) => <Fragment key={i}>{line} </Fragment>)}
        {trained && <span id={`${id}-trained`} className="sr-only">{trained}</span>}
      </div>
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
function Line({ item, linkPeople }) {
  const id = useId();
  return (
    <div className={cn("relative flex min-h-[44px] items-center gap-3 px-4 py-2 text-sm", pressClass)}>
      <AvatarLink user={item.user} isFriend={linkPeople && !item.is_own}>
        <UserAvatar user={item.user} className="h-7 w-7 text-xs" />
      </AvatarLink>
      {/* With large text the size goes below the name */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 flex-1 basis-24 break-words">
          <span id={`${id}-who`}><Who item={item} linkPeople={linkPeople} area={cn(PERSON_AREA, "after:-top-3")} /></span>{" "}
          <WorkoutLink item={item} id={id} parts={["who", "workout", "stats"]} />
        </span>{" "}
        <span id={`${id}-stats`} className="text-xs text-muted-foreground num">
          {counted(item.total_sets, "set") || cardioText(item) || counted(item.exercise_count, "exercise")}
        </span>
      </span>
    </div>
  );
}

/**
 * What the Crew reached that day: its target, or a challenge (has a `kind`) the viewer is in.
 * Never by whom: a member may be no friend of the viewer (ADR 0007).
 */
function CrewMoment({ moment }) {
  const { crew_name, kind, trained_days = 1, target = 1 } = moment; // a challenge has no numbers: a full ring
  return (
    <Link to={CREW_PATH} className={cn("flex min-h-[44px] items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-sm", linkStyle)}>
      <ProgressRing done={trained_days} target={target} className="h-7 w-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{kind ? challengeReachedText(moment) : targetReachedText(crew_name)}</span>{" "}
        {!kind && (
          <span className="block text-xs text-muted-foreground num">{trained_days} of {target} {target === 1 ? "day" : "days"}</span>
        )}
      </span>
    </Link>
  );
}

function Day({ day, items, moments, isPost, linkPeople }) {
  const label = relativeDay(day);
  const id = `feed-day-${day}`;
  const isLine = (item) => item !== undefined && !isPost(item);
  return (
    <section>
      {label && <SectionLabel id={id}>{label}</SectionLabel>}
      {moments.length > 0 && (
        <div className="space-y-2">
          {moments.map((moment) => <CrewMoment key={`${moment.kind || "target"}-${moment.starts_on}`} moment={moment} />)}
        </div>
      )}
      {items.length > 0 && (
        <ul aria-labelledby={label ? id : undefined} className={cn(moments.length > 0 && "mt-2")}>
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
                {line ? <Line item={item} linkPeople={linkPeople} /> : <Post item={item} linkPeople={linkPeople} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** `moments`, `more`: see groupByDay. `linkPeople`: friends' names open their pages. */
export function FeedDays({ items, moments, more, linkPeople = true }) {
  // once a post, always a post while on screen: taking back a reaction must not shrink it under the finger
  const [posts] = useState(() => new Set());
  for (const item of items) if (item.headline || item.kudos_count > 0 || item.comment_count > 0) posts.add(item.workout_id);

  return (
    <div className="space-y-5">
      {groupByDay(items, moments, more).map(({ day, items: dayItems, moments: dayMoments }) => (
        <Day key={day} day={day} items={dayItems} moments={dayMoments} isPost={(item) => posts.has(item.workout_id)} linkPeople={linkPeople} />
      ))}
    </div>
  );
}
