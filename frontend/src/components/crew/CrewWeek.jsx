import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { CREW_PATH, crewWeekDays, crewWeekWords, trainedText } from "../../utils/crew";
import { Card } from "../ui/card";
import { ProgressRing } from "../ui/progress-ring";
import { UserAvatar } from "../ui/user-avatar";

// In px, like the avatars: they leave the room to the names when the text is enlarged
const DAYS_CLASS = "grid shrink-0 grid-cols-[repeat(7,14px)] gap-[4px]";

const dotClass = (day) => [
  "h-[14px] w-[14px] rounded-full",
  day.active ? "bg-primary" : !day.isToday && "bg-muted/50 ring-1 ring-inset ring-border",
  day.isToday && "border-2 border-foreground",
].filter(Boolean).join(" ");

function MemberRow({ name, member, today }) {
  const days = crewWeekDays(member.trained_days, today);
  return (
    <li className="flex items-center gap-[12px]">
      <UserAvatar user={member.user} className="h-[32px] w-[32px] text-[12px]" />
      {/* With large text the dots go below the name */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-[3.75rem] truncate text-[0.9375rem] font-medium">{name}</span>
        <span className="sr-only">{trainedText(days)}</span>
        <span aria-hidden="true" className={`${DAYS_CLASS} ml-auto`}>
          {days.map((day) => <span key={day.name} className={dotClass(day)} />)}
        </span>
      </span>
    </li>
  );
}

/** All members' days together against the Crew's target; no ring in a week without one. */
function SharedWeek({ week }) {
  const { count, line, note } = crewWeekWords(week);
  return (
    <div className="flex items-center gap-[12px]">
      {week.target && (
        <ProgressRing done={week.trained_days} target={week.target} data-testid="crew-ring" className="h-[44px] w-[44px] shrink-0" />
      )}
      <div className="min-w-0">
        <p className="text-[1.0625rem] font-semibold leading-6 tabular-nums">{count}</p>
        {[line, note].filter(Boolean).map((text) => (
          <p key={text} className="text-sm text-muted-foreground">{text}</p>
        ))}
      </div>
    </div>
  );
}

/** The Crew's week: the shared target and which days everyone trained. The whole card opens the crew's page. */
export default function CrewWeek({ crew, today }) {
  return (
    <Card className="relative flex flex-col gap-4 rounded-2xl p-5 transition-colors hover:bg-muted/40">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">
          <Link
            to={CREW_PATH}
            className="focus-visible:outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {crew.name}
          </Link>
        </h2>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
      </div>
      {crew.week && <SharedWeek week={crew.week} />}
      <div className="flex flex-col gap-3">
        <div aria-hidden="true" className={`${DAYS_CLASS} self-end text-center text-[11px] text-muted-foreground`}>
          {crewWeekDays([], today).map((day) => (
            <span key={day.name} className={day.isToday ? "text-foreground" : ""}>{day.letter}</span>
          ))}
        </div>
        <ul aria-label="Days trained this week" className="flex flex-col gap-3">
          {crew.members.map((member, i) => (
            <MemberRow key={member.user.id} name={i === 0 ? "You" : member.user.username} member={member} today={today} />
          ))}
        </ul>
      </div>
      {crew.members.length === 1 && (
        <p className="text-sm text-muted-foreground">Invite friends to see their days next to yours.</p>
      )}
    </Card>
  );
}
