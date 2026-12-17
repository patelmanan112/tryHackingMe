import { KeyRound, LogIn, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useBriefSession } from "../context/BriefSessionContext.js";

type AuthMode = "login" | "register";

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const initialMode: AuthMode =
    location.pathname === "/register" || searchParams.get("mode") === "register"
      ? "register"
      : "login";

  const navigate = useNavigate();
  const { currentUser, registerUser, loginUser, loginDemoUser, logoutUser } = useBriefSession();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result =
        mode === "register"
          ? await registerUser({ name, email, password })
          : await loginUser({ email, password });

      if (!result.ok) {
        setError(result.error);
        return;
      }
      navigate("/");
    } finally {
      setSubmitting(false);
    }
  };

  if (currentUser) {
    return (
      <div className="mx-auto max-w-md py-8">
        <div className="paper-panel space-y-4 rounded-[16px] p-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/20 bg-[#F0FDF4] px-3 py-1 font-mono text-[11px] font-medium text-[#166534]">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Signed in · Data saved to your User ID</span>
          </div>
          <h1 className="font-serif text-[26px] leading-tight text-[#1F1B16]">
            {currentUser.name}
          </h1>
          <p className="text-[13px] text-[#5E554A]">{currentUser.email}</p>

          <div className="rounded-[10px] border border-[#1F1B16]/10 bg-[#F7F4EE] p-3.5">
            <p className="font-mono text-[11px] uppercase text-[#7B7266]">
              Unique User Storage ID
            </p>
            <p className="mt-1 font-mono text-[14px] font-medium text-[#1F1B16]">
              {currentUser.id}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              to="/"
              className="btn-primary inline-flex h-10 items-center rounded-[8px] px-4 text-[13px] font-medium"
            >
              Go to Brief Studio
            </Link>
            <button
              type="button"
              onClick={logoutUser}
              className="btn-secondary inline-flex h-10 items-center rounded-[8px] px-4 text-[13px] font-medium text-[#B91C1C]"
            >
              Log out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="paper-panel overflow-hidden rounded-[16px]">
        <div className="border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 p-5">
          <div className="flex items-center gap-2">
            <KeyRound size={17} className="text-[#1D4ED8]" aria-hidden="true" />
            <h1 className="text-[19px] font-medium text-[#1F1B16]">
              {mode === "login" ? "Log in to save briefs" : "Register for a unique User ID"}
            </h1>
          </div>
          <p className="mt-1 text-[13px] text-[#5E554A]">
            Each registered account gets a unique User ID so your briefs and scope
            diffs stay saved and isolated. Without logging in, your work is not
            stored.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-[10px] border border-[#1F1B16]/10 bg-[#F7F4EE] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-colors ${
                mode === "login"
                  ? "bg-white text-[#1F1B16] shadow-xs"
                  : "text-[#5E554A] hover:text-[#1F1B16]"
              }`}
            >
              <LogIn size={14} aria-hidden="true" />
              <span>Log in</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-colors ${
                mode === "register"
                  ? "bg-white text-[#1F1B16] shadow-xs"
                  : "text-[#5E554A] hover:text-[#1F1B16]"
              }`}
            >
              <UserPlus size={14} aria-hidden="true" />
              <span>Register</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 bg-[#FDFBF7] p-6">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-[13px] font-medium text-[#1F1B16]"
              >
                Full name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Manan Patel"
                className="mt-1.5 h-10 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 text-[14px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-[13px] font-medium text-[#1F1B16]"
            >
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 h-10 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 text-[14px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-[13px] font-medium text-[#1F1B16]"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="mt-1.5 h-10 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 text-[14px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[10px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary inline-flex h-10 w-full items-center justify-center rounded-[8px] px-4 text-[14px] font-medium disabled:opacity-50"
          >
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Create account & assign User ID"
                : "Log in"}
          </button>

          <div className="border-t border-[#1F1B16]/10 pt-3">
            <button
              type="button"
              onClick={() => {
                loginDemoUser();
                navigate("/");
              }}
              className="btn-secondary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border-[#1D4ED8]/30 bg-[#EFF6FF] px-4 text-[13px] font-medium text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>Instant Demo Login (For Judges &amp; Reviewers)</span>
            </button>
          </div>

          <p className="text-center text-[12px] text-[#7B7266]">
            Or{" "}
            <Link to="/" className="font-medium text-[#1D4ED8] hover:underline">
              continue as guest
            </Link>{" "}
            (temporary session only — data will not be stored).
          </p>
        </form>
      </div>
    </div>
  );
}
