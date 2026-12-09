import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Layers } from "lucide-react";
import "../login.css";

/** The sign-in screen. Accounts are not built yet, so only the guest path works. */
export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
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
          <div className="si-form">
            <div className="si-heading">
              <h1>Sign in to SolveFirst</h1>
              <p>Use your Google account to sign in.</p>
            </div>
            <button
              type="button"
              className="si-google"
              disabled
              title="Accounts are not available yet. Continue as a guest."
            >
              <GoogleMark size={19} />
              <span>Continue with Google</span>
            </button>
            <Link to="/upload" className="si-guest">
              <span>Continue as a guest</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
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
