// A Feed Item's whole workout, read-only (/friends/workouts/:id): own or a friend's (ADR 0004).
// Reuses PerformedExerciseList in its `social` mode: no exercise-detail links, bodyweight sets read
// "10 × BW + 25 lb" (never a load or body weight); all PR badges listed; the viewer's own workout (`is_own`) renders normally. No delete / edit / template / repeat actions.
// Reactions: buttons on a friend's workout (none on your own), and everyone who can see it sees who reacted.
// Comments: everyone who can see it reads and writes them (Comments.jsx).
// 404 (deleted, or no longer friends) → "not available".
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { getFeedWorkout } from "../../api";
import { Button } from "../ui/button";
import { UserAvatar } from "../ui/user-avatar";
import PerformedExerciseList from "../PerformedExerciseList";
import { PersonName } from "./PersonName";
import PrBadges from "./PrBadges";
import { useKeptData } from "../../hooks/useKeptData";
import useGoBack from "../../hooks/useGoBack";
import { SectionLabel } from "../ui/section-label";
import { cn } from "../../lib/utils";
import { friendWorkoutKey } from "../../utils/keptFriends";
import { formatWorkoutDateTime } from "../../utils/formatDate";
import { workoutStats } from "../../utils/workoutDetail";
import { convertWeight, formatVolumeFull } from "../../utils/weight";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { CommentsSection } from "./Comments";
import { ReactionButtons, ReactionCounts, ReactionIcon, useReactions } from "./Reactions";
import { LoadError } from "../ui/load-error";

const FEED_PATH = "/friends";

function Stat({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** The viewer's reaction (friend's workout only), and who reacted how. */
function ReactionsSection({ workout }) {
  const reactions = useReactions(workout.workout_id, workout);
  // an older server only lists who gave Kudos
  const reactedBy = workout.reacted_by || (workout.kudos || []).map((user) => ({ user, kind: "kudos" }));
  // nothing to show on your own workout until someone reacts (ui-conventions #7)
  if (workout.is_own && reactedBy.length === 0) return null;

  return (
    <section aria-label="Reactions" className="mt-4 rounded-xl border bg-card px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="text-sm font-semibold">Reactions</h2>
        {workout.is_own ? <ReactionCounts workout={workout} /> : <ReactionButtons reactions={reactions} />}
      </div>
      {reactedBy.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Be the first to react.
        </p>
      ) : (
        <ul aria-label="Reactions from" className="mt-2 space-y-1.5">
          {reactedBy.map(({ user, kind, is_friend }) => (
            <li key={user.id} className={cn("flex items-center gap-2", is_friend && "min-h-[44px]")}>
              <UserAvatar user={user} className="h-7 w-7 text-xs" />
              <PersonName
                user={user} isFriend={is_friend} area="after:-inset-y-3 after:-left-9 after:right-0"
                className="min-w-0 break-words text-sm"
              />
              <ReactionIcon kind={kind} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading workout" role="status">
      <div className="h-10 w-1/2 rounded bg-muted" />
      <div className="h-7 w-2/3 rounded bg-muted" />
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => <div key={i} className="h-16 rounded-xl bg-muted" />)}
      </div>
      {[1, 2, 3].map((i) => <div key={i} className="h-20 rounded-xl bg-muted" />)}
    </div>
  );
}

/** The workout, or null when it isn't there (any more) for the viewer. */
async function loadWorkout(id) {
  if (Number.isNaN(id)) return null;
  try {
    return await getFeedWorkout(id);
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

export default function FriendWorkoutPage() {
  const unit = useWeightUnit();
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const navigate = useNavigate();
  const goBack = useGoBack(FEED_PATH);
  const { data: workout, status, error, reload } = useKeptData(friendWorkoutKey(id), () => loadWorkout(id));

  const ready = Boolean(workout);
  const name = (workout?.name || "").trim() || "Untitled Workout";
  const stats = ready ? workoutStats(workout) : null;
  // A friend's volume counts logged weights only (ADR 0008): nothing to show when there are none
  const showVolume = ready && (workout.is_own || Math.round(convertWeight(stats.volume, "lb", unit)) > 0);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <Button variant="ghost" size="icon" className="h-11 w-11" onClick={goBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          {ready ? (
            <h1 className="line-clamp-2 min-w-0 flex-1 break-words text-base font-semibold leading-5">{name}</h1>
          ) : (
            <span className="flex-1 truncate text-base font-semibold">Workout</span>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
        {status === "loading" && <DetailSkeleton />}

        {workout === null && (
          <div className="py-16 text-center">
            <h1 className="text-lg font-semibold">Workout not available</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              It may have been deleted, or you're no longer friends.
            </p>
            <Button className="mt-6 h-11 rounded-xl" onClick={() => navigate(FEED_PATH, { replace: true })}>
              Back to Feed
            </Button>
          </div>
        )}

        {status === "error" && (
          <LoadError title="Couldn't load this workout" error={error} onRetry={reload} className="py-16" />
        )}

        {ready && (
          <>
            <div className="flex items-center gap-3">
              <UserAvatar user={workout.user} className="h-9 w-9" />
              <span className="min-w-0 break-words text-sm font-medium" data-testid="friend-workout-user">
                <PersonName user={workout.user} isFriend={!workout.is_own} area="after:-inset-y-3 after:-left-12 after:right-0" />
              </span>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{formatWorkoutDateTime(workout)}</p>

            <dl className={`mt-4 grid gap-2 ${showVolume ? "grid-cols-3" : "grid-cols-2"}`}>
              {showVolume && <Stat label="Volume" value={formatVolumeFull(stats.volume, unit)} />}
              <Stat label="Exercises" value={stats.exerciseCount} />
              <Stat label="Sets" value={stats.setCount} />
            </dl>

            {workout.prs?.length > 0 && (
              <section className="mt-4" aria-label="Personal records">
                <SectionLabel>Personal records</SectionLabel>
                <PrBadges prs={workout.prs} />
              </section>
            )}

            {stats.exerciseCount === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No exercises logged.</p>
            ) : (
              <PerformedExerciseList workout={workout} social={!workout.is_own} prs={workout.prs || []} className="mt-4" />
            )}
            <ReactionsSection key={workout.workout_id} workout={workout} />
            <CommentsSection key={`comments-${workout.workout_id}`} workoutId={workout.workout_id} />
          </>
        )}
      </main>
    </div>
  );
}
