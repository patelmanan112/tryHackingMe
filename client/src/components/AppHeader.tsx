import { FileCheck2 } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useBriefSession } from "../context/BriefSessionContext.js";

export function AppHeader() {
  const { provider, history, activeProjectId } = useBriefSession();
  const location = useLocation();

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

        <div className="hidden items-center gap-2 font-mono text-[12px] text-[#7B7266] sm:inline-flex">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              provider.isExternal ? "bg-[#1D4ED8]" : "bg-[#166534]"
            }`}
          />
          <span>{provider.name}</span>
        </div>
      </div>
    </header>
  );
}
