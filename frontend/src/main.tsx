import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { routeTree } from "./routeTree.gen";
import "katex/dist/katex.min.css"; // fonts and layout for math rendered with KaTeX
import "lenis/dist/lenis.css"; // base styles that smooth scrolling (Lenis) needs
import "./index.css"; // Tailwind CSS: theme tokens and base rules for every screen

// The screens and their web addresses live in src/routes (file-based routing).
const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
