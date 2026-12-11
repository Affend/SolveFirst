import { createRootRoute, Outlet } from "@tanstack/react-router";
import { ReactLenis } from "lenis/react";
import { NotFound } from "../components/NotFound";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
});

function RootLayout() {
  return (
    <>
      {/* Smooth scrolling for the whole page. anchors: in-page links (#how-it-works) glide too,
          stopping at the html's scroll-padding-top. Lenis honors prefers-reduced-motion. */}
      <ReactLenis root options={{ anchors: true }} />
      <Outlet />
    </>
  );
}
