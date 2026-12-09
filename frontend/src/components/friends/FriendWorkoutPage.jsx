// A Feed Item's whole workout, read-only (/friends/workouts/:id): own or a friend's (ADR 0004).
// Reuses PerformedExerciseList in its `social` mode: no exercise-detail links, bodyweight sets read
// "10 × BW + 25 lb" (never a load or body weight); all PR badges listed; the viewer's own workout (`is_own`) renders normally. No delete / edit / template / repeat actions.
// Kudos: toggle on a friend's workout (none on your own), and everyone who can see it sees who gave Kudos.
// 404 (deleted, or no longer friends) → "not available".
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { getFeedWorkout } from "../../api";
import { Button } from "../ui/button";
import { UserAvatar } from "../ui/user-avatar";
import PerformedExerciseList from "../PerformedExerciseList";
import PrBadges from "./PrBadges";
import { formatWorkoutDateTime } from "../../utils/formatDate";
import { workoutStats } from "../../utils/workoutDetail";
import { formatVolume } from "../../utils/weight";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { KudosButton, kudosLabel, useKudos } from "./KudosButton";

const FEED_PATH = "/friends";

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Kudos toggle (friend's workout only) and who gave Kudos, in the public user shape. */
function KudosSection({ workout }) {
  const [givers, setGivers] = useState(workout.kudos || []);
  const kudos = useKudos(workout.workout_id, workout, (data) => setGivers(data.kudos || []));
  const count = workout.is_own ? givers.length : kudos.count;

  return (
    <section aria-label="Kudos" className="mt-4 rounded-xl border bg-card px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Kudos</h2>
        {workout.is_own
          ? <span data-testid="kudos-count" className="text-sm text-muted-foreground num">{kudosLabel(count)}</span>
          : <KudosButton kudos={kudos} />}
      </div>
      {givers.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {workout.is_own ? "No Kudos yet." : "Be the first to give Kudos."}
        </p>
      ) : (
        <ul aria-label="Kudos from" className="mt-2 space-y-1.5">
          {givers.map((u) => (
            <li key={u.id} className="flex items-center gap-2">
              <UserAvatar user={u} className="h-7 w-7 text-xs" />
              <span className="truncate text-sm">{u.username}</span>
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

export default function FriendWorkoutPage() {
  const unit = useWeightUnit();
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const navigate = useNavigate();
  const location = useLocation();
  const [workout, setWorkout] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | notAvailable | error
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++loadId.current;
    if (Number.isNaN(id)) {
      setStatus("notAvailable");
      return;
    }
    setStatus("loading");
    try {
      const data = await getFeedWorkout(id);
      if (reqId !== loadId.current) return;
      setWorkout(data);
      setStatus("ready");
    } catch (err) {
      if (reqId !== loadId.current) return;
      setStatus(err?.response?.status === 404 ? "notAvailable" : "error");
    }
  }, [id]);

  useEffect(() => {
    load();
    return () => { loadId.current++; }; // ignore a response after leaving / changing id
  }, [load]);

  // Back: pop history when we came from inside the app (the Feed), else go to the Feed.
  const goBack = () => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate(FEED_PATH);
  };

  const ready = status === "ready" && workout;
  const name = (workout?.name || "").trim() || "Untitled Workout";
  const stats = ready ? workoutStats(workout) : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <Button variant="ghost" size="icon" className="h-11 w-11" onClick={goBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <span className="flex-1 truncate text-base font-semibold">{ready ? name : "Workout"}</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
        {status === "loading" && <DetailSkeleton />}

        {status === "notAvailable" && (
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
          <div className="py-16 text-center">
            <h1 className="text-lg font-semibold">Couldn’t load this workout</h1>
            <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
            <Button className="mt-6 h-11 rounded-xl" onClick={load}>Retry</Button>
          </div>
        )}

        {ready && (
          <>
            <div className="flex items-center gap-3">
              <UserAvatar user={workout.user} className="h-9 w-9" />
              <span className="truncate text-sm font-medium" data-testid="friend-workout-user">
                {workout.user?.username}
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">{name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{formatWorkoutDateTime(workout.date)}</p>

            <dl className="mt-4 grid grid-cols-3 gap-2">
              <Stat label="Volume" value={formatVolume(stats.volume, unit)} />
              <Stat label="Exercises" value={stats.exerciseCount} />
              <Stat label="Sets" value={stats.setCount} />
            </dl>

            {workout.prs?.length > 0 && (
              <section className="mt-4" aria-label="Personal records">
                <h2 className="mb-2 text-sm font-semibold">Personal records</h2>
                <PrBadges prs={workout.prs} />
              </section>
            )}
            <KudosSection key={workout.workout_id} workout={workout} />

            {stats.exerciseCount === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No exercises logged.</p>
            ) : (
              <PerformedExerciseList workout={workout} social={!workout.is_own} className="mt-4" />
            )}
          </>
        )}
      </main>
    </div>
  );
}
