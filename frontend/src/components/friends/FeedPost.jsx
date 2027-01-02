// The Feed's workouts, edge to edge. One with a record is a post with a green panel; one with only a reaction or a comment a
// post without it; a routine one a single line. All open the read-only workout.
import { useEffect, useId, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { Link } from "react-router-dom";
import { ProgressRing } from "../ui/progress-ring";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import MiniBodyMap from "../analytics/charts/MiniBodyMap";
import { usePreferences, useWeightUnit } from "../../contexts/PreferencesContext";
import { useDoubleTap } from "../../hooks/useDoubleTap";
import { cn } from "../../lib/utils";
import { CREW_PATH, targetReachedText } from "../../utils/crew";
import { challengeReachedText } from "../../utils/crewChallenge";
import { gainText, groupByDay, headlineText, recordLabel, trainedText } from "../../utils/feed";
import { cardioOnlyText, friendWorkoutPath, gainWords, isLine, postTime, splitValue } from "../../utils/feedPost";
import { shortLiftName, shortWorkoutTitle } from "../../utils/shortNames";
import { formatVolume } from "../../utils/weight";
import { cardioText } from "../../utils/workoutSummary";
import { relativeDay } from "../../utils/workoutWeeks";
import { AvatarLink, PersonName } from "./PersonName";
import { LineReaction, PostActions } from "./PostActions";
import { useReactions } from "./Reactions";
import PrMark, { prChip } from "../ui/pr-mark";
import { pressClass, pressSelfClass, SurfaceLink } from "../ui/link-card";

// Out of the page's side padding (px-4), and the band between two posts
const EDGE_TO_EDGE = "-mx-4";
const BAND = "border-t-8 border-muted";

// Lengths that grow with the text only as far as a 320 px phone has room: with the text at its normal size they are the plain ones
const HEADER = "flex items-center gap-[min(0.75rem,3.75vw)] px-[min(1rem,5vw)] pb-[min(0.75rem,3.75vw)] pt-[min(1rem,5vw)]";
const AVATAR = "h-[min(2.5rem,12.5vw)] w-[min(2.5rem,12.5vw)] text-[length:min(0.875rem,4.5vw)]";

/** "12 sets"; '' for none, so a 0 never shows. */
const counted = (n, word) => (n > 0 ? `${n} ${word}${n === 1 ? "" : "s"}` : "");

// What a screen reader says for the link to the workout: the whole item, by the ids of its parts (only those it has). Not one
// id around them all: the link is in there itself, and its own text would be left out.
const partIds = (id, parts) => parts.filter(Boolean).map((part) => `${id}-${part}`).join(" ");

// What a tap on a friend's name takes besides the name: up over the header's padding and the 8 px band, not the post above (44 px with the line itself) and left to the avatar, never the line below.
// That line is the workout's title, and a short one ("Back") would lie under it.
const PERSON_AREA = "after:-left-3 after:top-[calc(-8px-min(1rem,5vw))] after:bottom-0 after:right-0";

/** The workout's short title, a link over the whole item (also over the positioned panel); read out with its full name. */
function WorkoutLink({ item, id, parts, onClick }) {
  const full = (item.name || "").trim() || "Untitled Workout";
  const short = shortWorkoutTitle(full);
  return (
    <SurfaceLink to={friendWorkoutPath(item.workout_id)} onClick={onClick} aria-labelledby={partIds(id, parts)} className="after:z-[1] focus-visible:after:ring-inset">
      {short === full ? <span id={`${id}-workout`}>{full}</span> : (
        <>
          <span aria-hidden="true">{short}</span>
          <span id={`${id}-workout`} className="sr-only">{full}</span>
        </>
      )}
    </SurfaceLink>
  );
}

/** Who trained, what and when. A friend's name opens their page, unless this is it. `size`: a line's sets. */
function Header({ item, id, parts, linkPeople, size, onClick }) {
  const when = postTime(item);
  return (
    <div className={HEADER}>
      <AvatarLink user={item.user} isFriend={linkPeople && !item.is_own}>
        <UserAvatar user={item.user} className={AVATAR} />
      </AvatarLink>
      <div className="min-w-0 flex-1 break-words text-[length:min(0.875rem,5vw)] leading-[1.43]">
        <div id={`${id}-who`}>
          {item.is_own
            ? <span className="font-semibold">You</span>
            : <PersonName user={item.user} isFriend={linkPeople} area={PERSON_AREA} className="inline-block max-w-full font-semibold" />}
        </div>{" "}
        <div className="text-muted-foreground num">
          <WorkoutLink item={item} id={id} onClick={onClick} parts={["who", "workout", size && "stats", when && "when", ...parts]} />
          {size && <>, <span id={`${id}-stats`}>{size}</span></>}
          {when && <>, <span id={`${id}-when`}>{when}</span></>}
        </div>
      </div>
    </div>
  );
}

// The figure at rest, dark enough for the pale panel of the light theme
const REST_ON_PANEL = "[html:not(.dark)_&]:[--muted:160_8%_66%]";

// The large value by its length, so that it keeps its line beside the map; vw caps it at large text
const bigSize = ({ length }) => {
  if (length <= 3) return "text-[length:min(4.25rem,18vw)]";
  return length <= 5 ? "text-[length:min(3rem,12.5vw)]" : "text-[length:min(2.25rem,9vw)]";
};

// The lift's name where the record's number is hidden; a long one smaller, so that it takes three lines at most
const liftSize = ({ length }) => (length <= 16 ? "text-[length:min(2rem,8.5vw)]" : "text-[length:min(1.5rem,6.5vw)]");

/** The record, large, beside what the workout trained on the viewer's own figure. Without a figure the text has the room. */
function RecordPanel({ item, id, panelRef, children }) {
  const unit = useWeightUnit();
  const { gender } = usePreferences();
  const { headline, muscles } = item;
  const { value, what } = headlineText(headline, unit); // '' when it is hidden from the viewer: then no number at all
  const { big, rest } = splitValue(value);
  const lift = shortLiftName({ name: headline.exercise_name, is_custom: headline.is_custom });
  const map = gender && muscles?.main.length > 0;
  return (
    <div
      ref={panelRef}
      data-testid="record-panel"
      className={cn("relative flex flex-wrap items-center justify-between gap-[min(0.5rem,2.5vw)] bg-primary/10 py-6 pl-[min(1.25rem,6.25vw)] pr-[min(0.75rem,3.75vw)] dark:bg-primary/20", map && "min-h-[300px]")}
    >
      <span id={`${id}-record`} className="sr-only">{recordLabel(headline, unit)}</span>
      <div aria-hidden="true" className={cn("flex-1 break-words text-[length:min(1rem,5vw)] leading-snug", map ? "min-w-[9rem]" : "min-w-0")}>
        <div className="flex"><PrMark iconClassName="h-7 w-7" /></div>
        {value && (
          <>
            <p data-testid="record-value" className={cn("mt-2.5 font-extrabold tracking-tighter num", bigSize(big), "leading-[0.95]")}>{big}</p>
            {rest && <p className="mt-1.5 text-[length:min(1.25rem,6.5vw)] font-semibold leading-tight num">{rest}</p>}
          </>
        )}
        <p data-testid="record-lift" className={value ? "mt-4 font-medium" : cn("mt-2.5 font-bold tracking-tight", liftSize(lift), "leading-tight")}>
          {lift}
        </p>
        <p data-testid="record-gain" className="font-semibold text-primary num">{gainWords(gainText(headline, unit)) || what}</p>
        {headline.more_lifts > 0 && (
          <span data-testid="more-records" className={cn(prChip, "mt-3 inline-block whitespace-nowrap num")}>+{headline.more_lifts} more</span>
        )}
      </div>
      {map && <MiniBodyMap gender={gender} muscles={muscles} className={cn("h-auto w-[46%] min-w-0 max-w-[200px]", REST_ON_PANEL)} />}
      {children}
    </div>
  );
}

const POP_MS = 900; // as flame-pop in index.css

/** The flame in the middle of what was double tapped; a still one under reduced motion. */
function FlamePop({ onDone }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), POP_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span data-testid="flame-pop" aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
      <Flame className="h-24 max-h-full w-24 fill-current text-primary motion-safe:animate-[flame-pop_900ms_ease-out_both] dark:text-white" />
    </span>
  );
}

