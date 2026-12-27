// The app's last line of defence: a render error anywhere shows this calm screen instead of a blank page.
import { Component } from "react";
import { Button } from "./button";
import { reportError } from "../../utils/healthSignals";

export function AppErrorScreen() {
  return (
    <main role="alert" className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">Your saved workouts are safe. Reload to pick up where you were.</p>
      <Button variant="outline" className="mt-6 h-11 min-w-[44px] rounded-xl px-6" onClick={() => window.location.reload()}>Reload</Button>
    </main>
  );
}

export class AppErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    reportError({ kind: "render", error });
  }

  render() {
    return this.state.failed ? <AppErrorScreen /> : this.props.children;
  }
}
