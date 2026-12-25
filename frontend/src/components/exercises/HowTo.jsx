// "How to" of an exercise: pictures, steps, muscles and equipment, or the owner's note on a custom exercise.
// HowToSection opens in place on the exercise page (the note is edited there); HowToButton opens a sheet
// while logging. Both load only once open, and the list's `has_how_to` says whether there is anything.
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import { getExercise, updateExerciseNote } from "../../api";
import { useExercises } from "../../contexts/ExerciseContext";
import { useScreenState } from "../../contexts/NavigationContext";
import { useFormMemory } from "../../hooks/useFormMemory";
import { useKeptData } from "../../hooks/useKeptData";
import { cn } from "../../lib/utils";
import { NOTE_MAX, howToFacts, howToPictures, howToSteps } from "../../utils/howTo";
import { howToKey } from "../../utils/keptWorkouts";
import { Button } from "../ui/button";
import { ChoiceGroup } from "../ui/choice-group";
import { SectionLabel } from "../ui/section-label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "../ui/sheet";

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const pictureBox = "aspect-[3/2] w-full max-w-md overflow-hidden rounded-xl bg-muted";
const bar = "rounded-md bg-muted";
// The answer's length is not known. Until it is here, what follows on the page waits below the screen, so it
// is never moved while being read or tapped.
const reserved = "min-h-[100dvh]";

// A picture that fails leaves its place behind, so the steps below never move
function Pictures({ pictures, name }) {
  const [failed, setFailed] = useState([]);
  const [label, setLabel] = useState("Start");
  if (pictures.length === 0) return null;
  const current = pictures.find((picture) => picture.label === label) ?? pictures[0];
  const other = pictures.find((picture) => picture !== current);
  const noneLeft = pictures.every(({ url }) => failed.includes(url));
  return (
    <div className="space-y-2">
      {/* A tap on the picture is a shortcut for the buttons below */}
      <div
        className={cn(pictureBox, other && !noneLeft && "cursor-pointer")}
        {...(other && !noneLeft ? { "data-tap-aid": "" } : {})}
        onClick={() => other && !noneLeft && setLabel(other.label)}
      >
        {failed.includes(current.url) && (
          <p className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">Picture not available</p>
        )}
        {pictures.filter(({ url }) => !failed.includes(url)).map((picture) => (
          <img
            key={picture.url}
            src={picture.url}
            alt={picture === current ? `${name}, ${picture.label.toLowerCase()}` : ""}
            hidden={picture !== current}
            onError={() => setFailed((urls) => [...urls, picture.url])}
            className="h-full w-full object-cover"
          />
        ))}
      </div>
      {other && (
        <ChoiceGroup
          label="Picture"
          labelHidden
          value={current.label}
          onChange={setLabel}
          options={pictures.map((picture) => ({ value: picture.label, label: picture.label }))}
          className="max-w-md"
          groupClassName={cn(noneLeft && "invisible")}
        />
      )}
    </div>
  );
}

function StepsLoading({ className }) {
  return (
    <div role="status" aria-label="Loading" className={cn("animate-pulse space-y-4 motion-reduce:animate-none", className)}>
      <div className="space-y-2">
        <div className={pictureBox} />
        <div className="h-[3.25rem] max-w-md rounded-xl bg-muted" />
      </div>
      <div className="space-y-3">
        {["w-full", "w-4/5", "w-full", "w-2/3", "w-full", "w-3/4"].map((width, i) => <div key={i} className={cn(bar, "h-4", width)} />)}
      </div>
    </div>
  );
}

const NoteHint = () => <p className="text-sm text-muted-foreground">A note on how you do it, only for you.</p>;