function Post({ item, linkPeople }) {
  const unit = useWeightUnit();
  const id = useId();
  const reactions = useReactions(item.workout_id, item);
  const panel = useRef(null);
  const [pop, setPop] = useState(0); // counts up, so that each double tap starts a new one; 0: none
  const onClick = useDoubleTap({
    isInside: ({ clientY }) => { // the link lies over the whole post
      if (item.is_own || !panel.current) return true;
      const { top, bottom } = panel.current.getBoundingClientRect();
      return clientY >= top && clientY <= bottom;
    },
    onDoubleTap: item.is_own ? undefined : () => { // your own: just opens, once
      setPop((n) => n + 1);
      if (!reactions.mine) reactions.tap("fire");
    },
  });
  const flame = pop > 0 && <FlamePop key={pop} onDone={() => setPop(0)} />;
  const volume = Number(item.total_volume) || 0;
  // Two facts at most: sets and volume, or the cardio time. With a record they are only read out.
  const size = [counted(item.total_sets, "set"), volume > 0 && formatVolume(volume, unit, { label: true })].filter(Boolean);
  const cardio = cardioText(item);
  const stats = size.length ? size : [cardioOnlyText(item) || counted(item.exercise_count, "exercise")].filter(Boolean);
  const trained = trainedText(item.muscles);
  return (
    <>
      <div className={cn("relative touch-manipulation select-none", pressClass)}>
        <Header
          item={item} id={id} linkPeople={linkPeople} onClick={onClick}
          parts={[item.headline && "record", stats.length > 0 && "stats", trained && "trained"]}
        />
        {item.headline ? <RecordPanel item={item} id={id} panelRef={panel}>{flame}</RecordPanel> : flame}
        {stats.length > 0 && (
          <p id={`${id}-stats`} data-testid="feed-item-stats" className={item.headline ? "sr-only" : "px-[min(1rem,5vw)] pb-2 text-[length:min(0.875rem,6vw)] leading-[1.43] num"}>
            {stats.join(" · ")}
            {size.length > 0 && cardio && <span className="sr-only"> · {cardio}</span>}
          </p>
        )}
        {trained && <span id={`${id}-trained`} className="sr-only">{trained}</span>}
      </div>
      <PostActions item={item} reactions={reactions} />
    </>
  );
}

