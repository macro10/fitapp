import { forwardRef, useState } from "react";

function Content({ late, children }) {
  const [calm] = useState(late); // how it came, not what happened since
  return (
    // The padding keeps the cards' shadow from being cut off
    <div className={`-mx-2 flex min-h-0 flex-col gap-3 overflow-hidden px-2 pb-4 ${calm ? "duration-300 animate-in fade-in-0 motion-reduce:animate-none" : ""}`}>
      {children}
    </div>
  );
}

/**
 * A place for cards above the Feed, often empty. It can take the focus when a card in it goes away.
 * `late`: the Feed is already showing, so cards coming now open calmly. `held`: other cards
 * are still awaited, so nothing shows yet. `loading`: what to say meanwhile, if anything.
 */
export const AboveFeed = forwardRef(({ label, loading, held, late, children }, ref) => (
  <section
    ref={ref}
    tabIndex={-1}
    aria-label={label}
    className={`grid focus:outline-none ${late ? "transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none" : ""} ${children && !held ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
  >
    {loading && <span role="status" className="sr-only">{loading}</span>}
    {children && !held && <Content late={late}>{children}</Content>}
  </section>
));
AboveFeed.displayName = "AboveFeed";
