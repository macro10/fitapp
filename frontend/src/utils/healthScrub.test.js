import { scrub } from "./healthScrub";

// The samples of backend/health/tests.py (the server scrubs again before it stores anything)
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJlc2lnbmF0dXJl";
const R = "[redacted]";

test("the server's sample message and stack lose the JWT, the email and the invite token", () => {
  const message = scrub(`Failed ${JWT} for bob@example.com at /invite/Sup3rSecretTok`);
  const stack = scrub(`at f (/api/invite-link/Sup3rSecretTok/redeem/)\n${JWT}`);
  expect(message).toContain(`/invite/${R}`);
  expect(stack).toContain(`/api/invite-link/${R}/redeem/`);
  ["eyJ", "bob@example.com", "Sup3rSecretTok"].forEach((secret) => {
    expect(message).not.toContain(secret);
    expect(stack).not.toContain(secret);
  });
});

test("quoted text, token-like runs, emails, query strings and fragments never stay", () => {
  const leaks = {
    "Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON": "DOCTYPE",
    "No exercise named \"Bob's curl\" found": "Bob",
    "value \u2018secret words\u2019 rejected": "secret words",
    "name \u201cZed\u201d is taken": "Zed",
    "bad value 'bob": "bob",
    "template `weight 81.5` failed": "81.5",
    "bad value 'bob@example.com' for 12345 by zed": "bob@",
    "session a1b2c3d4e5f6g7h8i9j0 expired": "a1b2c3d4",
    "Authorization: Bearer abc123.def": "abc123",
    "GET https://fit.example/api/x/?today=2026-12-27&name=zed failed": "zed",
    "at f (https://fit.example/static/js/main.js#state=Zed9:1:2)": "Zed9",
    "mail zed.the-user+gym@mail.example.org bounced": "zed.the-user",
    // test_leaks_found_in_review_are_redacted
    "redeem failed for token Xk9_aB3dQ7-pLm2ZtR8vWn4Yc6HsJf0e": "Xk9_aB3d",
    "bad digest 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822c": "9f86d081",
    "at https://fit.example/auth#access_token=Sh0rtTok": "Sh0rtTok",
    "see /page?name=Visible1&x now": "Visible1",
    "GET /INVITE/TokUpper1 failed": "TokUpper1",
    "GET /invite//TokDouble1 failed": "TokDouble1",
    "mail john@localhost bounced": "john",
    "Unexpected token 'B', \"Bench with Jo\"... is not valid JSON": "Bench",
    "\u201ctyped text\u201d value must be a decimal number.": "typed",
    "name \u2018Mallory\u2019s own\u2019 is taken": "Mallory",
    "can't find 'hidden-word' here": "hidden-word",
    "Reverse for 'x' with arguments '('walter',)'": "walter",
    "open `private note` failed": "private",
    "unclosed \"Squat day": "Squat",
  };
  Object.entries(leaks).forEach(([text, secret]) => expect(scrub(text)).not.toContain(secret));
});

test("what helps stays as it is", () => {
  ["Cannot read properties of undefined", "can't load chunk 12", "Request failed with status code 500",
    "GET /invite/:token and /api/invite-link/reset/", "GET /api/workouts/:id/ answered 500"]
    .forEach((text) => expect(scrub(text)).toBe(text));
  expect(scrub("Authorization: Bearer abc.def")).toBe(`Authorization: ${R}`);
});

test("URLs in stack frames are cut down to their path", () => {
  expect(scrub("render@https://fit.example/static/js/main.3f2a1b9c.js:2:1234")).toBe("render@/static/js/main.3f2a1b9c.js:2:1234");
  expect(scrub("    at WorkoutCard (https://fit.example/static/js/main.3f2a1b9c.js:2:1234)"))
    .toBe("    at WorkoutCard (/static/js/main.3f2a1b9c.js:2:1234)");
  expect(scrub("at f (http://127.0.0.1:8071/workouts/12?x=1)")).toBe("at f (/workouts/12)");
});

test("anything that is not text becomes empty text", () => {
  expect(scrub(undefined)).toBe("");
  expect(scrub({ a: 1 })).toBe("");
});

const HARD = ["a-", "\"", "'a ", "\u201c", "\u2018", "a.", "a@", "a://", "`", " '"];

test("no text makes the scrub slow: 100 000 adversarial characters stay far from the seconds a quadratic pattern takes", () => {
  scrub("warm up");
  HARD.forEach((piece) => {
    const text = piece.repeat(100000 / piece.length);
    const started = performance.now();
    scrub(text);
    expect([piece, performance.now() - started < 1000]).toEqual([piece, true]);
  });
});

test("emails and quoted text with letters beyond ASCII are redacted whole", () => {
  expect(scrub("mail bób@example.com bounced")).toBe("mail [redacted] bounced");
  expect(scrub("mail зоя@почта.рф bounced")).toBe("mail [redacted] bounced");
  expect(scrub("got 'abc'é def' back")).toBe("got [redacted] back");
  expect(scrub("l\u2019été n'était pas là")).toBe("l\u2019été n'était pas là");
});

test("quoted text right after quoted text never stays", () => {
  expect(scrub("\"a\"'bob' rest")).toBe("[redacted] rest");
  expect(scrub("\"'ann' secret")).toBe("[redacted]");
  expect(scrub("one a@b.+carl@d two")).not.toContain("carl");
});