function Line({ item, linkPeople, onReact }) {
  const id = useId();
  const size = counted(item.total_sets, "set") || cardioOnlyText(item) || counted(item.exercise_count, "exercise");
  return (
    <div className="flex flex-wrap items-center pr-[min(0.5rem,2.5vw)]">
      <div className={cn("relative min-w-0 flex-1", pressClass)}>
        <Header item={item} id={id} parts={[]} linkPeople={linkPeople} size={size} />
      </div>
      {!item.is_own && <LineReaction item={item} onTap={onReact} />}
    </div>
  );
}

/**
 * What the Crew reached that day: its target, or a challenge (has a `kind`) the viewer is in.
 * Never by whom: a member may be no friend of the viewer (ADR 0007).
 */
function CrewMoment({ moment }) {
  const { crew_name, kind, day, trained_days = 1, target = 1 } = moment; // a challenge has no numbers: a full ring
  const reached = !kind && `${trained_days} of ${target} ${target === 1 ? "day" : "days"}`;
  return (
    <Link
      to={CREW_PATH}
      className={cn("flex min-h-[44px] items-center gap-3 px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", pressSelfClass)}
    >
      <ProgressRing done={trained_days} target={target} className="h-7 w-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{kind ? challengeReachedText(moment) : targetReachedText(crew_name)}</span>{" "}
        <span className="block text-xs text-muted-foreground num">
          {reached ? [reached, postTime({ workout_day: day })].filter(Boolean).join(", ") : relativeDay(day)}
        </span>
      </span>
    </Link>
  );
}

/** `moments`, `more`: see groupByDay. `linkPeople`: friends' names open their pages. */
export function FeedList({ items, moments, more, linkPeople = true }) {
  // What each workout was shown as: once a post, always a post while on screen, as taking back a reaction must not shrink it
  const [shownAsLine] = useState(() => new Map());
  // Lines the viewer reacted to stay lines, whatever the answer brings: the button must not move from under the finger
  const [tapped] = useState(() => new Set());
  for (const item of items) {
    const id = item.workout_id;
    if (shownAsLine.get(id) !== false && !tapped.has(id)) shownAsLine.set(id, isLine(item));
  }
  return (
    <div className={EDGE_TO_EDGE}>
      <ul>
        {groupByDay(items, moments, more).flatMap((day) => [
          ...day.moments.map((moment) => (
            <li key={`${moment.kind || "target"}-${moment.starts_on}-${moment.day}`} className={BAND}><CrewMoment moment={moment} /></li>
          )),
          ...day.items.map((item) => (
            <li key={item.workout_id} data-testid="feed-item" className={BAND}>
              {shownAsLine.get(item.workout_id)
                ? <Line item={item} linkPeople={linkPeople} onReact={() => tapped.add(item.workout_id)} />
                : <Post item={item} linkPeople={linkPeople} />}
            </li>
          )),
        ])}
      </ul>
      {!more && items.length > 0 && (
        <p className={cn(BAND, "px-4 py-7 text-center text-sm text-muted-foreground")}>You're all caught up</p>
      )}
    </div>
  );
}

/** A record post and a line, in their sizes. */
export function FeedListSkeleton() {
  const header = (
    <div className={HEADER}>
      <Skeleton className="h-[min(2.5rem,12.5vw)] w-[min(2.5rem,12.5vw)] shrink-0 rounded-full" />
      <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-36" /></div>
    </div>
  );
  return (
    <div className={EDGE_TO_EDGE}>
      <div className={BAND}>{header}<Skeleton className="h-[300px] w-full rounded-none" /><div className="h-12" /></div>
      <div className={BAND}>{header}</div>
    </div>
  );
}
