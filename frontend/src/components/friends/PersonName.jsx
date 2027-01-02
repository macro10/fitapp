import { Fragment } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";

/** A username; a long one may wrap after a sign ("maximiliana_|featherstone"), not only inside a word. */
export function Username({ name, className }) {
  const parts = name.length > 16 ? name.match(/[^._@+-]*[._@+-]+|[^._@+-]+/g) : [name];
  return <bdi className={className}>{parts.map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}</bdi>;
}

export const friendPath = (userId) => `/friends/people/${userId}`;

/**
 * A person's name; for a friend a link to their page. `area` (`after:` insets) stretches what can be tapped over
 * the avatar beside it. Above a card's own stretched link, never inside it.
 */
export function PersonName({ user, isFriend, area, className }) {
  if (!isFriend) return <Username name={user.username} className={className} />;
  return (
    <Link
      to={friendPath(user.id)}
      className={cn(
        "relative z-10 hover:underline focus-visible:outline-none after:absolute after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
        area,
        className
      )}
    >
      <Username name={user.username} />
    </Link>
  );
}

/** Around a friend's avatar beside their name: the same way in for a finger. The name is the link for everybody else. */
export function AvatarLink({ user, isFriend, children }) {
  if (!isFriend) return children;
  return (
    <Link to={friendPath(user.id)} tabIndex={-1} aria-hidden="true" className="relative z-10 after:absolute after:-inset-2">
      {children}
    </Link>
  );
}
