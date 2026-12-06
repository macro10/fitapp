import { useEffect, useLayoutEffect, useRef, useState, useCallback, memo, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useWorkouts } from "../contexts/WorkoutContext";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";
import { Skeleton } from "./ui/skeleton";
import { SwipeableRow } from "./ui/swipeable-row";
import { ActionMenu } from "./ui/action-menu";
import { ConfirmSheet, Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "./ui/sheet";
import {
  Activity, AlertTriangle, Check, ChevronRight, ChevronsUp, Dumbbell, Footprints, Layers, LogOutIcon, Moon,
  MoveVertical, RotateCcw, Shield, Target, Trash2Icon, User,
} from "lucide-react";
import { cn } from "../lib/utils";
import { useToast } from "../hooks/use-toast";
import DraftWorkoutList from "./DraftWorkoutList";
import { useMinuteClock } from "../hooks/useMinuteClock";
import { rememberHomeScroll, takeHomeScroll } from "../utils/homeScroll";
import { formatVolume } from "../utils/workoutDetail";
import {
  groupWorkoutsByWeek, weekHeaderText, relativeDay, greeting, weekActivity, muscleGroupsFromName,
} from "../utils/workoutWeeks";

function DeleteWorkoutDialog({ open, onOpenChange, onConfirm, workoutName }) {
  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      icon={Trash2Icon}
      title={`Delete “${workoutName}”?`}
      description="This action can’t be undone."
      confirmLabel="Delete"
      cancelLabel="Cancel"
      onConfirm={onConfirm}
    />
  );
}

const GROUP_ICONS = { chest: Shield, back: MoveVertical, shoulders: ChevronsUp, arms: Dumbbell, legs: Footprints, core: Target };

/** Icon for a workout from the muscle groups in its name: one group → its icon, several → layers. */
function workoutIcon(name) {
  const groups = muscleGroupsFromName(name);
  if (groups.length === 0) return Activity;
  return groups.length === 1 ? GROUP_ICONS[groups[0]] : Layers;
}

