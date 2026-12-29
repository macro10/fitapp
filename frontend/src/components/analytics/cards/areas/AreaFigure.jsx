// The body map of the Areas card; both figures to pick from until the user has chosen one.
import { useRef, useState } from "react";
import { usePreferences } from "../../../../contexts/PreferencesContext";
import { cn } from "../../../../lib/utils";
import { GENDERS } from "../../../../utils/gender";
import { Button } from "../../../ui/button";
import { BodyFigure } from "../../charts/BodyMap";
import FlipBodyMap from "../../charts/FlipBodyMap";

function FigurePicker({ fills, onPick, saveFailed }) {
  return (
    <div role="group" aria-labelledby="pick-figure" className="space-y-2 px-3">
      <p id="pick-figure" className="text-center text-sm font-medium">Pick your figure</p>
      <div className="flex justify-center gap-2">
        {GENDERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => onPick(value)}
            className="flex min-w-0 max-w-[136px] flex-1 flex-col items-center gap-2 rounded-xl bg-muted/50 p-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BodyFigure gender={value} view="front" fills={fills} className="w-full" />
            {label}
          </button>
        ))}
      </div>
      {saveFailed && (
        <p role="alert" className="text-center text-sm text-muted-foreground">Couldn't save your figure. Tap it to try again.</p>
      )}
    </div>
  );
}

export default function AreaFigure({ fills, side, onPick, onSide }) {
  const { gender, setGender, loadFailed, reload } = usePreferences();
  const [saveFailed, setSaveFailed] = useState(false);
  const area = useRef(null);

  const pickFigure = async (value) => {
    setSaveFailed(false);
    area.current.focus(); // the tapped button makes way for the map
    setSaveFailed(!(await setGender(value)));
  };

  let content;
  if (gender) {
    content = <FlipBodyMap gender={gender} side={side} fills={fills} onPick={onPick} onSide={onSide} />;
  } else if (gender === null) {
    content = <FigurePicker fills={fills} onPick={pickFigure} saveFailed={saveFailed} />;
  } else if (loadFailed) {
    content = (
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 text-sm text-muted-foreground">
        <p>Couldn't load your figure.</p>
        <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else {
    content = <div className="h-[332px] animate-pulse rounded-xl bg-muted" />;
  }
  const besideRows = gender || (gender !== null && !loadFailed);
  return (
    <div
      ref={area}
      tabIndex={-1}
      role="group"
      aria-label="Your figure"
      className={cn("min-w-0 focus:outline-none", besideRows ? "flex-[1_1_7rem]" : "basis-full")}
    >
      {content}
    </div>
  );
}
