import { useRef, useState } from "react";
import { getInviteLink } from "../api";
import { inviteUrl } from "../utils/inviteLink";
import { useToast } from "./use-toast";
import { useKeptData } from "./useKeptData";

const SHARE_TEXT = "Train with me on FitApp";

/**
 * The user's Invite Link. `share()` opens the phone's share sheet, or copies where there is none; iOS allows it
 * only right inside the tap, so the link is loaded before (`url`). `byHand`: copying failed, so show the link.
 */
export function useInviteLink() {
  const { toast } = useToast();
  const { data, status, reload, setData } = useKeptData("invite-link", getInviteLink);
  const url = data && inviteUrl(data.token);
  const [byHand, setByHand] = useState(false);
  const sharing = useRef(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setByHand(false);
      toast({ title: "Link copied" });
    } catch {
      setByHand(true);
    }
  };

  const share = async () => {
    if (!navigator.share) return copy();
    if (sharing.current) return undefined; // the sheet is still open
    sharing.current = true;
    try {
      await navigator.share({ text: SHARE_TEXT, url });
    } catch (err) {
      if (err?.name !== "AbortError") await copy(); // AbortError: the user closed the sheet
    } finally {
      sharing.current = false;
    }
    return undefined;
  };

  return { url, status, reload, setLink: setData, byHand, copy, share };
}
