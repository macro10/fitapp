import { useState } from "react";
import { Bell } from "lucide-react";
import { usePush } from "../hooks/usePush";
import { useToast } from "../hooks/use-toast";
import { cn } from "../lib/utils";
import { isIOS } from "../utils/push";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";
import { RowGroup } from "./ui/grouped-rows";

const KINDS = [
  { kind: "comments", label: "Comments" },
  { kind: "requests", label: "Requests and invitations" },
  { kind: "reactions", label: "Reactions" },
];

function hintText(status, step) {
  if (step === "turningOn") return "Turning on…";
  if (step === "turningOff") return "Turning off…";
  if (status === "homeScreen") return "Add FitApp to your Home Screen first, then turn them on there.";
  if (status === "blocked") {
    return isIOS()
      ? "Blocked on this phone. Allow them in Settings > Notifications > FitApp."
      : "Blocked on this device. Allow notifications for FitApp in the settings of your phone or browser.";
  }
  if (status === "loadFailed") return "Couldn’t load this setting.";
  if (step === "failed") return "That didn’t work. Check your connection and try again.";
  return "";
}

/** "Notifications" in the profile sheet: the switch for this device and, when on, what to be told about. */
export default function NotificationSettings({ grouped = false }) {
  const { status, step, isBusy, settings, toggle, changeSetting, retry } = usePush();
  const { toast } = useToast();
  const [retried, setRetried] = useState(false); // then the row and its button stay while it loads again
  const isRetrying = retried && status === "loading";
  if ((status === "loading" && !isRetrying) || status === "unavailable") return null;

  const hint = hintText(status, step);
  const hasSwitch = ["off", "on", "blocked"].includes(status);

  const change = async (kind, label, isOn) => {
    const ok = await changeSetting(kind, isOn);
    if (!ok) toast({ title: `Couldn't save ${label.toLowerCase()}`, variant: "destructive" });
  };

  const body = (
    <div className={grouped ? "px-4 py-2" : "border-t py-2"}>
      <div className="flex min-h-[2rem] flex-wrap items-center justify-between gap-x-3">
        <label htmlFor="notifications-switch" className="flex min-w-0 max-w-full items-center gap-3 text-sm [overflow-wrap:anywhere]">
          <Bell className="h-4 w-4 text-muted-foreground" />
          Notifications
        </label>
        {hasSwitch && (
          <Switch
            id="notifications-switch"
            className="shrink-0"
            checked={isBusy ? step === "turningOn" : status === "on"}
            onCheckedChange={toggle}
            aria-busy={isBusy}
            aria-describedby="notifications-hint"
          />
        )}
        {(status === "loadFailed" || isRetrying) && (
          <Button variant="outline" className="h-11" aria-disabled={isRetrying} onClick={() => { setRetried(true); retry(); }}>
            Retry
          </Button>
        )}
      </div>
      <p id="notifications-hint" role="status" className={cn("pl-7 text-xs text-muted-foreground", hint && "pb-1 pt-1")}>
        {hint}
      </p>
      {status === "on" && !isBusy && (
        <div role="group" aria-label="Notify me about" className="pl-7">
          {KINDS.map(({ kind, label }) => (
            <div key={kind} className="flex min-h-[44px] items-center justify-between gap-3">
              <label htmlFor={`notify-${kind}`} className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {label}
              </label>
              <Switch className="shrink-0" id={`notify-${kind}`} checked={settings[kind]} onCheckedChange={(isOn) => change(kind, label, isOn)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return grouped ? <RowGroup label="Notifications">{body}</RowGroup> : body;
}
