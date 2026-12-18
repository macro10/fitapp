import { useEffect, useRef, useState, useCallback, memo, useMemo, useId } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useWorkouts } from "../contexts/WorkoutContext";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";
import { Skeleton } from "./ui/skeleton";
import { SwipeableRow } from "./ui/swipeable-row";
import { ActionMenu } from "./ui/action-menu";
import { ConfirmSheet, Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { RowGroup, Row } from "./ui/grouped-rows";
import { useKeptData } from "../hooks/useKeptData";
import { getBodyWeightEntries } from "../api";
import { BODY_WEIGHT_KEY, entryWeight, sortNewestFirst } from "../utils/bodyWeight";
import { formatShortDate } from "../utils/formatDate";
import {
  Activity, AlertTriangle, Check, Dumbbell, LogOutIcon, Moon, Scale, PersonStanding, RotateCcw, Trash2Icon, Trophy, User,
} from "lucide-react";
import { Stat } from "./ui/stat";
import { SectionLabel } from "./ui/section-label";
import MiniBodyMap from "./analytics/charts/MiniBodyMap";
import { cn } from "../lib/utils";
import { useToast } from "../hooks/use-toast";
import DraftWorkoutList from "./DraftWorkoutList";
import NotificationSettings from "./NotificationSettings";
import RecapCard from "./recap/RecapCard";
import { useRecapCard } from "../hooks/useRecapCard";
import { useMinuteClock } from "../hooks/useMinuteClock";
import { WEIGHT_UNITS, formatVolume, formatWeight, roundWeight } from "../utils/weight";
import { GENDERS } from "../utils/gender";
import { usePreferences, useWeightUnit } from "../contexts/PreferencesContext";
import {
  groupWorkoutsByWeek, weekHeaderText, relativeDay, greeting, weekActivity, workoutHasCardio,
} from "../utils/workoutWeeks";
import { cardioCardText } from "../utils/workoutSummary";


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

function weekDeltaText({ count, lastCount }) {
  if (count === 0) return lastCount > 0 ? `${lastCount} last week — time to get one in` : "A fresh week — start one below";
  const diff = count - lastCount;
  if (diff === 0) return "Level with last week";
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`;
}

/** Home hero: this week's sessions + volume, comparison to last week and a Mon–Sun activity strip. */
function WeekHero({ workouts, today }) {
  const unit = useWeightUnit();
  const activity = useMemo(() => weekActivity(workouts, new Date()), [workouts, today]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section
      aria-label="This week at a glance"
      data-testid="week-hero"
      className="mb-6 rounded-2xl border bg-card p-5 shadow-card"
    >
      <div>
        <SectionLabel as="div">This week</SectionLabel>
        <div className="flex flex-wrap items-end gap-x-7 gap-y-3">
          <Stat
            size="lg"
            value={activity.count}
            label={activity.count === 1 ? "workout" : "workouts"}
            valueProps={{ "data-testid": "hero-count" }}
          />
          <Stat
            size="lg"
            value={formatVolume(activity.volume, unit)}
            label={`volume (${unit})`}
            valueProps={{ "data-testid": "hero-volume" }}
          />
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
                  "flex h-7 w-7 items-center justify-center rounded-full",
                  d.active && "bg-primary text-primary-foreground",
                  !d.active && d.isToday && "border border-primary",
                  !d.active && !d.isToday && d.isFuture && "border border-dashed border-border",
                  !d.active && !d.isToday && !d.isFuture && "bg-muted"
                )}
              >
                {d.active && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 exercises · 12 sets · 1.9k lb · 10 min cardio"; old cached data without counts shows volume (+ cardio) only. */
function rowStatsText(workout, unit) {
  const cardio = cardioCardText(workout).replace(/^\+ /, "");
  const volume = Number(workout.total_volume) || 0;
  const parts = [];
  if (workout.exercise_count > 0) parts.push(plural(workout.exercise_count, "exercise"));
  if (workout.total_sets > 0) parts.push(plural(workout.total_sets, "set"));
  if (volume > 0 || !cardio) parts.push(formatVolume(volume, unit, { label: true }));
  if (cardio) parts.push(cardio);
  return parts.join(" · ");
}

/** "SAT" / "5" from the workout's local day ("2026-12-05"). */
function dayColumn(workoutDay) {
  const [y, m, d] = String(workoutDay).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return { weekday: date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(), day: d };
}

/**
 * Row in a week's grouped list: day column, name + Cardio chip + PR badge, stats line, mini body map, ⋯.
 * Swipe or ⋯ → delete.
 */
const WorkoutRow = memo(function WorkoutRow({ workout, now, onOpen, onDelete }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const name = (workout.name || "").trim() || "Untitled Workout";
  const hasCardio = workoutHasCardio(workout);
  const unit = useWeightUnit();
  const { gender } = usePreferences();
  const id = useId();
  const { weekday, day } = dayColumn(workout.workout_day);
  const prs = workout.pr_count || 0;
  const muscles = workout.muscle_groups;
  const showMap = Boolean(gender && muscles?.main?.length);

  return (
    <li data-testid="workout-row">
      <SwipeableRow onDelete={() => setConfirmOpen(true)}>
        <div className="flex items-center bg-card pr-1">
          <button
            type="button"
            className="flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => onOpen(workout.id)}
            data-open-workout={workout.id}
            aria-label={`Open ${name}`}
            aria-describedby={[`${id}-day`, `${id}-stats`, hasCardio && `${id}-cardio`, prs > 0 && `${id}-prs`].filter(Boolean).join(" ")}
          >
            <span className="flex w-10 shrink-0 flex-col items-center leading-none" data-testid="workout-day" aria-hidden>
              <span className="text-[0.6875rem] font-medium text-muted-foreground">{weekday}</span>
              <span className="mt-1 text-xl font-semibold tabular-nums">{day}</span>
            </span>
            <span id={`${id}-day`} className="sr-only">{relativeDay(workout.workout_day, now)}</span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words text-sm font-medium" data-testid="workout-name">{name}</span>
              <span id={`${id}-stats`} className="mt-0.5 block text-xs text-muted-foreground tabular-nums" data-testid="workout-row-stats">
                {rowStatsText(workout, unit)}
              </span>
              {(hasCardio || prs > 0) && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5">
                  {hasCardio && (
                    <span
                      id={`${id}-cardio`}
                      data-testid="cardio-chip"
                      className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground"
                    >
                      Cardio
                    </span>
                  )}
                  {prs > 0 && (
                    <span
                      id={`${id}-prs`}
                      data-testid="pr-badge"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-medium text-primary"
                    >
                      <Trophy className="h-3 w-3" aria-hidden />
                      {prs === 1 ? "1 PR" : `${prs} PRs`}
                    </span>
                  )}
                </span>
              )}
            </span>
            {showMap && (
              <span className="shrink-0" data-testid="workout-body-map" aria-hidden>
                <MiniBodyMap gender={gender} muscles={muscles} className="h-11 w-9" />
              </span>
            )}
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
      <Skeleton className="h-[18rem] w-full rounded-2xl" />
    </div>
  );
}

function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <div>
        <p className="font-semibold">Couldn’t load your workouts</p>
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

/** The latest weigh-in as "195.4 lb · Dec 1", "Add" with none, nothing while unknown. */
function bodyWeightValue(entries, unit) {
  if (!entries) return undefined;
  if (entries.length === 0) return "Add";
  const latest = entries[0];
  return `${formatWeight(roundWeight(entryWeight(latest, unit)), unit)} · ${formatShortDate(latest.date)}`;
}

function ProfileSheet({ open, onOpenChange, username, isDark, onToggleDark, onLogout, onOpenBodyWeight }) {
  const { weightUnit, setWeightUnit, gender, setGender } = usePreferences();
  const { data: entries } = useKeptData(
    BODY_WEIGHT_KEY, async () => sortNewestFirst(await getBodyWeightEntries()), { when: open }
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle className="sr-only">Profile</SheetTitle>
        <div className="flex items-center gap-3 pb-5 pr-10">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/20 text-lg font-semibold text-primary" aria-hidden="true">
            {username ? username[0].toUpperCase() : <User className="h-5 w-5" />}
          </span>
          <span className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{username || "Your account"}</span>
        </div>
        <div className="space-y-5">
          <RowGroup label="Appearance">
            <Row
              icon={Moon}
              label="Dark mode"
              controlId="dark-mode-switch"
              control={<Switch id="dark-mode-switch" className="shrink-0" checked={isDark} onCheckedChange={onToggleDark} />}
            />
          </RowGroup>
          <NotificationSettings grouped />
          <RowGroup label="Units">
            <ChoiceSetting id="weight-unit-label" label="Weight unit" icon={Scale} options={UNIT_OPTIONS} value={weightUnit} onSave={setWeightUnit} />
          </RowGroup>
          <RowGroup label="Body">
            <ChoiceSetting id="gender-label" label="Gender" icon={PersonStanding} options={GENDERS} value={gender} onSave={setGender} />
            <Row icon={Activity} label="Body weight" value={bodyWeightValue(entries, weightUnit)} onClick={onOpenBodyWeight} />
          </RowGroup>
          <RowGroup label="Account">
            <Row icon={LogOutIcon} label="Log out" onClick={onLogout} chevron={false} />
          </RowGroup>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const UNIT_OPTIONS = WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }));

/** A row with a choice saved to the account, like "Weight unit: lb | kg"; a failed save reverts with a toast. */
function ChoiceSetting({ id, label, icon, options, value, onSave }) {
  const { toast } = useToast();
  const choose = async (next) => {
    if (next === value) return;
    const ok = await onSave(next);
    if (!ok) toast({ title: `Couldn't save ${label.toLowerCase()}`, variant: "destructive" });
  };
  return (
    <Row
      icon={icon}
      label={label}
      labelId={id}
      control={
        <div role="radiogroup" aria-labelledby={id} className="grid max-w-full auto-cols-fr grid-flow-col overflow-hidden rounded-md border">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              onClick={() => choose(option.value)}
              className={cn(
                "min-h-[44px] min-w-[44px] px-3 py-1 text-sm font-medium transition-colors [overflow-wrap:anywhere]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                value === option.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent/50"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      }
    />
  );
}

export default function WorkoutListPage() {
  const { user, username, logout } = useAuth();
  const weightUnit = useWeightUnit();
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

  const { card, waiting, reload: reloadCard, remove: removeCard } = useRecapCard(workouts.length > 0);
  const titleRef = useRef(null);
  const handleCardDismissed = () => {
    removeCard();
    titleRef.current?.focus(); // the button that had it is gone
  };

  const now = useMinuteClock();
  const today = now.toDateString(); // regroup when the day changes, not every minute
  const groups = useMemo(() => groupWorkoutsByWeek(workouts, new Date()), [workouts, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownCount = groups.reduce((n, g) => n + g.count, 0);
  const retry = () => loadWorkouts({ force: true }).catch(() => {});

  // After a delete, focus goes to the next row, else the previous one, else the page title.
  const orderRef = useRef([]);
  orderRef.current = groups.flatMap((g) => g.workouts.map((w) => w.id));
  const focusAfterDelete = useRef(null);
  useEffect(() => {
    const pending = focusAfterDelete.current;
    if (!pending || workouts.some((w) => w.id === pending.deleted)) return;
    focusAfterDelete.current = null;
    setTimeout(() => { // after the closing sheet hands focus back to its removed trigger
      const next = pending.targets
        .map((id) => document.querySelector(`[data-open-workout="${id}"]`))
        .find(Boolean);
      (next || titleRef.current)?.focus();
    }, 0);
  }, [workouts]);

  const openWorkout = useCallback((workoutId) => {
    navigate(`/workouts/${workoutId}`);
  }, [navigate]);

  const handleDeleteWorkout = useCallback(async (workoutId) => {
    const order = orderRef.current;
    const i = order.indexOf(workoutId);
    focusAfterDelete.current = { deleted: workoutId, targets: [order[i + 1], order[i - 1]].filter((id) => id != null) };
    try {
      await deleteWorkoutFromContext(workoutId);
      toast({ title: "Workout deleted", variant: "success", duration: 2000 });
      reloadCard(); // it may have told of this workout
    } catch (err) {
      toast({
        title: "Couldn’t delete workout",
        description: "Please try again.",
        variant: "destructive",
        duration: 3000,
      });
      console.error('Error deleting workout:', err);
    }
  }, [deleteWorkoutFromContext, toast, reloadCard]);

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
    if (waiting) return <LoadingState />;

    return (
      <>
        {error && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border bg-muted/50 py-1 pl-4 pr-1 text-sm">
            <span className="min-w-0 truncate">Couldn’t refresh workouts</span>
            <Button variant="ghost" className="h-11 shrink-0" onClick={retry}>Retry</Button>
          </div>
        )}
        {card && <div className="mb-4"><RecapCard card={card} onDismissed={handleCardDismissed} /></div>}
        <WeekHero workouts={workouts} today={today} />
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label} className="mb-5">
            <SectionLabel className="px-1 tabular-nums">
              {g.label === "This week" ? g.label : weekHeaderText(g, weightUnit)}
            </SectionLabel>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {g.workouts.map((w) => (
                <WorkoutRow key={w.id} workout={w} now={now} onOpen={openWorkout} onDelete={handleDeleteWorkout} />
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
    <div className="container mx-auto max-w-3xl px-4 pt-4">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-muted-foreground">FitApp</div>
          <h1 ref={titleRef} tabIndex={-1} className="mt-0.5 truncate focus:outline-none text-2xl font-semibold tracking-tight">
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
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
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
        onOpenBodyWeight={() => navigate("/body-weight")}
      />
    </div>
  );
}
