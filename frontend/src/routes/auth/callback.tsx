import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useAuth } from "../../useAuth";

/** Google sends the browser back here. The Supabase client swaps the code in the address for a
 *  session by itself; this screen waits for that, then opens the dashboard. */
export const Route = createFileRoute("/auth/callback")({ component: AuthCallbackPage });

function AuthCallbackPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  // Google or Supabase put the reason here when the sign-in fails or the user cancels it.
  const failure = new URLSearchParams(window.location.search).get("error_description");

  useEffect(() => {
    if (user) navigate({ to: "/dashboard", replace: true });
  }, [user, navigate]);

  const failed = failure !== null || (!loading && user === null);
  return (
    <div className="relative z-0 flex min-h-screen overflow-x-clip bg-si-bg font-inter text-base text-si-text">
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-5 pt-6 pb-8 min-[900px]:px-[55px] min-[900px]:pt-8 min-[900px]:pb-[42px]">
        <div className="flex flex-1 items-center justify-center">
          <div
            className="flex w-full max-w-[382px] flex-col gap-[21px]"
            role="status"
            aria-live="polite"
          >
            {failed ? (
              <>
                <div className="flex flex-col gap-[7px]">
                  <h1 className="text-[32px] leading-[1.2] font-bold tracking-[-0.036em]">
                    Sign-in did not finish
                  </h1>
                  <p className="text-[14px] text-si-muted">
                    {failure ?? "Google did not send back a sign-in. Try again."}
                  </p>
                </div>
                <Link
                  to="/login"
                  className="si-focus inline-flex items-center gap-[7px] self-start text-[13px] font-[550] text-si-muted hover:text-si-text"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to sign in</span>
                </Link>
              </>
            ) : (
              <p className="flex items-center justify-center gap-2.5 text-[15px] text-si-muted">
                <LoaderCircle
                  size={18}
                  className="animate-si-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>Signing you in…</span>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
