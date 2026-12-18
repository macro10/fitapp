import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { updatePushSettings } from "../api";
import { useAuth } from "../contexts/AuthContext";
import { getKept, setKept, subscribeKept } from "../utils/keptPages";
import { PUSH_KEY, deviceState, loadPush, turnOffPush, turnOnPush } from "../utils/push";

const keptPush = () => getKept(PUSH_KEY);

const keepSetting = (kind, isOn) =>
  setKept(PUSH_KEY, (push) => push && { ...push, settings: { ...push.settings, [kind]: isOn } });

/**
 * Notifications on this device.
 * status: 'loading' | 'loadFailed' | 'unavailable' | 'homeScreen' | 'blocked' | 'off' | 'on' (see deviceState)
 * step: null | 'turningOn' | 'turningOff' | 'failed'
 * changeSetting(kind, isOn) answers false if it couldn't be saved.
 */
export function usePush() {
  const { username } = useAuth();
  const push = useSyncExternalStore(subscribeKept, keptPush);
  const [device, setDevice] = useState(() => deviceState(username));
  const [loadFailed, setLoadFailed] = useState(false);
  const [step, setStep] = useState(null);
  const saving = useRef(new Set());

  const load = useCallback(() => {
    setLoadFailed(false);
    loadPush().catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    if (device !== "unsupported" && !keptPush()) load();
  }, [device, load]);

  // Allowed or blocked in the phone's settings meanwhile
  useEffect(() => {
    const look = () => setDevice(deviceState(username));
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [username]);

  const isBusy = step === "turningOn" || step === "turningOff";

  const toggle = async (isOn) => {
    if (isBusy) return;
    setStep(isOn ? "turningOn" : "turningOff");
    try {
      await (isOn ? turnOnPush(username, push.public_key) : turnOffPush());
      setStep(null);
    } catch {
      setStep("failed");
    }
    setDevice(deviceState(username));
  };

  const changeSetting = async (kind, isOn) => {
    if (saving.current.has(kind)) return true; // two at once could arrive in the wrong order
    saving.current.add(kind);
    keepSetting(kind, isOn);
    try {
      await updatePushSettings({ [kind]: isOn });
      return true;
    } catch {
      keepSetting(kind, !isOn);
      return false;
    } finally {
      saving.current.delete(kind);
    }
  };

  let status = device;
  if (device !== "unsupported" && !push) status = loadFailed ? "loadFailed" : "loading";
  else if (device === "unsupported" || !push.available) status = "unavailable";

  return { status, step, isBusy, settings: push?.settings, toggle, changeSetting, retry: load };
}
