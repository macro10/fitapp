import { cn } from "../../lib/utils";

/** Initials from a username: "noah" → "NO", "noah_b" / "noah.b" / "NoahB" → "NB". */
export function initials(username) {
  const parts = (username || "").split(/[\s._@+-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
  const name = parts[0];
  const caps = name.slice(1).match(/[A-Z]/);
  if (caps) return (name[0] + caps[0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

/** Initials avatar for the public user shape `{ id, username }`. `short`: one letter, for small ones that overlap. */
export function UserAvatar({ user, short, className }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary",
        className
      )}
    >
      {initials(user?.username).slice(0, short ? 1 : 2)}
    </div>
  );
}
