// Route table of parents: where back goes from a screen opened with nothing of the app below it
// (a deep link, or iOS restoring the app without its history). Tabs and the auth screens have none.
const PARENTS = [
  [/^\/friends\/(manage|crew|people\/[^/]+|workouts\/[^/]+)$/, "/friends"],
  [/^\/analytics\/.+$/, "/analytics"],
  [/^\/goals(\/.*)?$/, "/analytics"],
  [/^\/workouts\/[^/]+(\/summary)?$/, "/"],
  [/^\/(exercises\/[^/]+|body-weight|log\/[^/]+|workout\/.+|templates(\/.*)?)$/, "/"],
];

export function parentOf(pathname) {
  const hit = PARENTS.find(([pattern]) => pattern.test(pathname));
  return hit ? hit[1] : null;
}
