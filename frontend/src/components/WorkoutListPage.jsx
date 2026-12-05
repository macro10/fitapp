import { useEffect, useLayoutEffect, useRef, useState, useCallback, memo, Fragment } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useWorkouts } from "../contexts/WorkoutContext";
import { Card, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import { Switch } from "./ui/switch";
import { LogOutIcon, Trash2Icon, ChevronRight, Settings, Activity } from "lucide-react";
import { useToast } from "../hooks/use-toast"
import { motion, AnimatePresence } from "framer-motion";
import DraftWorkoutList from "./DraftWorkoutList";
import { SwipeableRow } from "./ui/swipeable-row";
import { rememberHomeScroll, takeHomeScroll } from "../utils/homeScroll";
import { formatVolume } from "../utils/workoutDetail";
import { ConfirmSheet } from "./ui/sheet";


// Add this helper for a time pill like the example
// Add this helper for a time pill like the example
const formatTimeOfDay = (dateStr) =>
  new Date(dateStr).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

// Add this helper function near the other helper functions at the top
const getRelativeTimeString = (dateStr) => {
  const date = new Date(dateStr);
  const now = new Date();

  const diffMs = now - date;
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  // Compute calendar-day difference in Eastern Time
  const ymdET = (d) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(d);
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return { y: get('year'), m: get('month'), d: get('day') };
  };

  const a = ymdET(date);
  const b = ymdET(now);
  const daysDiff = Math.floor(
    (Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000
  );

  // Seconds
  if (diffSeconds < 30) return 'just now';
  if (diffSeconds < 60) return `${diffSeconds} seconds ago`;

  // Same ET calendar day → minutes/hours
  if (daysDiff === 0) {
    if (diffMinutes < 60) {
      return `${diffMinutes} ${diffMinutes === 1 ? 'minute' : 'minutes'} ago`;
    }
    return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
  }

  // Crossed ET day boundary
  if (daysDiff === 1) return 'yesterday';
  if (daysDiff < 7) return `${daysDiff} days ago`;

  // Weeks / Months / Years (approximate months/years)
  if (daysDiff < 30) {
    const weeks = Math.floor(daysDiff / 7);
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }
  if (daysDiff < 365) {
    const months = Math.floor(daysDiff / 30);
    return `${months} ${months === 1 ? 'month' : 'months'} ago`;
  }
  const years = Math.floor(daysDiff / 365);
  return `${years} ${years === 1 ? 'year' : 'years'} ago`;
};

// ISO week key (YYYY-Www) to group workouts
const getISOWeekKey = (dateStr) => {
  const d = new Date(dateStr);
  // Work with UTC to avoid local DST edge cases
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // ISO: Monday = 0..Sunday = 6
  const dayNum = (utc.getUTCDay() + 6) % 7;
  // Thursday of current week
  utc.setUTCDate(utc.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(utc.getUTCFullYear(), 0, 4));
  const weekNum = 1 + Math.round((utc - firstThursday) / 604800000); // 7*24*60*60*1000
  const year = utc.getUTCFullYear();
  return `${year}-W${String(weekNum).padStart(2, "0")}`;
};

function DeleteWorkoutDialog({ open, onOpenChange, onConfirm, workoutName }) {
  const displayName = (workoutName || "Untitled Workout").trim();

  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      icon={Trash2Icon}
      title={`Delete “${displayName}”?`}
      description="This action can’t be undone."
      confirmLabel="Delete"
      cancelLabel="Cancel"
      onConfirm={onConfirm}
    />
  );
}

// Add near the other helpers (top of file)
function StatPill({ icon: Icon, value, label }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/10 px-2.5 py-1 text-xs text-foreground/80">
      {Icon ? <Icon className="h-3.5 w-3.5 text-primary" /> : null}
      <span className="font-semibold tabular-nums">{value}</span>
      {label ? <span className="text-foreground/60">{label}</span> : null}
    </span>
  );
}

function WeekDivider() {
  return (
    <div className="relative my-2" role="separator" aria-hidden="true">
      <div className="h-px w-full bg-primary/30" />
      <div className="absolute -left-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-primary/30" />
      <div className="absolute -right-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-primary/30" />
    </div>
  );
}

