import { MotionConfig, motion } from "framer-motion";
import { Suspense, lazy } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { AppHeader } from "./components/AppHeader.js";
import { BriefSessionProvider } from "./context/BriefSessionContext.js";

const AuthPage = lazy(() =>
  import("./pages/AuthPage.js").then((m) => ({ default: m.AuthPage }))
);
const BenchmarkPage = lazy(() =>
  import("./pages/BenchmarkPage.js").then((m) => ({ default: m.BenchmarkPage }))
);
const ClarifyPage = lazy(() =>
  import("./pages/ClarifyPage.js").then((m) => ({ default: m.ClarifyPage }))
);
const EvidencePage = lazy(() =>
  import("./pages/EvidencePage.js").then((m) => ({ default: m.EvidencePage }))
);
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage.js").then((m) => ({ default: m.HistoryPage }))
);
const IntakePage = lazy(() =>
  import("./pages/IntakePage.js").then((m) => ({ default: m.IntakePage }))
);
const ProjectBriefPage = lazy(() =>
  import("./pages/ProjectBriefPage.js").then((m) => ({
    default: m.ProjectBriefPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] items-center justify-center text-[13px] text-[#7B7266]"
    >
      Loading view…
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <motion.div
      key={location.pathname}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes location={location}>
          <Route path="/" element={<IntakePage />} />
          <Route path="/project/:projectId" element={<ProjectBriefPage />} />
          <Route path="/project/:projectId/evidence" element={<EvidencePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/clarify" element={<ClarifyPage />} />
          <Route path="/clarify/:projectId" element={<ClarifyPage />} />
          <Route path="/benchmark" element={<BenchmarkPage />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="/register" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </motion.div>
  );
}

function AppShell() {
  const location = useLocation();
  const isClientOnlyRoute =
    location.pathname.startsWith("/client-answer") ||
    location.pathname.startsWith("/clarify");

  // Isolated client route: client ONLY sees the answer & feedback portal without internal app chrome or navigation
  if (isClientOnlyRoute) {
    return (
      <div className="min-h-screen bg-[#F7F4EE]">
        <main className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes location={location}>
              <Route path="/client-answer" element={<ClarifyPage />} />
              <Route path="/client-answer/:projectId" element={<ClarifyPage />} />
              <Route path="/clarify" element={<ClarifyPage />} />
              <Route path="/clarify/:projectId" element={<ClarifyPage />} />
              <Route path="*" element={<ClarifyPage />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <BriefSessionProvider>
      <div className="min-h-screen">
        <AppHeader />
        <main className="mx-auto max-w-[1440px] overflow-x-clip px-4 py-6 sm:px-6 md:px-8 md:py-8">
          <AnimatedRoutes />
        </main>
      </div>
    </BriefSessionProvider>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
