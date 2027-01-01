import { crewWeekDays, crewWeekWords, trainedText } from "../../utils/crew";
import { Card } from "../ui/card";
import { ProgressRing } from "../ui/progress-ring";
import { UserAvatar } from "../ui/user-avatar";
import { WeekDayLetters, WeekDays } from "../ui/week-days";

function MemberRow({ isYou, member, today }) {
  const days = crewWeekDays(member.trained_days, today);
  return (
    <li className="flex items-center gap-[12px]">
      <UserAvatar user={member.user} className="h-[32px] w-[32px] text-[12px]" />
      {/* With large text the dots go below the name */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-[3.75rem] text-[0.9375rem] font-medium">
          <bdi className="block truncate">{isYou ? "You" : member.user.username}</bdi>
        </span>
        <span className="sr-only">{trainedText(days)}</span>
        <WeekDays size="sm" days={days} className="ml-auto" />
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

/** The Crew's week on its page: the shared target and which days everyone trained. */
export default function CrewWeek({ crew, today }) {
  return (
    <Card className="rounded-2xl p-5">
      <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">This week</h2>
      <div className="mt-4 flex flex-col gap-4">
        {crew.week && <SharedWeek week={crew.week} />}
        <div className="flex flex-col gap-3">
          <WeekDayLetters days={crewWeekDays([], today)} className="self-end" />
          <ul aria-label="Days trained this week" className="flex flex-col gap-3">
            {crew.members.map((member, i) => (
              <MemberRow key={member.user.id} isYou={i === 0} member={member} today={today} />
            ))}
          </ul>
        </div>
        {crew.members.length === 1 && (
          <p className="text-sm text-muted-foreground">Invite friends to see their days next to yours.</p>
        )}
      </div>
    </Card>
  );
}
