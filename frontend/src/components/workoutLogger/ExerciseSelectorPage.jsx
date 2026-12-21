// Exercise selector: sticky header (search, muscle chips, Exercises | Templates tabs),
// Recent + A–Z exercise sections, templates tab, and custom exercise create/edit.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNav, useScreenState } from "../../contexts/NavigationContext";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { slidePage } from "../../utils/pageMotion";
import useGoBack from "../../hooks/useGoBack";
import { Pencil, Plus, Search, X } from "lucide-react";
import { draftFromTemplate, getDraft, makeId, parkOpenExercise, saveDraft, savePick } from "../../utils/workoutDrafts";
import { buildExerciseSections, exerciseGroup, exerciseSubtitle } from "../../utils/exerciseList";
import { isCardio } from "../../utils/cardio";
import { LoadError } from "../ui/load-error";
import { useExercises } from "../../contexts/ExerciseContext";
import { useToast } from "../../hooks/use-toast";
import useExerciseRecency from "../../hooks/useExerciseRecency";
import { createCustomExercise, updateCustomExercise } from "../../api";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { cn } from "../../lib/utils";
import CustomExerciseModal from "./CustomExerciseModal";
import TemplatePicker from "./TemplatePicker";

const GROUP_ORDER = ["chest", "back", "shoulders", "arms", "legs", "core"];
const PAGE = 40;
const label = (g) => (g ? g.charAt(0).toUpperCase() + g.slice(1) : "");

/** Horizontal chip row; fades an edge only when there is more content beyond it. */
function MuscleChips({ groups, active, onToggle, onAll }) {
  const scrollRef = useRef(null);
  const [fade, setFade] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setFade({ left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && scrollRef.current) ro.observe(scrollRef.current);
    return () => { window.removeEventListener("resize", measure); ro?.disconnect(); };
  }, [measure, groups.length]);

  // A chip selected from the start (?group=) may sit past the edge of a small screen
  useEffect(() => {
    const el = scrollRef.current;
    const selected = el?.querySelector('[aria-pressed="true"]');
    if (selected) el.scrollLeft = selected.offsetLeft - (el.clientWidth - selected.offsetWidth) / 2;
  }, [groups.length]);

  const chip = (key, text, isActive, onClick) => (
    <button
      key={key}
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(
        "h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isActive
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-accent"
      )}
    >
      {text}
    </button>
  );

  return (
    <div className="relative -mx-4">
      <div
        ref={scrollRef}
        onScroll={measure}
        role="group"
        aria-label="Muscle group filter"
        className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-1"
      >
        {chip("all", "All", active.size === 0, onAll)}
        {groups.map((g) => chip(g, label(g), active.has(g), () => onToggle(g)))}
      </div>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background to-transparent transition-opacity",
          fade.left ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent transition-opacity",
          fade.right ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}

