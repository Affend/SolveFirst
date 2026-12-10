import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Layers, LogOut } from "lucide-react";
import { signInWithGoogle, signOut, supabase } from "../supabase";
import { displayName, useAuth } from "../useAuth";
import "../login.css";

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
    <div className="signin">
      <aside className="si-brand">
        <Link to="/" className="si-wordmark" aria-label="SolveFirst home">
          <span className="si-brand-tile">
            <Layers size={19} aria-hidden="true" />
          </span>
          <span className="si-product-name">SolveFirst</span>
        </Link>
        <div className="si-message">
          <p className="si-category">
            <BookOpen size={14} aria-hidden="true" />
            <span>LECTURE PDF → STUDY GUIDE</span>
          </p>
          <h2 className="si-headline">Learn from your slides, step by step</h2>
          <p className="si-description">
            Work through examples from your lecture slides and check the source as you go.
          </p>
        </div>
        <p className="si-credit">FOUR HORSEMEN / STACK 2026</p>
      </aside>
      <main className="si-form-panel">
        <Link to="/" className="si-back">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to SolveFirst</span>
        </Link>
        <div className="si-centered">
          {user ? (
            <div className="si-form">
              <div className="si-heading">
                <h1>Welcome back, {displayName(user)}</h1>
                <p>You are signed in as {user.email}.</p>
              </div>
              <Link to="/dashboard" className="si-primary">
                <span>Continue to SolveFirst</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <button type="button" className="si-guest" onClick={() => void signOut()}>
                <LogOut size={14} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="si-form">
              <div className="si-heading">
                <h1>Sign in to SolveFirst</h1>
                <p>Use your Google account to sign in.</p>
              </div>
              <button
                type="button"
                className="si-google"
                onClick={startGoogleSignIn}
                disabled={supabase === null || loading || redirecting}
                title={supabase === null ? "Sign-in is not set up yet. Continue as a guest." : undefined}
              >
                <GoogleMark size={19} />
                <span>{redirecting ? "Opening Google…" : "Continue with Google"}</span>
              </button>
              {error && (
                <p className="si-error" role="alert">
                  {error}
                </p>
              )}
              <Link to="/upload" className="si-guest">
                <span>Continue as a guest</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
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
