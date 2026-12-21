import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { CREW_PATH, crewWeekDays, crewWeekWords, trainedText } from "../../utils/crew";
import { isOnCard } from "../../utils/crewChallenge";
import { Card } from "../ui/card";
import { ProgressRing } from "../ui/progress-ring";
import { UserAvatar } from "../ui/user-avatar";
import { PersonName } from "../friends/PersonName";
import { CardChallenge } from "./Challenge";
import { WeekDayLetters, WeekDays } from "../ui/week-days";

function MemberRow({ isYou, member, today }) {
  const days = crewWeekDays(member.trained_days, today);
  return (
    <li className="flex items-center gap-[12px]">
      <UserAvatar user={member.user} className="h-[32px] w-[32px] text-[12px]" />
      {/* With large text the dots go below the name */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-[3.75rem] text-[0.9375rem] font-medium">
          {isYou ? "You" : (
            <PersonName
              user={member.user} isFriend={member.is_friend}
              area="after:-inset-y-[10px] after:-left-[44px] after:right-0" className="block [&>bdi]:block [&>bdi]:truncate"
            />
          )}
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

/**
 * The Crew's week: the shared target, its challenge and which days everyone trained. The whole card opens the crew's
 * page. `challengeActions`: see useChallengeChange.
 */
export default function CrewWeek({ crew, today, challengeActions }) {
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
      {isOnCard(crew.challenge) && (
        <CardChallenge key={crew.challenge.id} challenge={crew.challenge} weekStartsOn={crew.week_starts_on} {...challengeActions} />
      )}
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
    </Card>
  );
}
