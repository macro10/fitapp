import { ShareIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

/** The main button to share the Invite Link. `invite`: what useInviteLink gives. `children`: its words. */
export default function ShareInvite({ invite: { url, status, reload, byHand, share }, children }) {
  if (status === "error") {
    return (
      <div role="alert" className="flex w-full flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 text-sm text-muted-foreground">Couldn't load your invite link.</span>
        <Button type="button" variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  }
  return (
    <>
      <Button type="button" className="h-auto min-h-[44px] w-full whitespace-normal" disabled={!url} onClick={share}>
        <ShareIcon className="mr-1 h-4 w-4" />
        {children}
      </Button>
      {byHand && url && (
        <div role="status" className="w-full text-left">
          <p className="mb-1 text-sm text-muted-foreground">Couldn't copy. Select the link and copy it.</p>
          <Input
            readOnly
            aria-label="Your invite link"
            value={url}
            onFocus={(e) => e.target.select()}
            className="text-sm text-muted-foreground"
          />
        </div>
      )}
    </>
  );
}
