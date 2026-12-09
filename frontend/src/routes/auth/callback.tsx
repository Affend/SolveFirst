import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useAuth } from "../../useAuth";
import "../../login.css";

/** Google sends the browser back here. The Supabase client swaps the code in the address for a
 *  session by itself; this screen waits for that, then opens the upload screen. */
export const Route = createFileRoute("/auth/callback")({ component: AuthCallbackPage });

function AuthCallbackPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  // Google or Supabase put the reason here when the sign-in fails or the user cancels it.
  const failure = new URLSearchParams(window.location.search).get("error_description");

  useEffect(() => {
    if (user) navigate({ to: "/upload", replace: true });
  }, [user, navigate]);

  const failed = failure !== null || (!loading && user === null);
  return (
    <div className="signin">
      <main className="si-form-panel">
        <div className="si-centered">
          <div className="si-form" role="status" aria-live="polite">
            {failed ? (
              <>
                <div className="si-heading">
                  <h1>Sign-in did not finish</h1>
                  <p>{failure ?? "Google did not send back a sign-in. Try again."}</p>
                </div>
                <Link to="/login" className="si-back">
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to sign in</span>
                </Link>
              </>
            ) : (
              <p className="si-pending">
                <LoaderCircle size={18} className="si-spinner" aria-hidden="true" />
                <span>Signing you in…</span>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
