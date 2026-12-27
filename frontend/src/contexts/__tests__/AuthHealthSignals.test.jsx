import { act, render, screen } from "@testing-library/react";
import { AuthProvider, useAuth } from "../AuthContext";
import { configureHealthSignals, countScreen, flushScreens } from "../../utils/healthSignals";

jest.mock("../../utils/push", () => ({ endPushOnLogout: jest.fn() }));

const sentAs = [];
beforeEach(() => {
  sentAs.length = 0;
  localStorage.setItem("token", "token-a");
  configureHealthSignals({ enabled: true, send: (path, body) => sentAs.push([localStorage.getItem("token"), path, body]) });
});
afterEach(() => {
  configureHealthSignals();
  localStorage.clear();
});

function LogoutButton() {
  const { logout } = useAuth();
  return <button onClick={logout}>Log out</button>;
}

test("logout sends the leaving user's screen counts with their token; the next user never sends them", () => {
  render(<AuthProvider><LogoutButton /></AuthProvider>);
  countScreen("/analytics");
  act(() => screen.getByText("Log out").click());
  expect(localStorage.getItem("token")).toBeNull();
  localStorage.setItem("token", "token-b");
  countScreen("/");
  flushScreens();
  expect(sentAs).toEqual([
    ["token-a", "screens/", { views: [{ route: "/analytics", count: 1 }] }],
    ["token-b", "screens/", { views: [{ route: "/", count: 1 }] }],
  ]);
});
