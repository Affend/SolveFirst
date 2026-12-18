import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Layers, LogOut } from "lucide-react";
import { signInWithGoogle, signOut, supabase } from "../supabase";
import { displayName, useAuth } from "../useAuth";

/** The sign-in screen: Google through Supabase, or continue as a guest. */
export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const { user, loading } = useAuth();
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startGoogleSignIn() {
    setError(null);
    setRedirecting(true);
    try {
      await signInWithGoogle(); // the browser leaves for Google when this works
    } catch {
      setError("Could not start the sign-in with Google. Try again.");
      setRedirecting(false);
    }
  }

  return (
    <div className="relative z-0 flex min-h-screen overflow-x-clip bg-si-bg font-inter text-base text-si-text">
      <aside
        className={
          // Hidden on phones and tablets, shown from 900px.
          "hidden min-[900px]:flex flex-[0_0_min(398px,36.5%)] flex-col justify-between gap-8 " +
          "border-r border-r-si-border bg-[linear-gradient(225deg,#251a3d_0%,#14101f_100%)] px-9 py-[38px]"
        }
      >
        <Link
          to="/"
          className="si-focus flex items-center gap-2.5 self-start"
          aria-label="SolveFirst home"
        >
          <span className="grid size-[34px] place-items-center rounded-[9px] bg-si-primary text-si-text">
            <Layers size={19} aria-hidden="true" />
          </span>
          <span className="text-[21px] font-bold tracking-[-0.033em]">SolveFirst</span>
        </Link>
        <div className="flex flex-col items-start gap-[15px]">
          <p className="inline-flex items-center gap-2 rounded-[20px] border border-[#4a356b] bg-[#2e2146] px-2.5 py-[7px] font-plex text-[10px] font-medium tracking-[0.08em] text-si-accent">
            <BookOpen size={14} aria-hidden="true" />
            <span>LECTURE SLIDES → STUDY GUIDE</span>
          </p>
          <h2 className="text-[39px] leading-[1.11] font-bold tracking-[-0.044em] text-si-text">
            Learn from your slides, step by step
          </h2>
          <p className="text-[15px] leading-[1.55] text-si-muted">
            Work through examples from your lecture slides and check the source as you go.
          </p>
        </div>
        <p className="font-plex text-[11px] tracking-[0.08em] text-si-muted">
          FOUR HORSEMEN / STACK 2026
        </p>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-5 pt-6 pb-8 min-[900px]:px-[55px] min-[900px]:pt-8 min-[900px]:pb-[42px]">
        <Link
          to="/"
          className="si-focus inline-flex items-center gap-[7px] self-start text-[13px] font-[550] text-si-muted hover:text-si-text"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to SolveFirst</span>
        </Link>
        <div className="flex flex-1 items-center justify-center">
          {user ? (
            <div className="flex w-full max-w-[382px] flex-col gap-[21px]">
              <div className="flex flex-col gap-[7px]">
                <h1 className="text-[32px] leading-[1.2] font-bold tracking-[-0.036em]">
                  Welcome back, {displayName(user)}
                </h1>
                <p className="text-[14px] text-si-muted">You are signed in as {user.email}.</p>
              </div>
              <Link
                to="/dashboard"
                className="si-focus flex h-12 items-center justify-center gap-2 rounded-lg bg-si-primary text-[14px] font-[650] text-white hover:bg-si-primary-hover"
              >
                <span>Continue to SolveFirst</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <button
                type="button"
                className="si-focus flex cursor-pointer items-center justify-center gap-[7px] border-t border-t-[#2a2439] pt-[13px] text-[13px] font-semibold text-si-muted hover:text-si-text"
                onClick={() => void signOut()}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="flex w-full max-w-[382px] flex-col gap-[21px]">
              <div className="flex flex-col gap-[7px]">
                <h1 className="text-[32px] leading-[1.2] font-bold tracking-[-0.036em]">
                  Sign in to SolveFirst
                </h1>
                <p className="text-[14px] text-si-muted">Use your Google account to sign in.</p>
              </div>
              <button
                type="button"
                className={
                  "si-focus flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-[#dadce0] " +
                  "bg-white text-[14px] font-semibold text-[#1f1f1f] enabled:cursor-pointer " +
                  "enabled:hover:bg-[#f1f3f4] disabled:cursor-not-allowed disabled:opacity-90"
                }
                onClick={startGoogleSignIn}
                disabled={supabase === null || loading || redirecting}
                title={
                  supabase === null ? "Sign-in is not set up yet. Continue as a guest." : undefined
                }
              >
                <GoogleMark size={19} />
                <span>{redirecting ? "Opening Google…" : "Continue with Google"}</span>
              </button>
              {error && (
                <p className="text-[13px] text-si-error" role="alert">
                  {error}
                </p>
              )}
              <Link
                to="/dashboard"
                className="si-focus flex cursor-pointer items-center justify-center gap-[7px] border-t border-t-[#2a2439] pt-[13px] text-[13px] font-semibold text-si-muted hover:text-si-text"
              >
                <span>Continue as a guest</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <p className="-mt-3 text-center text-[12px] text-si-muted">
                Guest uploads are deleted after 7 days.
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** Lucide has no brand icons, so the Phosphor "google-logo" bold shape is drawn here. */
function GoogleMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
      <path d="M228,128a100,100,0,1,1-22.86-63.64,12,12,0,0,1-18.51,15.28A76,76,0,1,0,203.05,140H128a12,12,0,0,1,0-24h88A12,12,0,0,1,228,128Z" />
    </svg>
  );
}
