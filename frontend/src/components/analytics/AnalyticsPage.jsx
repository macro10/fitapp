import OverallProgressTab from "./tabs/OverallProgressTab";

export default function AnalyticsPage() {
  return (
    <div className="container mx-auto p-4 max-w-7xl">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Progress</h1>
        <p className="text-muted-foreground">Follow your workouts over time</p>
      </div>
      <OverallProgressTab />
    </div>
  );
}
