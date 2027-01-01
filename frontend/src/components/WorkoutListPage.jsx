import { homeWeekStat } from "../utils/statDetail";
import { StatDetailSheet } from "./ui/stat-detail-sheet";
import { LinkCard } from "./ui/link-card";
import { ChoiceGroup } from "./ui/choice-group";
import { useEffect, useRef, useState, useCallback, memo, useMemo, useId } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useNav, useSheetState } from "../contexts/NavigationContext";
import { useWorkouts } from "../contexts/WorkoutContext";
import { Button } from "./ui/button";
import { LoadError } from "./ui/load-error";
import { Switch } from "./ui/switch";
import { Skeleton } from "./ui/skeleton";
import { SwipeableRow } from "./ui/swipeable-row";
import { ActionMenu } from "./ui/action-menu";
import { ConfirmSheet, Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { VersionLine } from "./NavTrace";
import { RowGroup, Row } from "./ui/grouped-rows";
import { useKeptData } from "../hooks/useKeptData";
import { getBodyWeightEntries } from "../api";
import { BODY_WEIGHT_KEY, entryWeight, sortNewestFirst } from "../utils/bodyWeight";
import { formatShortDate } from "../utils/formatDate";
import {
  Activity, Dumbbell, LogOutIcon, Moon, Scale, PersonStanding, TimerIcon, Trash2Icon, User,
} from "lucide-react";
import PrMark from "./ui/pr-mark";
import { Stat } from "./ui/stat";
import { WeekDays } from "./ui/week-days";
import { SectionLabel } from "./ui/section-label";
import MiniBodyMap from "./analytics/charts/MiniBodyMap";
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
import { cardioMinutes } from "../utils/workoutSummary";
import { shortWorkoutTitle } from "../utils/shortNames";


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
  const [open, setOpen] = useSheetState("stat:home-week");
  return (
    <section aria-label="This week at a glance" data-testid="week-hero" className="mb-6">
      <LinkCard
        className="items-start p-5"
        title={<SectionLabel as="span" className="block">This week</SectionLabel>}
        onOpen={() => setOpen(true)}
      >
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
        <WeekDays days={activity.days} label="Days trained this week" className="mt-4" />
      </LinkCard>
      <StatDetailSheet open={open} onOpenChange={setOpen} {...homeWeekStat(workouts, new Date(), unit)} />
    </section>
  );
}

// A narrow row lets an auto title wrap at spaces (never inside a word) instead of cutting it. Narrow = below 360 px
// by viewport (em: browser text size counts) or by the row's own width (container query: any root font size counts).
const NARROW_WRAP = "[@media(max-width:22.4em)]:whitespace-normal [@container_(max-width:20.4em)]:whitespace-normal [overflow-wrap:normal] [word-break:normal]";
// Very large text (row under 12em wide): the day gets its own line with the ⋯ button beside it, the text the full width.
const TIGHT_CARD = "[@container_(max-width:12em)]:pr-3 [@container_(max-width:12em)]:[&>div:last-child]:absolute [@container_(max-width:12em)]:[&>div:last-child]:right-1 [@container_(max-width:12em)]:[&>div:last-child]:top-2.5";

/** "SAT" / "5" from the workout's local day ("2026-12-05"). */
function dayColumn(workoutDay) {
  const [y, m, d] = String(workoutDay).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return { weekday: date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(), day: d };
}

/**
 * Row in a week's grouped list: day column, short title, one meta line (volume, cardio icon + "28m",
 * trophy + record count), mini body map (hidden on narrow screens, where an auto title may take two lines), ⋯. The full name, "28 min cardio" and "3 PRs" stay in the accessible name.
 * Swipe or ⋯ → delete.
 */
