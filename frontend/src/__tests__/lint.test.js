// The navigation module owns history (back-nav spec): the lint rules keep it that way.
// Runs the ESLint CLI with the project config (Jest can't load the flowtype plugin in-process).
const path = require("path");
const { spawnSync } = require("child_process");

jest.setTimeout(180000);
const ROOT = path.resolve(__dirname, "../..");
const ESLINT_BIN = path.join(ROOT, "node_modules/.bin/eslint");
const OURS = ["no-restricted-imports", "no-restricted-syntax"];

const runEslint = (args, input) => {
  const out = spawnSync(ESLINT_BIN, [...args, "--format", "json"], { cwd: ROOT, input, encoding: "utf8" });
  if (!out.stdout) throw new Error(out.stderr || "eslint gave no output");
  return JSON.parse(out.stdout);
};

const errorsIn = (file, code) => {
  const [result] = runEslint(["--stdin", "--stdin-filename", path.join(ROOT, "src", file)], code);
  return result.messages.filter((m) => m.severity === 2 && OURS.includes(m.ruleId));
};

const navFixtures = {
  "useNavigate": 'import { useNavigate } from "react-router-dom";\nexport default function A() { useNavigate(); return null; }\n',
  "<Navigate>": 'import { Navigate } from "react-router-dom";\nexport default function A() { return <Navigate to="/" />; }\n',
  "window.history.back()": "export const leave = () => window.history.back();\n",
  "history.pushState": 'export const push = () => window.history.pushState(null, "", "/");\n',
};
const radixFixtures = {
  "a raw dialog": 'import * as Dialog from "@radix-ui/react-dialog";\nexport default Dialog;\n',
  "a raw popover": 'import * as Popover from "@radix-ui/react-popover";\nexport default Popover;\n',
  "a raw select": 'import * as Select from "@radix-ui/react-select";\nexport default Select;\n',
  "a raw alert dialog": 'import * as AlertDialog from "@radix-ui/react-alert-dialog";\nexport default AlertDialog;\n',
};
const fixtures = { ...navFixtures, ...radixFixtures };

test.each(Object.entries(fixtures))("%s in a page is an error", (_, code) => {
  expect(errorsIn("components/SomePage.jsx", code)).not.toHaveLength(0);
});

test("contexts/NavigationContext.jsx may use them", () => {
  for (const code of Object.values(fixtures)) expect(errorsIn("contexts/NavigationContext.jsx", code)).toEqual([]);
});

test.each(Object.entries(navFixtures))("%s in components/ui is still an error", (_, code) => {
  expect(errorsIn("components/ui/some-sheet.jsx", code)).not.toHaveLength(0);
});

test.each(Object.entries(radixFixtures))("%s in components/ui is allowed", (_, code) => {
  expect(errorsIn("components/ui/some-sheet.jsx", code)).toEqual([]);
});

test("the nav module's hooks are allowed everywhere", () => {
  const code = 'import { useNav } from "../contexts/NavigationContext";\nexport default function A() { useNav(); return null; }\n';
  expect(errorsIn("components/SomePage.jsx", code)).toEqual([]);
});

test("the app's own code has no lint errors", () => {
  const results = runEslint(["src", "--ext", ".js,.jsx"]);
  const errors = results.flatMap((r) => r.messages.filter((m) => m.severity === 2).map((m) => `${r.filePath}:${m.line} ${m.ruleId}`));
  expect(errors).toEqual([]);
});

// Three card kinds (ui-conventions rule 12): only LinkCard / LinkRow make a card tappable.
const cardFixtures = {
  "onClick on a Card": 'import { Card } from "./ui/card";\nexport default function A() { return <Card onClick={() => {}} />; }\n',
  "onClick on an InfoCard": 'import { InfoCard } from "./ui/card";\nexport default function A() { return <InfoCard onClick={() => {}} />; }\n',
  "a stretched link (after:inset-0)": 'import { Link } from "react-router-dom";\nexport default function A() { return <Link to="/" className="after:absolute after:inset-0">Go</Link>; }\n',
  "a stretched link (absolute inset-0) in cn()": 'import { Link } from "react-router-dom";\nimport { cn } from "../lib/utils";\nexport default function A() { return <Link to="/" className={cn("absolute inset-0 z-10")}>Go</Link>; }\n',
  "a stretched <a>": 'export default function A() { return <a href="/x" className="text-sm after:absolute after:inset-0">Go</a>; }\n',
};

test.each(Object.entries(cardFixtures))("%s in a page is an error", (_, code) => {
  expect(errorsIn("components/SomePage.jsx", code)).not.toHaveLength(0);
});

test.each(Object.entries(cardFixtures))("%s in components/ui is allowed", (_, code) => {
  expect(errorsIn("components/ui/link-card.jsx", code)).toEqual([]);
});

test("a link's enlarged tap area (after:-inset-2) and a full-cover input are not stretched links", () => {
  const code = 'import { Link } from "react-router-dom";\nexport default function A() { return <><Link to="/" className="relative after:absolute after:-inset-2">Noah</Link><input className="absolute inset-0 opacity-0" /></>; }\n';
  expect(errorsIn("components/SomePage.jsx", code)).toEqual([]);
});
