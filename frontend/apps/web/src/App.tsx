import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { ErrorBoundary, Spinner, ThemeProvider, ToastProvider, UiLockProvider } from "@systrol/ui";
import { queryClient } from "./query/queryClient";
import { AuthProvider } from "./auth";
import { RequireAnonymous, RequireAuth, RequireRole } from "./routes";
import { LoginPage } from "./pages/LoginPage";
import { AppShell, SessionExpiryWatcher } from "./layout";

const ChangePasswordPage = lazy(() =>
  import("./pages/ChangePasswordPage").then((m) => ({ default: m.ChangePasswordPage }))
);
const TimesheetsDashboardPage = lazy(() =>
  import("./pages/TimesheetsDashboardPage").then((m) => ({ default: m.TimesheetsDashboardPage }))
);
const ProjectsPage = lazy(() =>
  import("./pages/ProjectsPage").then((m) => ({ default: m.ProjectsPage }))
);
const ProjectDetailPage = lazy(() =>
  import("./pages/ProjectDetailPage").then((m) => ({ default: m.ProjectDetailPage }))
);
const EmployeesPage = lazy(() =>
  import("./pages/EmployeesPage").then((m) => ({ default: m.EmployeesPage }))
);
const LogsPage = lazy(() =>
  import("./pages/LogsPage").then((m) => ({ default: m.LogsPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);
const ComponentGallery = lazy(() =>
  import("./gallery").then((m) => ({ default: m.ComponentGallery }))
);

function RouteLoadingFallback() {
  return (
    <div
      data-testid="route-loading"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "60vh",
      }}
    >
      <Spinner size="lg" />
    </div>
  );
}

export function AppContent() {
  const location = useLocation();

  return (
    <>
      <SessionExpiryWatcher />
      <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route element={<RequireAnonymous />}>
              <Route path="/login" element={<LoginPage />} />
            </Route>

            <Route element={<RequireAuth />}>
              <Route path="/change-password" element={<ChangePasswordPage />} />
              <Route element={<AppShell />}>
                <Route path="/" element={<Navigate to="/timesheets" replace />} />
                <Route path="/timesheets" element={<TimesheetsDashboardPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:id" element={<ProjectDetailPage />} />
                <Route element={<RequireRole allowedRoles={["ADMIN", "SUPER"]} />}>
                  <Route path="/employees" element={<EmployeesPage />} />
                  <Route path="/audit" element={<LogsPage />} />
                  <Route path="/logs" element={<Navigate to="/audit" replace />} />
                </Route>
                <Route path="/gallery" element={<ComponentGallery />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <UiLockProvider>
            <AuthProvider>
              <BrowserRouter>
                <AppContent />
              </BrowserRouter>
            </AuthProvider>
          </UiLockProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