// Without a note yet, the hint and the place of its button are known at once
function NoteLoading({ exercise, onPage }) {
  const noNote = onPage && !exercise.has_how_to;
  return (
    <div role="status" aria-label="Loading" className={cn("space-y-2", onPage && !noNote && reserved)}>
      {noNote ? <NoteHint /> : <div className={cn(bar, "h-5 w-4/5 animate-pulse motion-reduce:animate-none")} />}
      {onPage && <div className="h-11 w-24 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />}
    </div>
  );
}

const NoteText = ({ note }) => <p className="whitespace-pre-wrap break-words text-sm">{note}</p>;

function NoteEditor({ exercise, note, onSaved }) {
  const [{ editing, text }, change, { restart, forget }] = useFormMemory(`how-to-note:${exercise.id}`, { editing: false, text: note });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const editRef = useRef(null);
  const boxRef = useRef(null);
  const wasEditing = useRef(false);

  // Closing the editor gives the focus back to the button that opened it
  useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const close = () => {
    forget();
    restart();
    setFailed(false);
  };
  // A save that began before leaving the page ends in another editor: this one closes when its text is what was
  // saved (the server trims it), and stays open with anything typed since
  useEffect(() => {
    if (editing && text.trim() === note) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      onSaved(await updateExerciseNote(exercise.id, text));
      if (boxRef.current) close(); // not after leaving: the text kept may be newer
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="space-y-2">
        {note ? <NoteText note={note} /> : <NoteHint />}
        <Button ref={editRef} variant="outline" className="h-11 rounded-xl" onClick={() => change({ editing: true, text: note })}>
          {note ? "Edit note" : "Add note"}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <textarea
        ref={boxRef}
        autoFocus
        aria-label="Your note"
        value={text}
        readOnly={saving}
        maxLength={NOTE_MAX}
        rows={5}
        onChange={(e) => change({ text: e.target.value })}
        className={cn("block w-full resize-none rounded-xl border bg-background px-3 py-2 text-base", focusRing)}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span role={failed ? "alert" : undefined}>{failed ? "Couldn’t save. Try again." : "Only you see this."}</span>
        <span className="num">{text.length}/{NOTE_MAX}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 flex-1 basis-[6.5rem] rounded-xl" aria-disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</Button>
        <Button variant="outline" className="h-11 flex-1 basis-[6.5rem] rounded-xl" aria-disabled={saving} onClick={() => !saving && close()}>Cancel</Button>
      </div>
    </div>
  );
}

function HowToContent({ exercise, onPage = false }) {
  const { data, status, reload, setData } = useKeptData(howToKey(exercise.id), () => getExercise(exercise.id));
  const stepsId = useId();
  const { setExercises } = useExercises();

  const problem = status === "error" && (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", onPage && "min-h-[4.5rem]")} role="status">
      <p className="text-sm text-muted-foreground">{exercise.is_custom ? "Couldn’t load your note." : "Couldn’t load the steps."}</p>
      <Button variant="outline" className="h-11 rounded-xl" onClick={reload}>Retry</Button>
    </div>
  );

  if (exercise.is_custom) {
    if (!data) return problem || <NoteLoading exercise={exercise} onPage={onPage} />;
    if (!onPage) return <NoteText note={data.note} />;
    const onSaved = (saved) => {
      setData(saved);
      setExercises((list) => list.map((e) => (e.id === saved.id ? { ...e, has_how_to: saved.has_how_to } : e)));
    };
    return <NoteEditor exercise={exercise} note={data.note || ""} onSaved={onSaved} />;
  }

  // Muscles and equipment are known from the list, so they are there at once and nothing moves below them
  const facts = howToFacts(exercise);
  const steps = howToSteps(data);
  return (
    <div className="space-y-4">
      {facts.length > 0 && (
        <dl className="divide-y rounded-xl border bg-card text-sm">
          {facts.map(({ label, value }) => (
            <div key={label} className="flex flex-wrap gap-x-4 px-4 py-2">
              <dt className="w-[6.5rem] text-muted-foreground">{label}</dt>
              <dd className="min-w-0 flex-1 basis-[7rem] break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {status === "loading" && <StepsLoading className={onPage && reserved} />}
      {problem}
      {data && <Pictures pictures={howToPictures(data)} name={exercise.name} />}
      {steps.length > 0 && (
        <section aria-labelledby={stepsId}>
          <SectionLabel as="h3" id={stepsId} className="px-1">Steps</SectionLabel>
          <ol className="list-decimal space-y-2 pl-5 text-sm marker:text-muted-foreground">
            {steps.map((step, i) => <li key={i} className="break-words pl-1">{step}</li>)}
          </ol>
        </section>
      )}
    </div>
  );
}

/** Whether the exercise page has a How to (no has_how_to at all: the previous server, which would drop a note without an error). */
export const hasHowTo = (exercise) => exercise?.has_how_to !== undefined && Boolean(exercise.has_how_to || exercise.is_custom);

/** On the exercise page, where there is no More card yet (loading, error, never done). A custom exercise always has it: its note is written here. */
export function HowToSection({ exercise }) {
  const [open, setOpen] = useScreenState("how-to-open", false);
  if (!hasHowTo(exercise)) return null;
  return (
    <section className="mt-4 rounded-xl border bg-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="how-to"
          onClick={() => setOpen(!open)}
          className={cn("flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-4 text-left text-sm font-semibold", focusRing)}
        >
          How to
          <ChevronDown className={cn("h-5 w-5 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
        </button>
      </h2>
      <div id="how-to" hidden={!open} className="px-4 pb-4 pt-1">
        {open && <HowToContent exercise={exercise} onPage />}
      </div>
    </section>
  );
}

/** The How to in a sheet, opened by a row of the exercise page's More card (the opener owns `open`: useSheetState). */
export function HowToSheet({ exercise, open, onOpenChange }) {
  if (!hasHowTo(exercise)) return null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* At its final height from the start: an answer must not move it */}
      <SheetContent className={exercise.is_custom ? "h-[50dvh]" : "h-[85dvh]"}>
        <SheetHeader>
          <SheetTitle>How to</SheetTitle>
          <SheetDescription className="break-words">{exercise.name}</SheetDescription>
        </SheetHeader>
        <HowToContent exercise={exercise} />
      </SheetContent>
    </Sheet>
  );
}

/** While logging: a sheet over the screen, which stays as it is. */
export function HowToButton({ exercise }) {
  // The draft's copy of the exercise can be older than its note
  const { exerciseMap } = useExercises();
  const current = exerciseMap?.[exercise?.id] ?? exercise;
  if (!current?.has_how_to) return null;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="How to">
          <HelpCircle className="!size-5" />
        </Button>
      </SheetTrigger>
      {/* At its final height from the start: an answer must not move it */}
      <SheetContent className={current.is_custom ? "h-[50dvh]" : "h-[85dvh]"}>
        <SheetHeader>
          <SheetTitle>How to</SheetTitle>
          <SheetDescription className="break-words">{current.name}</SheetDescription>
        </SheetHeader>
        <HowToContent exercise={current} />
      </SheetContent>
    </Sheet>
  );
}