const WorkoutRow = memo(function WorkoutRow({ workout, now, onDelete }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const name = (workout.name || "").trim() || "Untitled Workout";
  const title = shortWorkoutTitle(name) || name;
  const autoTitle = title !== name;
  const cardioMin = cardioMinutes(workout);
  const hasCardio = workoutHasCardio(workout);
  const volume = Number(workout.total_volume) || 0;
  const unit = useWeightUnit();
  const { gender } = usePreferences();
  const id = useId();
  const { weekday, day } = dayColumn(workout.workout_day);
  const prs = workout.pr_count || 0;
  const muscles = workout.muscle_groups;
  const showMap = Boolean(gender && muscles?.main?.length);

  return (
    <li data-testid="workout-row" className="[container-type:inline-size]">
      <SwipeableRow onDelete={() => setConfirmOpen(true)} className="rounded-2xl">
        <LinkCard
          chevron={false}
          to={`/workouts/${workout.id}`}
          data-open-workout={workout.id}
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-day ${id}-stats`}
          className={`gap-1 px-3 py-2.5 pr-1 ${TIGHT_CARD}`}
          linkClassName="flex min-h-[3.25rem] flex-wrap items-center gap-x-3 gap-y-1 whitespace-normal font-normal"
          actions={(
            <ActionMenu
              label={`More actions for ${name}`}
              items={[{ label: "Delete workout", icon: Trash2Icon, destructive: true, onSelect: () => setConfirmOpen(true) }]}
            />
          )}
          title={(
            <>
              <span className="flex w-10 shrink-0 flex-col items-center leading-none [@container_(max-width:12em)]:min-h-[2.75rem] [@container_(max-width:12em)]:w-auto [@container_(max-width:12em)]:flex-row [@container_(max-width:12em)]:items-center [@container_(max-width:12em)]:gap-1.5" data-testid="workout-day" aria-hidden>
                <span className="text-[0.6875rem] font-medium text-muted-foreground">{weekday}</span>
                <span className="mt-1 text-xl font-semibold tabular-nums [@container_(max-width:12em)]:mt-0">{day}</span>
              </span>
              <span id={`${id}-day`} className="sr-only">{relativeDay(workout.workout_day, now)}</span>
              <span className="min-w-[min(7.5rem,100%)] flex-1 [@container_(max-width:12em)]:basis-full">
                <span id={`${id}-name`} className={`block truncate text-base font-semibold leading-snug ${autoTitle ? NARROW_WRAP : ""}`} data-testid="workout-name">
                  {title === name ? name : (
                    <>
                      <span aria-hidden data-testid="workout-title">{title}</span>
                      <span className="sr-only">{name}</span>
                    </>
                  )}
                </span>
                <span
                  id={`${id}-stats`}
                  className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-muted-foreground tabular-nums"
                  data-testid="workout-row-stats"
                >
                  {(volume > 0 || !hasCardio) && (
                    <span className="whitespace-nowrap" data-testid="workout-volume">{formatVolume(volume, unit, { label: true })}</span>
                  )}
                  {hasCardio && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap" data-testid="workout-cardio">
                      <TimerIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {cardioMin > 0 && <span aria-hidden data-testid="cardio-time">{cardioMin}m</span>}
                      <span className="sr-only"> {cardioMin > 0 ? `${cardioMin} min cardio` : "Cardio"}</span>
                    </span>
                  )}
                  {prs > 0 && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap" data-testid="pr-badge">
                      <PrMark iconClassName="h-3.5 w-3.5" />
                      <span aria-hidden className="font-medium text-pr" data-testid="pr-count">{prs}</span>
                      <span className="sr-only"> {prs === 1 ? "1 PR" : `${prs} PRs`}</span>
                    </span>
                  )}
                </span>
              </span>
              {showMap && (
                <span className="shrink-0 [@media(max-width:22.4em)]:hidden [@container_(max-width:20.4em)]:hidden" data-testid="workout-body-map" aria-hidden>
                  <MiniBodyMap gender={gender} muscles={muscles} className="h-11 w-9" />
                </span>
              )}
            </>
          )}
        />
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

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Dumbbell className="h-6 w-6" />
      </span>
      <p className="font-semibold">No workouts yet</p>
      <p className="max-w-[28ch] text-sm text-muted-foreground">
        Tap{" "}
        <span aria-hidden="true" className="font-medium text-foreground">+</span>
        <span className="sr-only">Start workout</span> below to log your first session.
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
        <VersionLine />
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
        <ChoiceGroup
          labelId={id} value={value} onChange={choose} options={options}
          groupClassName="max-w-full auto-cols-fr grid-flow-col grid-cols-none"
        />
      }
    />
  );
}

export default function WorkoutListPage() {
  const { user, username, logout } = useAuth();
  const nav = useNav();
  const { toast } = useToast();
  const [profileOpen, setProfileOpen] = useSheetState("profile");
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
    errorCause,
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
    nav.replace("/auth");
  };
  const toggleDarkMode = (checked) => {
    setIsDark(checked);
    document.documentElement.classList.toggle('dark', checked);
    try { localStorage.setItem('theme', checked ? 'dark' : 'light'); } catch {}
  };

  const renderContent = () => {
    if (loading && workouts.length === 0) return <LoadingState />;
    if (error && workouts.length === 0) {
      return <LoadError title="Couldn't load your workouts" error={errorCause} onRetry={retry} className="rounded-2xl border bg-card" />;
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
              {g.label === "This week" ? g.label : weekHeaderText(g)}
            </SectionLabel>
            <ul className="space-y-2">
              {g.workouts.map((w) => (
                <WorkoutRow key={w.id} workout={w} now={now} onDelete={handleDeleteWorkout} />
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
        onOpenBodyWeight={() => nav.go("/body-weight")}
      />
    </div>
  );
}
