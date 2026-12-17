import { useSyncExternalStore } from "react";
import { getFriends } from "../api";
import { FRIENDS_KEY, REQUEST_COUNT_KEY } from "../utils/keptFriends";
import { getKept, subscribeKept } from "../utils/keptPages";
import { useKeptData } from "./useKeptData";

/**
 * Incoming Friend Requests, asked for only when the Friends tab badge counted some. `status` is "loading" while
 * the badge is first asked too. `remove(id)`: an answered one goes at once, then the list is loaded again.
 */
export function useFriendRequests() {
  const count = useSyncExternalStore(subscribeKept, () => getKept(REQUEST_COUNT_KEY));
  const { data, status, reload, setData } = useKeptData(FRIENDS_KEY, getFriends, { when: count ?? 0 });

  const remove = (id) => {
    setData((shown) => shown && { ...shown, incoming: shown.incoming.filter((r) => r.id !== id) });
    reload();
  };

  if (count === null) return { requests: [], status: "loading", reload, remove };
  if (!count) return { requests: [], status: "ready", reload, remove };
  return { requests: data?.incoming ?? [], status, reload, remove };
}
