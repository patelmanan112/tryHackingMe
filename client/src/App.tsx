import { MotionConfig, motion } from "framer-motion";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { AppHeader } from "./components/AppHeader.js";
import { BriefSessionProvider } from "./context/BriefSessionContext.js";
import { AuthPage } from "./pages/AuthPage.js";
import { BenchmarkPage } from "./pages/BenchmarkPage.js";
import { ClarifyPage } from "./pages/ClarifyPage.js";
import { EvidencePage } from "./pages/EvidencePage.js";
import { HistoryPage } from "./pages/HistoryPage.js";
import { IntakePage } from "./pages/IntakePage.js";
import { ProjectBriefPage } from "./pages/ProjectBriefPage.js";

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <motion.div
      key={location.pathname}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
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
          <Routes location={location}>
            <Route path="/client-answer" element={<ClarifyPage />} />
            <Route path="/client-answer/:projectId" element={<ClarifyPage />} />
            <Route path="/clarify" element={<ClarifyPage />} />
            <Route path="/clarify/:projectId" element={<ClarifyPage />} />
            <Route path="*" element={<ClarifyPage />} />
          </Routes>
        </main>
      </div>
    );
  }

  return (
    <BriefSessionProvider>
      <div className="min-h-screen">
        <AppHeader />
        <main className="mx-auto max-w-[1440px] px-6 py-8 sm:px-8">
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
