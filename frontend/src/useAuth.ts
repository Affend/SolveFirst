import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export interface AuthState {
  user: User | null; // null for a guest
  loading: boolean; // true until Supabase has read the stored session (or finished a sign-in)
}

/** The signed-in user. Updates on sign-in, sign-out and in other tabs. */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, loading: supabase !== null });

  useEffect(() => {
    if (supabase === null) return;
    // Fires at once with the current session (INITIAL_SESSION), then on every change.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ user: session?.user ?? null, loading: false });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return state;
}

/** A short label for the signed-in user: the first name from Google, else the email. */
export function displayName(user: User): string {
  const fullName: unknown = user.user_metadata?.full_name ?? user.user_metadata?.name;
  if (typeof fullName === "string" && fullName.trim()) return fullName.trim().split(/\s+/)[0];
  return user.email ?? "Account";
}
