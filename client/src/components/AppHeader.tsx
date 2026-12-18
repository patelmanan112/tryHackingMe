import { AlertTriangle, FileCheck2, LogIn, LogOut, Sparkles, UserCheck, UserPlus } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useBriefSession } from "../context/BriefSessionContext.js";
import { loadUserProjects } from "../utils/authStorage.js";

export function AppHeader() {
  const {
    provider,
    backendStatus,
    history,
    activeProjectId,
    currentUser,
    loginDemoUser,
    logoutUser,
  } = useBriefSession();
  const location = useLocation();
  const navigate = useNavigate();
  const showGuestBanner =
    !currentUser &&
    location.pathname !== "/login" &&
    location.pathname !== "/register" &&
    location.pathname !== "/clarify";

  const navItems = [
    { to: "/", label: "Intake", active: location.pathname === "/" },
    ...(activeProjectId
      ? [
          {
            to: `/project/${activeProjectId}`,
            label: "Active brief",
            active: location.pathname.startsWith("/project/"),
          },
        ]
      : []),
    {
      to: "/history",
      label: `History (${history.length})`,
      active: location.pathname === "/history",
    },
    {
      to: "/benchmark",
      label: "Benchmark",
      active: location.pathname === "/benchmark",
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#1F1B16]/[0.08] bg-[#F7F4EE]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 md:h-16 md:flex-nowrap md:gap-4 md:px-8 md:py-0">
        <Link to="/" className="order-1 flex shrink-0 items-center gap-2 text-[#1F1B16] sm:gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#1F1B16] text-[#FDFBF7]">
            <FileCheck2 size={16} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <span className="text-[17px] font-medium leading-none tracking-[-0.01em] sm:text-[18px]">
            BriefReady
          </span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="order-3 flex w-full flex-wrap items-center gap-1 border-t border-[#1F1B16]/[0.06] pt-2 md:order-2 md:w-auto md:flex-nowrap md:border-t-0 md:pt-0"
        >
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-[8px] px-2.5 text-[13px] transition-colors duration-150 md:h-9 md:px-3 md:text-[14px] ${
                item.active
                  ? "bg-[#EFE9DF] font-medium text-[#1F1B16]"
                  : "font-normal text-[#5E554A] hover:bg-[#EFE9DF]/60 hover:text-[#1F1B16]"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:gap-2 md:order-3">
          <div className="hidden items-center gap-2 whitespace-nowrap font-mono text-[12px] text-[#7B7266] xl:inline-flex">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                provider.isExternal ? "bg-[#1D4ED8]" : "bg-[#166534]"
              }`}
            />
            <span>{provider.name}</span>
          </div>

          {currentUser ? (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                to="/login"
                title={`Signed in as ${currentUser.name} (${currentUser.email})`}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#166534]/25 bg-[#F0FDF4] px-2 text-[11px] font-medium text-[#166534] sm:px-2.5 sm:text-[12px]"
              >
                <UserCheck size={14} aria-hidden="true" />
                <span className="hidden sm:inline">{currentUser.name}</span>
                <span className="font-mono text-[11px] opacity-85">
                  {currentUser.id}
                </span>
              </Link>
              <button
                type="button"
                onClick={logoutUser}
                title="Log out"
                className="btn-secondary inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2 text-[11px] font-medium text-[#5E554A] sm:px-2.5 sm:text-[12px]"
              >
                <LogOut size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const demoUser = loginDemoUser();
                  if (location.pathname.startsWith("/project/")) {
                    const demoProjects = loadUserProjects(demoUser.id);
                    if (demoProjects[0]?.id) {
                      navigate(`/project/${demoProjects[0].id}`, { replace: true });
                    } else {
                      navigate("/history", { replace: true });
                    }
                  }
                }}
                title="Instant one-click Demo Account with preloaded sample project"
                className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#1D4ED8]/30 bg-[#EFF6FF] px-2 text-[11px] font-medium text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE] sm:px-2.5 sm:text-[12px]"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>Demo</span>
                <span className="hidden sm:inline">account</span>
              </button>
              <Link
                to="/login"
                className="btn-secondary inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2 text-[11px] font-medium sm:px-2.5 sm:text-[12px]"
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Log in</span>
              </Link>
              <Link
                to="/register"
                aria-label="Register"
                className="btn-primary inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2 text-[11px] font-medium sm:px-2.5 sm:text-[12px]"
              >
                <UserPlus size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Register</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {backendStatus === "waking" && (
        <div
          role="status"
          aria-live="polite"
          className="border-t border-[#1D4ED8]/20 bg-[#EFF6FF] px-4 py-1.5 text-[12px] text-[#1D4ED8] sm:px-8"
        >
          <div className="mx-auto max-w-[1440px]">
            Waking Render API server from sleep (initial free-tier startup typically takes 25–50 seconds)...
          </div>
        </div>
      )}

      {showGuestBanner && (
        <div
          role="status"
          className="border-t border-[#B45309]/20 bg-[#FFFBEB] px-4 py-2 text-[12px] text-[#92400E] sm:px-8"
        >
          <div className="mx-auto flex max-w-[1440px] items-center gap-1.5">
            <AlertTriangle size={14} className="shrink-0 text-[#B45309]" aria-hidden="true" />
            <span>
              <strong>Not logged in:</strong> project data will{" "}
              <strong>not</strong> be stored and clears on reload. Log in,
              register, or click <strong>Demo account</strong> above to save briefs
              under a unique User ID.
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
