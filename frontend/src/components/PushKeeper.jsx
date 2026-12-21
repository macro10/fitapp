import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { dropNotified } from "../utils/keptFriends";
import { closeNotifications, refreshPush, resumePush } from "../utils/push";
import { useNav } from "../contexts/NavigationContext";

/** Notifications while the app is open: closes the shown ones, goes where a tapped one leads, keeps this device known. */
export default function PushKeeper() {
  const { isAuthenticated, username } = useAuth();
  const nav = useNav();
  const { pathname } = useLocation();

  useEffect(() => {
    if (isAuthenticated) refreshPush(username).catch(() => {}); // the next start tries again
  }, [isAuthenticated, username]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const resume = () => {
      if (document.visibilityState === "visible") resumePush(username).catch(() => {});
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [isAuthenticated, username]);

  useEffect(() => {
    const closeShown = () => {
      if (document.visibilityState === "visible") closeNotifications().catch(() => {});
    };
    closeShown();
    document.addEventListener("visibilitychange", closeShown);
    return () => document.removeEventListener("visibilitychange", closeShown);
  }, []);

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return undefined;
    const onMessage = ({ data }) => {
      if (data?.type !== "open") return;
      if (data.url === pathname) dropNotified(); // there already: show what is new
      else nav.go(data.url); // sw.js has checked that it's a path of the app
    };
    worker.addEventListener("message", onMessage);
    return () => worker.removeEventListener("message", onMessage);
  }, [nav, pathname]);

  return null;
}
