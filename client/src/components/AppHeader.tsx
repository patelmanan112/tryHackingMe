import { AlertTriangle, FileCheck2, LogIn, LogOut, Sparkles, UserCheck, UserPlus } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useBriefSession } from "../context/BriefSessionContext.js";

export function AppHeader() {
  const { provider, history, activeProjectId, currentUser, loginDemoUser, logoutUser } =
    useBriefSession();
  const location = useLocation();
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
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 text-[#1F1B16]">
          <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#1F1B16] text-[#FDFBF7]">
            <FileCheck2 size={16} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <span className="text-[18px] font-medium leading-none tracking-[-0.01em]">
            BriefReady
          </span>
        </Link>

        <nav aria-label="Main navigation" className="flex items-center gap-1">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex h-9 items-center rounded-[8px] px-3 text-[14px] transition-colors duration-150 ${
                item.active
                  ? "bg-[#EFE9DF] font-medium text-[#1F1B16]"
                  : "font-normal text-[#5E554A] hover:bg-[#EFE9DF]/60 hover:text-[#1F1B16]"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 font-mono text-[12px] text-[#7B7266] lg:inline-flex">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                provider.isExternal ? "bg-[#1D4ED8]" : "bg-[#166534]"
              }`}
            />
            <span>{provider.name}</span>
          </div>

          {currentUser ? (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                title={`Signed in as ${currentUser.name} (${currentUser.email})`}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#166534]/25 bg-[#F0FDF4] px-2.5 text-[12px] font-medium text-[#166534]"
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
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium text-[#5E554A]"
              >
                <LogOut size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={loginDemoUser}
                title="Instant one-click Demo Reviewer login with preloaded sample project"
                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#1D4ED8]/30 bg-[#EFF6FF] px-2.5 text-[12px] font-medium text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE]"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>Demo user</span>
              </button>
              <Link
                to="/login"
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium"
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Log in</span>
              </Link>
              <Link
                to="/register"
                className="btn-primary inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium"
              >
                <UserPlus size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Register</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {showGuestBanner && (
        <div
          role="status"
          className="border-t border-[#B45309]/20 bg-[#FFFBEB] px-6 py-2 text-[12px] text-[#92400E] sm:px-8"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <AlertTriangle size={14} className="shrink-0 text-[#B45309]" aria-hidden="true" />
              <span>
                <strong>Not logged in:</strong> project data will{" "}
                <strong>not</strong> be stored and clears on reload. Log in or
                register to save briefs under your unique User ID.
              </span>
            </span>
            <span className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={loginDemoUser}
                className="rounded-[6px] border border-[#1D4ED8]/30 bg-white px-2 py-0.5 font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
              >
                1-Click Demo User
              </button>
              <Link
                to="/login"
                className="font-medium text-[#1D4ED8] underline underline-offset-2"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="font-medium text-[#1D4ED8] underline underline-offset-2"
              >
                Register free
              </Link>
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
