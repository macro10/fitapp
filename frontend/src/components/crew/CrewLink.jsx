import { useCrew } from "../../hooks/useCrew";
import { CREW_PATH } from "../../utils/crew";
import { LinkRow } from "../ui/link-card";

/** Row on Manage friends to the crew's page; the way to start one after "Not now". */
export default function CrewLink() {
  const { data } = useCrew();
  const label = !data ? "Crew" : data.crew ? data.crew.name : "Start a crew";
  return (
    <LinkRow
      to={CREW_PATH}
      title={label}
      className="mb-6 rounded-xl border bg-card px-3 py-2"
      linkClassName="font-medium"
      afterRound="after:rounded-xl"
    />
  );
}
