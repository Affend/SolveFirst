// Sign-in with Google through Supabase. Supabase only handles accounts: the slides, problems and
// steps still come from the SolveFirst backend, which reads the user from the access token.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Put both in frontend/.env.local (see .env.example). The publishable key is safe in a browser.
const SUPABASE_URL: string | undefined = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** null when sign-in is not set up: the app then works for guests only. */
export const supabase: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        // PKCE: Google sends back a one-time code, not the tokens themselves, in the address.
        // The client swaps the code for a session by itself when /auth/callback loads.
        auth: { flowType: "pkce" },
      })
    : null;

/** The signed-in user's access token for the backend, or null for a guest.
 *  getSession refreshes the token first when it has expired. */
export async function getAccessToken(): Promise<string | null> {
  if (supabase === null) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Send the browser to Google. It comes back to /auth/callback, which finishes the sign-in. */
export async function signInWithGoogle(): Promise<void> {
  if (supabase === null) throw new Error("Sign-in is not set up.");
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  if (error) throw error;
}

/** Sign out everywhere. If Supabase can't be reached, at least forget the session in this browser. */
export async function signOut(): Promise<void> {
  if (supabase === null) return;
  const { error } = await supabase.auth.signOut();
  if (error) await supabase.auth.signOut({ scope: "local" });
}