function weekDeltaText({ count, lastCount }) {
  if (count === 0) return lastCount > 0 ? `${lastCount} last week — time to get one in` : "A fresh week — start one below";
  const diff = count - lastCount;
  if (diff === 0) return "Level with last week";
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`;
}

/** Home hero: this week's sessions + volume, comparison to last week and a Mon–Sun activity strip. */
function WeekHero({ workouts, today }) {
  const activity = useMemo(() => weekActivity(workouts, new Date()), [workouts, today]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section
      aria-label="This week at a glance"
      data-testid="week-hero"
      className="relative mb-6 overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/20 via-card to-card p-5 shadow-card"
    >
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-primary/30 blur-3xl" />
      <div className="relative">
        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">This week</div>
        <div className="mt-2 flex items-end gap-7">
          <div>
            <div className="text-4xl font-bold leading-none tracking-tight num" data-testid="hero-count">{activity.count}</div>
            <div className="mt-1 text-xs text-muted-foreground">{activity.count === 1 ? "workout" : "workouts"}</div>
          </div>
          <div>
            <div className="text-4xl font-bold leading-none tracking-tight num" data-testid="hero-volume">{formatVolume(activity.volume)}</div>
            <div className="mt-1 text-xs text-muted-foreground">volume</div>
          </div>
        </div>
        <div className="mt-3 text-sm text-muted-foreground" data-testid="hero-delta">{weekDeltaText(activity)}</div>
        <ol className="mt-4 grid grid-cols-7 gap-1" aria-label="Days trained this week">
          {activity.days.map((d) => (
            <li
              key={d.name}
              data-testid="hero-day"
              data-active={d.active}
              aria-label={`${d.name}: ${d.active ? "trained" : d.isFuture ? "upcoming" : "rest"}`}
              className="flex flex-col items-center gap-1.5"
            >
              <span className={cn("text-[0.6875rem] font-medium", d.isToday ? "text-foreground" : "text-muted-foreground")} aria-hidden>
                {d.letter}
              </span>
              <span
                aria-hidden
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full",
                  d.active && "bg-primary text-primary-foreground shadow-[0_0_14px_-2px_hsl(var(--primary)/0.7)]",
                  !d.active && d.isToday && "border-2 border-primary",
                  !d.active && !d.isToday && d.isFuture && "border border-dashed border-border",
                  !d.active && !d.isToday && !d.isFuture && "bg-muted"
                )}
              >
                {d.active && <Check className="h-4 w-4" strokeWidth={3} />}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Two-line row: muscle-group icon tile, name (truncated), relative day · volume ›. Swipe or ⋯ → delete. */
const WorkoutRow = memo(function WorkoutRow({ workout, now, current, onOpen, onDelete }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const name = (workout.name || "").trim() || "Untitled Workout";
  const Icon = workoutIcon(name);

  return (
    <li data-testid="workout-row">
      <SwipeableRow onDelete={() => setConfirmOpen(true)} className="rounded-xl">
        <div
          className={cn(
            "flex items-center rounded-xl border bg-card pr-1 shadow-card",
            // this week's rows carry a little of the hero's emerald; history stays neutral
            current && "border-primary/25 bg-gradient-to-r from-primary/10 to-card"
          )}
        >
          <button
            type="button"
            className="flex min-h-[4rem] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left"
            onClick={() => onOpen(workout.id)}
            aria-label={`Open ${name}`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary" aria-hidden>
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground num">
                {relativeDay(workout.date, now)} · {formatVolume(workout.total_volume)}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
          <ActionMenu
            label={`More actions for ${name}`}
            items={[{ label: "Delete workout", icon: Trash2Icon, destructive: true, onSelect: () => setConfirmOpen(true) }]}
          />
        </div>
      </SwipeableRow>
      <DeleteWorkoutDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={() => onDelete(workout.id)}
        workoutName={name}
      />
    </li>
  );
});

function LoadingState() {
  return (
    <div className="space-y-2" aria-label="Loading workouts" role="status">
      <Skeleton className="mb-3 h-4 w-48" />
      {[1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-[4rem] w-full rounded-xl" />
      ))}
    </div>
  );
}

function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <div>
        <p className="font-semibold">Couldn’t load workouts</p>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
      </div>
      <Button variant="outline" className="h-11 min-w-[8rem]" onClick={onRetry}>
        <RotateCcw className="mr-2 h-4 w-4" />
        Retry
      </Button>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Dumbbell className="h-6 w-6" />
      </span>
      <p className="font-semibold">No workouts yet</p>
      <p className="max-w-[28ch] text-sm text-muted-foreground">
        Tap <span className="font-medium text-foreground">Start workout</span> below to log your first session.
      </p>
    </div>
  );
}

function ProfileSheet({ open, onOpenChange, username, isDark, onToggleDark, onLogout }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Profile</SheetTitle>
          <SheetDescription>Signed in as</SheetDescription>
        </SheetHeader>
        <div className="flex items-center gap-3 pb-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold">
            {username ? username[0].toUpperCase() : <User className="h-5 w-5" />}
          </span>
          <span className="min-w-0 truncate text-base font-semibold">{username || "Your account"}</span>
        </div>
        <div className="flex min-h-[3rem] items-center justify-between border-t py-2">
          <label htmlFor="dark-mode-switch" className="flex items-center gap-3 text-sm">
            <Moon className="h-4 w-4 text-muted-foreground" />
            Dark mode
          </label>
          <Switch id="dark-mode-switch" checked={isDark} onCheckedChange={onToggleDark} aria-label="Dark mode" />
        </div>
        <div className="border-t pt-4">
          <Button variant="outline" className="h-12 w-full rounded-xl text-base text-destructive hover:text-destructive" onClick={onLogout}>
            <LogOutIcon className="mr-2 h-4 w-4" />
            Logout
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function WorkoutListPage() {
  const { user, username, logout } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [profileOpen, setProfileOpen] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    try {
      const saved = localStorage.getItem('theme');
      return saved ? saved === 'dark' : document.documentElement.classList.contains('dark');
    } catch {
      return document.documentElement.classList.contains('dark');
    }
  });

  const {
    workouts,
    loading,
    error,
    loadWorkouts,
    deleteWorkout: deleteWorkoutFromContext,
  } = useWorkouts();

  useEffect(() => {
    // Fetch workouts (from cache, then revalidate)
    loadWorkouts().catch(() => {});
  }, [user, loadWorkouts]);

  // Coming back from a workout's detail page: restore where the list was scrolled to.
  const scrollRestoredRef = useRef(false);
  // Cached workouts stay on screen during a background reload (no skeleton swap),
  // so the restored position isn't clamped away when the reload starts.
  const listReady = workouts.length > 0;
  useLayoutEffect(() => {
    if (scrollRestoredRef.current || !listReady) return;
    scrollRestoredRef.current = true;
    const y = takeHomeScroll();
    if (y != null) window.scrollTo(0, y);
  }, [listReady]);

  const now = useMinuteClock();
  const today = now.toDateString(); // regroup when the day changes, not every minute
  const groups = useMemo(() => groupWorkoutsByWeek(workouts, new Date()), [workouts, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownCount = groups.reduce((n, g) => n + g.count, 0);
  const retry = () => loadWorkouts({ force: true }).catch(() => {});

  const openWorkout = useCallback((workoutId) => {
    rememberHomeScroll();
    navigate(`/workouts/${workoutId}`);
  }, [navigate]);

  const handleDeleteWorkout = useCallback(async (workoutId) => {
    try {
      await deleteWorkoutFromContext(workoutId);
      toast({ title: "Workout deleted", variant: "success", duration: 2000 });
    } catch (err) {
      toast({
        title: "Couldn’t delete workout",
        description: "Please try again.",
        variant: "destructive",
        duration: 3000,
      });
      console.error('Error deleting workout:', err);
    }
  }, [deleteWorkoutFromContext, toast]);

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate("/auth");
  };
  const toggleDarkMode = (checked) => {
    setIsDark(checked);
    document.documentElement.classList.toggle('dark', checked);
    try { localStorage.setItem('theme', checked ? 'dark' : 'light'); } catch {}
  };

  const renderContent = () => {
    if (loading && workouts.length === 0) return <LoadingState />;
    if (error && workouts.length === 0) {
      return <ErrorState error={error} onRetry={retry} />;
    }
    if (workouts.length === 0) return <EmptyState />;

    return (
      <>
        {error && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 py-1 pl-4 pr-1 text-sm">
            <span className="min-w-0 truncate">Couldn’t refresh workouts</span>
            <Button variant="ghost" className="h-11 shrink-0" onClick={retry}>Retry</Button>
          </div>
        )}
        <WeekHero workouts={workouts} today={today} />
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label} className="mb-5">
            <h2 className={cn("mb-2 px-1 text-xs font-semibold uppercase tracking-wide num", g.label === "This week" ? "text-primary" : "text-muted-foreground")}>
              {weekHeaderText(g)}
            </h2>
            <ul className="space-y-2">
              {g.workouts.map((w) => (
                <WorkoutRow key={w.id} workout={w} now={now} current={g.label === "This week"} onOpen={openWorkout} onDelete={handleDeleteWorkout} />
              ))}
            </ul>
          </section>
        ))}
        <p className="py-4 text-center text-xs text-muted-foreground" data-testid="end-of-list">
          That’s everything · {shownCount} {shownCount === 1 ? "workout" : "workouts"}
        </p>
      </>
    );
  };

  return (
    <div className="container relative isolate mx-auto max-w-3xl px-4 pt-4">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-gradient-to-b from-primary/10 to-transparent" />
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">FitApp</div>
          <h1 className="mt-0.5 truncate text-2xl font-bold tracking-tight">
            {greeting(now)}{username ? `, ${username}` : ""}
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0 rounded-full"
          aria-label="Open profile"
          onClick={() => setProfileOpen(true)}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold text-primary ring-1 ring-primary/40">
            {username ? username[0].toUpperCase() : <User className="h-5 w-5" />}
          </span>
        </Button>
      </header>

      <DraftWorkoutList />
      {renderContent()}

      <ProfileSheet
        open={profileOpen}
        onOpenChange={setProfileOpen}
        username={username}
        isDark={isDark}
        onToggleDark={toggleDarkMode}
        onLogout={handleLogout}
      />
    </div>
  );
}
