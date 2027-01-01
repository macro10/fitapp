import { useRef } from "react";
import { Link } from "react-router-dom";
import { ChevronRightIcon, UsersIcon } from "lucide-react";
import { dismissCrewStart } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useSubmit } from "../../hooks/useSubmit";
import { cn } from "../../lib/utils";
import { CREW_PATH, crewRowText } from "../../utils/crew";
import { Button } from "../ui/button";
import { ProgressRing } from "../ui/progress-ring";

const ROW = "flex min-h-[60px] items-center border-t"; // flat, edge to edge as the posts
const LINK =
  "flex min-h-[59px] min-w-0 flex-1 items-center gap-3 px-4 py-2 active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const MARK = "h-[36px] w-[36px] shrink-0";

const PeopleMark = () => (
  <span className={`${MARK} flex items-center justify-center rounded-full bg-muted text-muted-foreground`}>
    <UsersIcon aria-hidden="true" className="h-[18px] w-[18px]" />
  </span>
);

// With something beside the link: that goes under the text (52px + its own 12px padding) when there is no room for both
const ROW_WITH_MORE = "flex-wrap pl-[52px]";
const LINK_WITH_MORE = "-ml-[52px] min-w-[min(100%,13rem)]";

/** `children`: what stands beside the link, in place of the chevron. */
function Row({ mark, title, titleClass = "truncate", line, children }) {
  return (
    <div className={cn(ROW, children && ROW_WITH_MORE)}>
      <Link to={CREW_PATH} className={cn(LINK, children && LINK_WITH_MORE)}>
        {mark}
        <span className="min-w-0 flex-1">
          <span className={`block text-[length:min(0.9375rem,6vw)] font-semibold leading-[1.34] ${titleClass}`}>{title}</span>
          {line && <>{" "}<span className="block text-[length:min(0.8125rem,5.5vw)] leading-[1.54] tabular-nums text-muted-foreground">{line}</span></>}
        </span>
        {!children && <ChevronRightIcon aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />}
      </Link>
      {children}
    </div>
  );
}

function CrewWeekRow({ crew: { name, week } }) {
  return (
    <Row
      mark={<ProgressRing done={week?.target ? week.trained_days : 0} target={week?.target || 1} data-testid="crew-ring" className={MARK} />}
      title={name}
      line={week && crewRowText(week)}
    />
  );
}

/** Join and "Not now" are on the crew page. */
function InvitedRow({ invitations: [{ crew, from }, ...others] }) {
  return (
    <Row
      mark={<PeopleMark />}
      title={`${from.username} invited you to ${crew.name}`}
      titleClass="line-clamp-2 break-words"
      line={others.length > 0 && `and ${others.length} more ${others.length === 1 ? "invitation" : "invitations"}`}
    />
  );
}

function StartRow({ onDismissed }) {
  const { toast } = useToast();
  const { saving, submit } = useSubmit();
  const dismiss = () => submit(async () => {
    try {
      await dismissCrewStart();
      onDismissed();
    } catch {
      toast({ title: "Couldn't save that. Try again." });
    }
  });
  return (
    <Row mark={<PeopleMark />} title="Start a crew" line="Train together with friends">
      <Button type="button" variant="ghost" className="mr-1 h-11 shrink-0 px-3 text-muted-foreground" disabled={saving} onClick={dismiss}>
        Not now
      </Button>
    </Row>
  );
}

/**
 * One slim row above the Feed: the Crew's week, an invitation to one, or starting one; often nothing. Each opens the
 * crew page. `crew`: what useCrew gives. `canStart`: the user has someone to start a Crew with, undefined until known.
 * `late`: the Feed is on screen, so a row that turns out not to be there leaves its space until the next visit.
 */
export default function CrewRow({ crew: { data, status, setData }, canStart, late }) {
  const section = useRef(null);
  const hadSpace = useRef(false);
  const keepsSpace = useRef(null); // decided when there turns out to be nothing

  const invitations = data?.invitations ?? [];
  const asksStart = data && !data.crew && invitations.length === 0 && data.suggest_start;
  let content = null;
  if (data && (data.crew || invitations.length > 0)) {
    content = (
      <>
        {invitations.length > 0 && <InvitedRow invitations={invitations} />}
        {data.crew && <CrewWeekRow crew={data.crew} />}
      </>
    );
  } else if (asksStart && canStart) {
    content = (
      <StartRow
        onDismissed={() => {
          setData((shown) => ({ ...shown, suggest_start: false }));
          section.current?.focus(); // "Not now" is gone after this
        }}
      />
    );
  }

  const waiting = !content && (status === "loading" || (asksStart && canStart === undefined));
  if (content || waiting) {
    hadSpace.current = waiting;
    keepsSpace.current = null;
  } else if (keepsSpace.current === null) {
    keepsSpace.current = !!late && hadSpace.current;
  }
  const space = waiting || (!content && keepsSpace.current);

  return (
    <section ref={section} tabIndex={-1} aria-label="Crew" className={`-mx-4 focus:outline-none ${content || space ? "mb-4" : ""}`}>
      {space ? <div aria-hidden="true" data-testid="crew-space" className="h-[60px]" /> : content}
    </section>
  );
}
