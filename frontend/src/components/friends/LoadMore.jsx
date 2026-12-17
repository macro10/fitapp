import { Button } from "../ui/button";

/** Under a paged list; `more` from useFeed. */
export default function LoadMore({ more: { next, loading, failed, load } }) {
  if (!next) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {failed && <p role="alert" className="text-sm text-muted-foreground">Couldn't load more. Try again.</p>}
      <Button variant="outline" className="h-11 min-w-[9rem]" disabled={loading} onClick={load}>
        {loading ? "Loading…" : "Load more"}
      </Button>
    </div>
  );
}
