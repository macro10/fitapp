// Route table of parents: where back goes from a screen opened with nothing of the app below it
// (a deep link, or iOS restoring the app without its history). Tabs and the auth screens have none.
const PARENTS = [
  [/^\/friends\/(manage|crew|people\/[^/]+|workouts\/[^/]+)$/, "/friends"],
  [/^\/analytics\/.+$/, "/analytics"],
  [/^\/goals(\/.*)?$/, "/analytics"],
  [/^\/workouts\/[^/]+(\/summary)?$/, "/"],
  [/^\/log\/([^/]+)\/(add|exercise\/[^/]+)$/, "/log/$1"], // a logger step: its workout
  [/^\/(exercises\/[^/]+|body-weight|log\/[^/]+|workout\/.+|templates(\/.*)?)$/, "/"],
];

// Old addresses that only redirect: the redirect replaces them, so a parent under them would be a dead back step
const REDIRECTS = ["/analytics/volume"];

export function parentOf(pathname) {
  if (REDIRECTS.includes(pathname)) return null;
  const hit = PARENTS.find(([pattern]) => pattern.test(pathname));
  return hit ? pathname.replace(hit[0], hit[1]) : null;
}