// Replace existing WorkoutItem with this version
const WorkoutItem = memo(function WorkoutItem({ workout, onOpen, onDelete }) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const exLoaded = Array.isArray(workout.performed_exercises);
  const exerciseCount = exLoaded ? workout.performed_exercises.length : null;
  const totalSets = exLoaded ? workout.performed_exercises.reduce((s, pe) => s + (pe.sets || 0), 0) : null;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{
        opacity: 0,
        height: 0,
        marginBottom: 0,
        transition: { duration: 0.2 }
      }}
    >
      <SwipeableRow
        onDelete={() => setDeleteDialogOpen(true)}
        className="mb-4 rounded-2xl"
      >
        <Card className="group relative rounded-2xl border bg-card shadow-card transition-all hover:shadow-xl ring-1 ring-border/50 hover:ring-primary/20">
          {/* hairline accent */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" aria-hidden />

          <CardHeader className="py-4">
            <div className="flex items-start">
              <button
                className="group/btn flex-1 text-left"
                onClick={() => onOpen(workout.id)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle
                      id={`workout-title-${workout.id}`}
                      className="text-base font-semibold tracking-tight"
                    >
                      {workout.name || 'Untitled Workout'}
                    </CardTitle>
                    <p className="text-sm text-foreground/70">
                      {getRelativeTimeString(workout.date)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-full bg-muted/20 backdrop-blur px-2.5 py-1 text-xs text-foreground/80 border border-border/50">
                      {formatTimeOfDay(workout.date)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-foreground/60" aria-hidden />
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <StatPill icon={Activity} value={formatVolume(workout.total_volume)} label="vol" />
                  {exLoaded && (
                    <>
                      <StatPill value={exerciseCount} label="ex" />
                      <StatPill value={totalSets} label="sets" />
                    </>
                  )}
                </div>
              </button>

              <Button
                variant="ghostDestructive"
                size="icon"
                className="hidden sm:inline-flex h-9 w-9 ml-2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                onClick={(e) => { e.stopPropagation(); setDeleteDialogOpen(true); }}
                aria-label="Delete workout"
              >
                <Trash2Icon className="h-5 w-5" />
              </Button>
            </div>
          </CardHeader>

        </Card>
      </SwipeableRow>

      <DeleteWorkoutDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={() => onDelete(workout.id)}
        workoutName={workout.name}
      />
    </motion.div>
  );
});

function LoadingState() {
  return (
    <div className="space-y-4">
      {[1, 2, 3].map((i) => (
        <WorkoutSkeleton key={i} />
      ))}
    </div>
  );
}

function ErrorState({ error, onRetry }) {
  return (
    <Card className="p-4">
      <div className="text-destructive mb-2">{error}</div>
      <Button onClick={onRetry} variant="outline">
        Try again
      </Button>
    </Card>
  );
}

function EmptyState({ onCreateWorkout }) {
  return (
    <Card className="p-8 text-center">
      <div className="text-muted-foreground mb-4">
        No workouts yet. Start logging your first workout!
      </div>
      <Button onClick={onCreateWorkout}>
        Create Workout
      </Button>
    </Card>
  );
}

function WorkoutSkeleton() {
  return (
    <div className="animate-pulse">
      <Card className="mb-4">
        <CardHeader>
          <div className="flex justify-between items-center">
            <div className="w-1/3 h-6 bg-muted rounded" />
            <div className="w-8 h-8 bg-muted rounded" />
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}

export default function WorkoutListPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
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

  const openWorkout = useCallback((workoutId) => {
    rememberHomeScroll();
    navigate(`/workouts/${workoutId}`);
  }, [navigate]);

  const handleDeleteWorkout = useCallback(async (workoutId) => {
    try {
      await deleteWorkoutFromContext(workoutId);
      toast({
        title: "Workout deleted",
        description: "Your workout has been successfully deleted.",
        variant: "success",
        duration: 2000,
      });
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to delete workout. Please try again.",
        variant: "destructive",
        duration: 3000,
      });
      console.error('Error deleting workout:', err);
    }
  }, [deleteWorkoutFromContext, toast]);

  const handleLogout = () => {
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
    if (error) return <ErrorState error={error} onRetry={() => loadWorkouts({ force: true })} />;
    if (workouts.length === 0) return <EmptyState onCreateWorkout={() => navigate("/workout/exercise-selector")} />;

    return (
      <div className="space-y-4">
        <AnimatePresence mode="popLayout">
          {workouts.map((workout, idx) => {
            const currKey = getISOWeekKey(workout.date);
            const prevKey = idx > 0 ? getISOWeekKey(workouts[idx - 1].date) : currKey;
            const showDivider = idx > 0 && currKey !== prevKey;

            return (
              <Fragment key={workout.id}>
                {showDivider && <WeekDivider />}
                <WorkoutItem
                  workout={workout}
                  onOpen={openWorkout}
                  onDelete={handleDeleteWorkout}
                />
              </Fragment>
            );
          })}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <>
      <div className="container mx-auto p-4 max-w-3xl">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold">FitApp</h1>
            <p className="text-muted-foreground">Track your workouts</p>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open settings">
                <Settings className="h-5 w-5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between px-2 py-1.5 rounded-md">
                  <div className="text-sm">Dark mode</div>
                  <Switch checked={isDark} onCheckedChange={toggleDarkMode} aria-label="Toggle dark mode" />
                </div>
                <Button
                  variant="ghostDestructive"
                  className="w-full justify-start"
                  onClick={handleLogout}
                >
                  <LogOutIcon className="h-4 w-4 mr-2" />
                  Logout
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <DraftWorkoutList />
        {renderContent()}

      </div>
    </>
  );
}