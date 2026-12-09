// Body weight quick-add wheels (whole + tenths), shared by the Body weight page and the logger's
// weigh-in card. A typed value outside the wheel range shows clamped.
import { WheelPicker, WheelPickerWrapper } from "./ui/wheel-picker";
import { roundWeight } from "../utils/weight";
import { WHEEL_RANGE, wheelParts } from "../utils/bodyWeight";

/** A weight as the readout shows it: always one decimal ("195.0"). */
export const toReadout = (n) => Number(n).toFixed(1);

const WHEEL_ITEM_HEIGHT = 40; // same as the logger's wheels

const wholeOptions = Object.fromEntries(
  Object.entries(WHEEL_RANGE).map(([unit, { min, max }]) => [
    unit,
    Array.from({ length: max - min + 1 }, (_, i) => ({ label: String(min + i), value: String(min + i) })),
  ])
);
const tenthOptions = Array.from({ length: 10 }, (_, i) => ({ label: `.${i}`, value: String(i) }));

export function BodyWeightWheels({ weight, unit, onChange }) {
  const { whole, tenth } = wheelParts(weight, unit);
  return (
    <div className="rounded-lg border bg-background" data-testid="bw-wheels">
      <WheelPickerWrapper className="w-full border-0 bg-transparent">
        <WheelPicker
          options={wholeOptions[unit] ?? wholeOptions.lb}
          value={String(whole)}
          onValueChange={(v) => onChange(roundWeight(Number(v) + tenth / 10))}
          infinite={false}
          optionItemHeight={WHEEL_ITEM_HEIGHT}
        />
        <WheelPicker
          options={tenthOptions}
          value={String(tenth)}
          onValueChange={(v) => onChange(roundWeight(whole + Number(v) / 10))}
          infinite
          optionItemHeight={WHEEL_ITEM_HEIGHT}
        />
      </WheelPickerWrapper>
    </div>
  );
}
