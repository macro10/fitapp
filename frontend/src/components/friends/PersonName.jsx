import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";

export const friendPath = (userId) => `/friends/people/${userId}`;

/**
 * A person's name; for a friend a link to their page. `area` (`after:` insets) stretches what can be tapped over
 * the avatar beside it. Above a card's own stretched link, never inside it.
 */
export function PersonName({ user, isFriend, area, className }) {
  if (!isFriend) return <bdi className={className}>{user.username}</bdi>;
  return (
    <Link
      to={friendPath(user.id)}
      className={cn(
        "relative z-10 hover:underline focus-visible:outline-none after:absolute after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
        area,
        className
      )}
    >
      <bdi>{user.username}</bdi>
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
