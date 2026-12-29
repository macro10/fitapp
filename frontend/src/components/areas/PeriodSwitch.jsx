// 3M / 6M / 1Y under the hero's line: the range control of the exercise page.
import { PERIODS } from "../../utils/areaLifts";
import { ChoiceGroup } from "../ui/choice-group";

const OPTIONS = PERIODS.map(({ value, label, words }) => ({ value, label, ariaLabel: words }));

export function PeriodSwitch({ value, onChange }) {
  return (
    <ChoiceGroup label="Period" labelHidden tone="neutral" options={OPTIONS} value={value} onChange={onChange}
      className="mt-4" groupClassName="grid-cols-3" />
  );
}
