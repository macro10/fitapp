import { useScreenState } from "../../contexts/NavigationContext";
import { StatTiles } from "../ui/stat-tiles";
import { LinkRow } from "../ui/link-card";
import { crewWeekWords } from "../../utils/crew";
import { gainText, trainedText } from "../../utils/feed";
import { besidesLead, leadWords, reachedTarget, recapDays, recapStats, recordGain } from "../../utils/recap";
import { PrRow, prRowProps } from "../ui/pr-row";
import MiniBodyMap from "../analytics/charts/MiniBodyMap";
import { Card } from "../ui/card";
import { ProgressRing } from "../ui/progress-ring";
import { WeekDays } from "../ui/week-days";


function Part({ title, children }) {
  return (
    <Card className="rounded-2xl p-5">
      <h2 className="mb-3 text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">{title}</h2>
      {children}
    </Card>
  );
}

function ExerciseRow({ id, name, value }) {
  return (
    <li>
      <LinkRow
        to={`/exercises/${id}`}
        className="-mx-2 px-2 py-1"
        afterRound="after:rounded-md"
        linkClassName="flex items-center justify-between gap-3 whitespace-normal font-normal"
        title={(
          <>
            <span className="min-w-0 break-words text-sm font-medium">{name}</span>
            <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{value}</span>
          </>
        )}
      />
    </li>
  );
}

/** The best thing of the week, the page's one headline. A record or a reached goal opens its exercise. */
function Lead({ lead, unit }) {
  const { title, line } = leadWords(lead, unit);
  const { record, goal } = lead;
  const gain = record && gainText(recordGain(record), unit);
  const exerciseId = (record ?? goal)?.exercise_id;
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="min-w-0 break-words text-3xl font-semibold tracking-tight">{title}</span>
        {gain && <span className="font-medium tabular-nums text-primary">{gain}</span>}
      </p>
      {line && (
        <LinkRow
          to={`/exercises/${exerciseId}`}
          className="-mx-2 -mb-2 px-2 py-0"
          afterRound="after:rounded-md"
          linkClassName="whitespace-normal break-words font-normal text-muted-foreground"
          title={line}
        />
      )}
    </div>
  );
}

/** The Crew's shared week, quietly. `crew`: { name, trained_days, target, streak, reached }. */
function CrewLine({ crew }) {
  const { count, line } = crewWeekWords({ ...crew, counts_you: true });
  return (
    <Card className="flex items-center gap-4 rounded-2xl px-5 py-4">
      <ProgressRing done={crew.trained_days} target={crew.target} className="h-[44px] w-[44px] shrink-0" />
      <div className="min-w-0">
        <h2 className="break-words text-sm font-medium tracking-normal md:text-sm">{crew.name}</h2>
        <p className="text-sm text-muted-foreground">{count}</p>
        {line && <p className="text-sm text-muted-foreground">{line}</p>}
      </div>
    </Card>
  );
}

const SHOWN_RECORDS = 5;

/** One week's recap under the page's title. Parts with nothing in them don't show. */
export default function RecapWeek({ recap, unit, gender }) {
  const { records, goals } = besidesLead(recap);
  const [allRecords, setAllRecords] = useScreenState("recap-records", false);
  const stats = recapStats(recap, unit);
  const muscles = trainedText(recap.trained_groups);
  return (
    <div className="flex flex-col gap-4">
      <Card className="rounded-2xl p-5">
        <Lead lead={recap.lead} unit={unit} />
        <div className="mt-5">
          <WeekDays days={recapDays(recap)} label="Days trained" />
        </div>
        {recap.streak && <p className="mt-3 text-sm text-muted-foreground">{recap.streak.current}-week streak</p>}
        {stats.length > 0 && (
          <StatTiles
            label="Week stats"
            items={stats.map(({ label, value, usual }) => ({ label, value, note: usual && `usually ${usual}` }))}
            className="mt-5"
          />
        )}
      </Card>
      {records.length > 0 && (
        <Part title="More records">
          <ul>
            {(allRecords ? records : records.slice(0, SHOWN_RECORDS)).map((record) => (
              <li key={`${record.exercise_id}-${record.kind}`}>
                <LinkRow
                  to={`/exercises/${record.exercise_id}`}
                  className="-mx-2 px-2 py-1.5"
                  afterRound="after:rounded-md"
                  linkClassName="whitespace-normal break-words text-sm font-medium"
                  title={record.exercise_name}
                >
                  <PrRow className="mt-0.5" {...prRowProps(record, unit)} />
                </LinkRow>
              </li>
            ))}
          </ul>
          {records.length > SHOWN_RECORDS && (
            // Same button as ui/show-all-list (that one wraps items in its own <li>s)
            <button
              type="button"
              aria-expanded={allRecords}
              onClick={() => setAllRecords((v) => !v)}
              className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-primary hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {allRecords ? "Show fewer" : `Show all ${records.length}`}
            </button>
          )}
        </Part>
      )}
      {goals.length > 0 && (
        <Part title={recap.lead.goal ? "More goals reached" : "Goals reached"}>
          <ul>
            {goals.map((goal) => (
              <ExerciseRow key={goal.id} id={goal.exercise_id} name={goal.exercise_name} value={reachedTarget(goal, unit)} />
            ))}
          </ul>
        </Part>
      )}
      {muscles && (
        <Part title="Muscles">
          <MiniBodyMap gender={gender} muscles={recap.trained_groups} className="mx-auto mb-3 h-auto w-full max-w-[177px]" />
          <p className="text-sm text-muted-foreground">{muscles}</p>
        </Part>
      )}
      {recap.crew && <CrewLine crew={recap.crew} />}
    </div>
  );
}
