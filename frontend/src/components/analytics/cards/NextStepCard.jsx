// "Worth a look" on Progress: the one Next Step, with "Not now". Nothing at all while loading, on an error or
// without a suggestion, so it never asks for attention it doesn't need. `refresh`: a new value loads it again. `quiet`: show nothing now.
// `onReady()`: the first answer is in. `late`: the page is already on screen; a first answer after that waits for
// the next visit instead of pushing the page down.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { dismissNextStep, getNextStep } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { toDateKey } from "../../../utils/bodyWeight";
import { nextStepWords } from "../../../utils/nextStep";

const ACTION = "inline-flex min-h-[44px] items-center rounded-md text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function NextStepCard({ refresh, quiet, late, onReady }) {
  const unit = useWeightUnit();
  const [step, setStep] = useState(null);
  const [notice, setNotice] = useState(null); // after "Not now": 'hidden' | 'failed'
  const latest = useRef(0); // an older answer must not replace a newer one
  const saving = useRef(false);
  const answered = useRef(false);
  const isLate = useRef(false);
  isLate.current = Boolean(late);
  const moveFocus = useRef(false);
  const notNow = useRef(null);
  const hiddenNote = useRef(null);

  const load = useCallback(async () => {
    if (saving.current) return; // it could bring back what is being hidden
    const call = ++latest.current;
    let next = null;
    try {
      next = await getNextStep(toDateKey());
    } catch { /* no card */ }
    if (call !== latest.current) return;
    const tooLate = !answered.current && isLate.current;
    answered.current = true;
    onReady?.();
    if (tooLate) return;
    setStep(next);
    if (next) setNotice(null);
  }, [onReady]);
  useEffect(() => {
    load();
    // Like the other cards: a page reopened on another day must show that day's
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, refresh]);

  // "Not now" goes away when pressed: focus waits in its place, and returns with it if saving fails
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (step ? notNow : hiddenNote).current?.focus({ preventScroll: true });
  }, [step, notice]);

  const dismiss = async () => {
    if (saving.current) return;
    saving.current = true;
    latest.current += 1; // drop an answer still on its way
    moveFocus.current = true;
    setStep(null);
    setNotice("hidden");
    try {
      await dismissNextStep(step.topic, toDateKey());
    } catch {
      moveFocus.current = document.activeElement === hiddenNote.current;
      setStep(step);
      setNotice("failed");
    } finally {
      saving.current = false;
    }
  };

  if (!step || quiet) {
    // sr-only is out of the flow, so it leaves no gap
    return notice === "hidden" ? <p ref={hiddenNote} tabIndex={-1} className="sr-only">Hidden for now.</p> : null;
  }

  const { title, line, link } = nextStepWords(step, unit);
  return (
    <section aria-labelledby="next-step-title" className="flex min-w-0 flex-col gap-1.5 rounded-2xl bg-muted px-5 pb-2 pt-[18px]">
      <h2 id="next-step-title" className="text-[13px] font-medium leading-[18px] tracking-normal text-muted-foreground md:text-[13px]">Worth a look</h2>
      <p className="break-words text-[17px] font-semibold leading-6 num">{title}</p>
      <p className="text-[15px] leading-[21px] text-muted-foreground num">{line}</p>
      <div className="flex flex-wrap gap-x-6">
        <Link to={link.to} className={`${ACTION} font-semibold text-primary`}>{link.label}</Link>
        <button ref={notNow} type="button" onClick={dismiss} className={`${ACTION} font-medium text-muted-foreground`}>Not now</button>
      </div>
      {notice === "failed" && <p role="status" className="pb-2 text-sm text-muted-foreground">Couldn't save that. You can try again.</p>}
    </section>
  );
}
