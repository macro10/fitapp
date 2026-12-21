import { useEffect, useState, useSyncExternalStore } from "react";
import { Copy } from "lucide-react";
import { Row } from "./ui/grouped-rows";
import { APP_VERSION, isNavTraceOn, navTraceCount, navTraceText, subscribeNavTrace, tapVersionLine } from "../utils/navTrace";

const useNavTraceOn = () => useSyncExternalStore(subscribeNavTrace, isNavTraceOn);
const useNavTraceCount = () => useSyncExternalStore(subscribeNavTrace, navTraceCount);

/** While the nav trace is on: a "Copy trace" row and a quiet event count, right under the version line. */
function TraceCopy() {
  const count = useNavTraceCount();
  const [note, setNote] = useState(null);
  useEffect(() => {
    if (!note) return undefined;
    const id = setTimeout(() => setNote(null), 2000);
    return () => clearTimeout(id);
  }, [note]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(navTraceText());
      setNote("Copied");
    } catch {
      setNote("Couldn't copy");
    }
  };
  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border bg-card">
        <Row icon={Copy} label="Copy trace" value={note} chevron={false} onClick={copy} />
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Trace on · {count} {count === 1 ? "event" : "events"}
      </p>
      <span className="sr-only" aria-live="polite">{note || ""}</span>
    </div>
  );
}

/** The Profile sheet's quiet last line. Seven taps turn the hidden nav trace on or off. */
export function VersionLine() {
  const on = useNavTraceOn();
  return (
    <>
      <button
        type="button"
        onClick={() => tapVersionLine()}
        className="mt-4 flex min-h-[44px] w-full items-center justify-center text-xs text-muted-foreground"
      >
        Version {APP_VERSION}
      </button>
      {on && <TraceCopy />}
    </>
  );
}
