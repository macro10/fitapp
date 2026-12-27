import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import WorkoutListPage from "./components/WorkoutListPage";
import WorkoutLoggerPage from "./components/workoutLogger/WorkoutLoggerPage";
import AuthPage from "./components/AuthPage";
import Layout from "./components/Layout";
import AnalyticsPage from "./components/analytics/AnalyticsPage";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { PreferencesProvider } from "./contexts/PreferencesContext";
import { WorkoutProvider } from "./contexts/WorkoutContext";
import { ExerciseProvider } from "./contexts/ExerciseContext";
import ExerciseSelectorPage from "./components/workoutLogger/ExerciseSelectorPage";
import WorkoutDetailPage from "./components/WorkoutDetailPage";
import BodyWeightPage from "./components/BodyWeightPage";
import FinishSummaryPage from "./components/workoutLogger/FinishSummaryPage";
import ExerciseDetailPage from "./components/exercises/ExerciseDetailPage";
import AreaPage from "./components/areas/AreaPage";
import SetGoalPage from "./components/goals/SetGoalPage";
import ReachedGoalsPage from "./components/goals/ReachedGoalsPage";
import RecapPage from "./components/recap/RecapPage";
import RecapsPage from "./components/recap/RecapsPage";
import CrewPage from "./components/crew/CrewPage";
import FriendsPage from "./components/friends/FriendsPage";
import FeedPage from "./components/friends/FeedPage";
import InviteRedeemPage from "./components/friends/InviteRedeemPage";
import FriendPage from "./components/friends/FriendPage";
import FriendWorkoutPage from "./components/friends/FriendWorkoutPage";
import { NavigationProvider, Redirect } from "./contexts/NavigationContext";
import PushKeeper from "./components/PushKeeper";
import LeaveSummary from "./components/LeaveSummary";
import { Toaster } from "./components/ui/toaster";
import { lazy, Suspense } from "react";
import { AppErrorBoundary } from "./components/ui/app-error";

// Dev-only component gallery: outside production, or with localStorage devGallery = "1" (UI atlas).
const ComponentGallery = lazy(() => import("./components/dev/ComponentGallery"));
const devGalleryOn = () => process.env.NODE_ENV !== "production" || localStorage.getItem("devGallery") === "1";

// Dev-only crash hook (UI atlas): with the dev gallery switch on and localStorage devCrash = "1", this page load fails
// while rendering, so the error screen can be seen. The key is removed at once: Reload brings the app back.
const devCrashOn = devGalleryOn() && localStorage.getItem("devCrash") === "1";
if (devCrashOn) localStorage.removeItem("devCrash");
function DevCrash() {
  if (devCrashOn) throw new Error("dev crash");
  return null;
}

function RequireAuth({ children }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Redirect to="/auth" />;
  }
  return children;
}

/** Deep links get their parent below them only for a signed-in user. */
function Navigation({ children }) {
  const { isAuthenticated } = useAuth();
  return <NavigationProvider seed={isAuthenticated}>{children}</NavigationProvider>;
}

function App() {
  return (
   <AppErrorBoundary>
    <DevCrash />
    <AuthProvider>
     <PreferencesProvider>
      <WorkoutProvider>
        <ExerciseProvider>
          <Router>
           <Navigation>
            <Routes>
              <Route
                path="/"
                element={
                  <RequireAuth>
                    <Layout />
                  </RequireAuth>
                }
              >
                <Route index element={<WorkoutListPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="friends" element={<FeedPage />} />
              </Route>
              <Route
                path="/friends/manage"
                element={
                  <RequireAuth>
                    <FriendsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/friends/crew"
                element={
                  <RequireAuth>
                    <CrewPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/friends/people/:id"
                element={
                  <RequireAuth>
                    <FriendPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/friends/workouts/:id"
                element={
                  <RequireAuth>
                    <FriendWorkoutPage />
                  </RequireAuth>
                }
              />

              <Route path="/auth" element={<AuthPage />} />
              {/* handles logged-out itself: keeps the token through login / register */}
              <Route path="/invite/:token" element={<InviteRedeemPage />} />
              
              <Route path="/log" element={<Redirect to="/" />} />
              <Route
                path="/log/:draftId"
                element={
                  <RequireAuth>
                    <WorkoutLoggerPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/log/:draftId/add"
                element={
                  <RequireAuth>
                    <ExerciseSelectorPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/log/:draftId/exercise/:itemKey"
                element={
                  <RequireAuth>
                    <WorkoutLoggerPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/body-weight"
                element={
                  <RequireAuth>
                    <BodyWeightPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/workouts/:id"
                element={
                  <RequireAuth>
                    <WorkoutDetailPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/workouts/:id/summary"
                element={
                  <RequireAuth>
                    <FinishSummaryPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/exercises/:id"
                element={
                  <RequireAuth>
                    <ExerciseDetailPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/areas/:group"
                element={
                  <RequireAuth>
                    <AreaPage />
                  </RequireAuth>
                }
              />
              <Route path="/analytics/volume" element={<Redirect to="/analytics" />} />
              <Route
                path="/goals/new"
                element={
                  <RequireAuth>
                    <SetGoalPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/goals/reached"
                element={
                  <RequireAuth>
                    <ReachedGoalsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/recap"
                element={
                  <RequireAuth>
                    <RecapsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/recap/:monday"
                element={
                  <RequireAuth>
                    <RecapPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/goals/:id"
                element={
                  <RequireAuth>
                    <SetGoalPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/workout/exercise-selector"
                element={
                  <RequireAuth>
                    <ExerciseSelectorPage />
                  </RequireAuth>
                }
              />
              {devGalleryOn() && (
                <Route
                  path="/dev/components"
                  element={
                    <RequireAuth>
                      <Suspense fallback={null}>
                        <ComponentGallery />
                      </Suspense>
                    </RequireAuth>
                  }
                />
              )}
            </Routes>
            <LeaveSummary />
            <PushKeeper />
           </Navigation>
          </Router>
          <Toaster />
        </ExerciseProvider>
      </WorkoutProvider>
     </PreferencesProvider>
    </AuthProvider>
   </AppErrorBoundary>
  );
}

export default App;