function ExerciseRow({ exercise, subtitle, onSelect, onEdit }) {
  return (
    <li>
      <div className="flex items-center pr-1">
        <button
          type="button"
          onClick={() => onSelect(exercise)}
          className="flex min-h-[3.25rem] min-w-0 flex-1 flex-col justify-center py-2 pl-4 pr-2 text-left"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{exercise.name}</span>
            {exercise.is_custom && (
              <span className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                Custom
              </span>
            )}
          </span>
          {subtitle && <span className="truncate text-xs text-muted-foreground num">{subtitle}</span>}
        </button>
        {exercise.is_custom && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 text-muted-foreground"
            aria-label={`Edit ${exercise.name}`}
            onClick={() => onEdit(exercise)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}
      </div>
    </li>
  );
}

function SectionHeading({ children }) {
  return (
    <h2 className="px-1 pb-2 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h2>
  );
}

export default function ExerciseSelectorPage() {
  const navigate = useNavigate();
  const nav = useNav();
  // ?draft=<id> when adding to an existing draft; otherwise selecting starts a new draft
  const [searchParams] = useSearchParams();
  const { draftId: workoutDraftId } = useParams(); // /log/:draftId/add: adding to that workout
  const draftId = workoutDraftId ?? searchParams.get("draft");
  // opened from inside the workout, which is the page below this one
  const fromWorkout = !!workoutDraftId;
  const [workoutGone] = useState(() => fromWorkout && !getDraft(draftId)); // finished or cancelled, then forward
  const goBack = useGoBack(draftId ? `/log/${encodeURIComponent(draftId)}` : "/");
  // ?superset=1: picking a superset partner; ?exclude=<ids> hides the superset's current members
  const forSuperset = !!draftId && searchParams.get("superset") === "1";
  // ?for=goal: picking the lift of a new Strength Goal
  const forGoal = searchParams.get("for") === "goal";
  const excludeParam = searchParams.get("exclude") || "";
  // ?group=<muscle group>: opened from that group's sheet on Progress, with its chip selected
  const groupParam = searchParams.get("group");
  const fromGroup = GROUP_ORDER.includes(groupParam) ? groupParam : null;
  const { exercises: allExercises = [], loading, error: loadError, loadExercises, setExercises } = useExercises();
  const exercises = useMemo(() => {
    // Superset partners and Strength Goals are Strength only
    if (!forSuperset && !forGoal) return allExercises;
    const excluded = new Set(excludeParam.split(",").filter(Boolean));
    return (allExercises || []).filter((e) => !isCardio(e) && !excluded.has(String(e.id)));
  }, [allExercises, excludeParam, forSuperset, forGoal]);
  const { lastCompletedMap, lastDayMap } = useExerciseRecency();
  const { toast } = useToast();

  const [tab, setTab] = useScreenState("selector-tab", "exercises");
  const [search, setSearch] = useState("");
  const [activeGroups, setActiveGroups] = useState(() => new Set(fromGroup ? [fromGroup] : []));
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [sheet, setSheet] = useState({ open: false, editing: null, initialName: "" });
  const searchRef = useRef(null);

  useEffect(() => { loadExercises().catch(() => {}); }, [loadExercises]);
  useEffect(() => { setVisibleCount(PAGE); }, [search, activeGroups]);

  const groups = useMemo(() => {
    const s = new Set();
    (exercises || []).forEach((e) => exerciseGroup(e) && s.add(exerciseGroup(e)));
    const ordered = GROUP_ORDER.filter((g) => s.has(g));
    for (const g of s) if (!GROUP_ORDER.includes(g) && g !== "cardio") ordered.push(g);
    if (s.has("cardio")) ordered.push("cardio"); // Cardio chip last
    return ordered;
  }, [exercises]);

  const toggleGroup = (g) => {
    setActiveGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g); else next.add(g);
      return next;
    });
  };

  const { recent, all } = useMemo(
    () => buildExerciseSections({ exercises, search, groups: activeGroups, lastCompletedMap }),
    [exercises, search, activeGroups, lastCompletedMap]
  );
  const now = Date.now();
  const visible = all.slice(0, visibleCount);
  const hasMore = visibleCount < all.length;

  // Load more A–Z rows as the page scrolls near the bottom (one page per render)
  const growingRef = useRef(false);
  useEffect(() => { growingRef.current = false; }, [visibleCount]);
  useEffect(() => {
    if (!hasMore || tab !== "exercises") return undefined;
    const onScroll = () => {
      const doc = document.documentElement;
      if (!growingRef.current && window.innerHeight + window.scrollY >= doc.scrollHeight - 300) {
        growingRef.current = true;
        setVisibleCount((c) => c + PAGE);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hasMore, tab]);

  const pickingRef = useRef(false); // ignore double taps (each would create a draft or go back a step)
  const handleSelect = (exercise) => {
    if (forGoal) {
      slidePage("forward", () => navigate("/goals/new", { replace: true, state: { exercise } }));
      return;
    }
    if (pickingRef.current) return;
    pickingRef.current = true;
    if (fromGroup && draftId) parkOpenExercise(draftId);
    const id = draftId || makeId();
    savePick(id, { exercise, superset: forSuperset });
    // either way back from the workout goes to the tab it was started from
    if (fromWorkout && forSuperset) goBack(); // back to the exercise screen it joins
    else if (fromWorkout) slidePage("forward", () => nav.replace(`/log/${encodeURIComponent(id)}/exercise/${encodeURIComponent(exercise.id)}`));
    else slidePage("forward", () => {
      // the selector step becomes the workout, with the picked exercise's screen over it
      navigate(`/log/${encodeURIComponent(id)}`, { replace: true });
      navigate(`/log/${encodeURIComponent(id)}/exercise/${encodeURIComponent(exercise.id)}`);
    });
  };

  // Starting from a template creates a new draft with the template's exercises queued
  const handleTemplatePick = (template) => {
    if (pickingRef.current) return;
    pickingRef.current = true;
    const draft = saveDraft(draftFromTemplate(template));
    slidePage("forward", () => navigate(`/log/${encodeURIComponent(draft.id)}`, { replace: true }));
  };

  const clearSearch = () => {
    setSearch("");
    searchRef.current?.focus();
  };

  const openCreate = (initialName = "") => setSheet({ open: true, editing: null, initialName });
  const openEdit = (exercise) => setSheet({ open: true, editing: exercise, initialName: "" });
  const closeSheet = () => setSheet((s) => ({ ...s, open: false }));

  const handleSave = async ({ name, muscle_group, category, body_weight_share, equipment }) => {
    const editing = sheet.editing;
    try {
      if (editing) {
        const saved = await updateCustomExercise(editing.id, { name, muscle_group, equipment });
        setExercises((prev) => prev.map((e) => (e.id === editing.id ? { ...e, ...saved } : e)));
        toast({ title: "Exercise updated", variant: "success", duration: 2000 });
      } else {
        const saved = await createCustomExercise({ name, muscle_group, category, body_weight_share, equipment });
        setExercises((prev) => [saved, ...prev]);
        toast({ title: `“${saved.name}” added`, variant: "success", duration: 2000 });
        handleSelect(saved);
      }
      return true;
    } catch (err) {
      console.error("Error saving custom exercise:", err);
      toast({
        title: "Error",
        description: "Couldn't save the exercise. Please try again.",
        variant: "destructive",
        duration: 3000,
      });
      return false; // keep the sheet open with the user's input
    }
  };

  const query = search.trim();
  const filtersActive = activeGroups.size > 0;
  // With chips active, "no results" may just mean the matches are in other groups
  const matchesOutsideFilter = useMemo(
    () => filtersActive && !!query && buildExerciseSections({ exercises, search: query }).all.length > 0,
    [filtersActive, query, exercises]
  );
  const showTabs = !draftId && !forGoal; // templates start a new workout, so only offered then
  const onExercisesTab = tab === "exercises" || !showTabs;

  const tabButton = (id, text) => (
    <button
      key={id}
      type="button"
      role="tab"
      id={`selector-tab-${id}`}
      aria-selected={tab === id}
      aria-controls={`selector-panel-${id}`}
      onClick={() => setTab(id)}
      className={cn(
        "h-11 flex-1 rounded-md text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        tab === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
      )}
    >
      {text}
    </button>
  );

  if (workoutGone) return <Navigate to="/" replace />;
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <div className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur-sm">
        <TopBar
          title={forGoal ? "Pick a lift" : forSuperset ? "Add to superset" : onExercisesTab ? "Add exercise" : "Start from a template"}
          onBack={goBack}
          className="static border-b-0 bg-transparent backdrop-blur-none"
        />
        <div className="mx-auto w-full max-w-2xl space-y-3 px-4 pb-3">
          {onExercisesTab && (
            <>
              <div className="flex h-12 items-center gap-2 rounded-xl border bg-card pl-3 pr-0.5 focus-within:ring-2 focus-within:ring-ring">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="Search exercises"
                  placeholder="Search exercises"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 shrink-0 text-muted-foreground"
                    aria-label="Clear search"
                    onClick={clearSearch}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <MuscleChips
                groups={groups}
                active={activeGroups}
                onToggle={toggleGroup}
                onAll={() => setActiveGroups(new Set())}
              />
            </>
          )}
          {showTabs && (
            <div role="tablist" aria-label="Pick from" className="flex rounded-lg bg-muted p-1">
              {tabButton("exercises", "Exercises")}
              {tabButton("templates", "Templates")}
            </div>
          )}
        </div>
      </div>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-4">
        {!onExercisesTab ? (
          <div role="tabpanel" id="selector-panel-templates" aria-labelledby="selector-tab-templates" className="pt-3">
            <TemplatePicker onPick={handleTemplatePick} />
          </div>
        ) : (
          <div
            role={showTabs ? "tabpanel" : undefined}
            id="selector-panel-exercises"
            aria-labelledby={showTabs ? "selector-tab-exercises" : undefined}
          >
            {loading && all.length === 0 ? (
              <p className="p-4 text-center text-muted-foreground">Loading exercises…</p>
            ) : loadError && allExercises.length === 0 ? (
              <LoadError
                title="Couldn't load exercises" error={loadError}
                onRetry={() => loadExercises({ force: true }).catch(() => {})}
              />
            ) : all.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="font-medium">
                  {matchesOutsideFilter
                    ? `No “${query}” in the selected muscle groups`
                    : query ? `No exercises match “${query}”` : "No exercises found"}
                </p>
                <div className="mx-auto mt-4 flex max-w-xs flex-col gap-2">
                  {query && !matchesOutsideFilter && (
                    <Button className="h-11" onClick={() => openCreate(query)}>
                      <Plus className="mr-2 h-4 w-4" />
                      Create “{query}”
                    </Button>
                  )}
                  {filtersActive && (
                    <Button
                      variant={matchesOutsideFilter ? "default" : "outline"}
                      className="h-11"
                      onClick={() => setActiveGroups(new Set())}
                    >
                      Clear filters
                    </Button>
                  )}
                  {query && (
                    <Button variant="outline" className="h-11" onClick={clearSearch}>
                      Clear search
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {recent.length > 0 && (
                  <section aria-labelledby="selector-recent">
                    <SectionHeading><span id="selector-recent">Recent</span></SectionHeading>
                    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                      {recent.map((e) => (
                        <ExerciseRow
                          key={e.id}
                          exercise={e}
                          subtitle={exerciseSubtitle(e, lastDayMap[e.id], now)}
                          onSelect={handleSelect}
                          onEdit={openEdit}
                        />
                      ))}
                    </ul>
                  </section>
                )}
                <section aria-labelledby="selector-all">
                  <SectionHeading><span id="selector-all">All A–Z</span></SectionHeading>
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {visible.map((e) => (
                      <ExerciseRow
                        key={e.id}
                        exercise={e}
                        subtitle={exerciseSubtitle(e, lastDayMap[e.id], now)}
                        onSelect={handleSelect}
                        onEdit={openEdit}
                      />
                    ))}
                  </ul>
                  {hasMore && (
                    <Button
                      variant="ghost"
                      className="mt-2 h-11 w-full text-muted-foreground"
                      onClick={() => setVisibleCount((c) => c + PAGE)}
                    >
                      Show more
                    </Button>
                  )}
                </section>
              </>
            )}
          </div>
        )}
      </main>

      {onExercisesTab && (
        <BottomActionBar
          primary={
            <Button variant="secondary" className="h-12 rounded-full" onClick={() => openCreate(query)}>
              <Plus className="mr-2 h-5 w-5" />
              Custom exercise
            </Button>
          }
        />
      )}

      <CustomExerciseModal
        open={sheet.open}
        editing={sheet.editing}
        strengthOnly={forSuperset || forGoal}
        initialName={sheet.initialName}
        onClose={closeSheet}
        onCreate={handleSave}
      />
    </div>
  );
}
