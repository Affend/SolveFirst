import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { SampleDeck } from "../types";

interface SampleDeckLinkProps {
  deck: SampleDeck | undefined;
  className: string;
  children: ReactNode;
}

/** Opens a stored sample deck. Without one (server down, sample missing), opens the dashboard. */
export function SampleDeckLink({ deck, className, children }: SampleDeckLinkProps) {
  return deck ? (
    <Link className={className} to="/documents/$documentId" params={{ documentId: deck.document_id }}>
      {children}
    </Link>
  ) : (
    <Link className={className} to="/dashboard">
      {children}
    </Link>
  );
}
