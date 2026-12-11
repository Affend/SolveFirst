import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  ChevronsUpDown,
  Files,
  Layers,
  LayoutDashboard,
  LibraryBig,
  LogIn,
  LogOut,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";
import { signOut } from "../supabase";
import { fullName, useAuth } from "../useAuth";
import { monoLabelMuted } from "./workspace-ui";

export type WorkspacePage = "dashboard" | "study-guides" | "sample-decks";

interface WorkspaceLayoutProps {
  current: WorkspacePage; // highlighted in the sidebar
  title: string; // the last breadcrumb
  wide?: boolean; // use the whole width (the worked solution); the other screens center a 1400px column
  // Breadcrumbs between "Workspace" and the title, usually links. Hidden on phones: no room.
  crumbs?: { key: string; node: ReactNode }[];
  children: ReactNode;
}

/** The page title and a short line under it, at the top of every workspace screen. */
export function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[30px] leading-[1.2] font-bold tracking-[-0.036em] min-[900px]:text-[38px] min-[1200px]:text-[42px]">
        {title}
      </h1>
      <p className="text-[14px] text-db-muted min-[900px]:text-[16px]">{children}</p>
    </div>
  );
}

/** The sidebar, breadcrumb and page frame shared by the workspace screens. */
export function WorkspaceLayout({ current, title, wide = false, crumbs = [], children }: WorkspaceLayoutProps) {
  // The breadcrumb and the page content share one column, so their left edges line up.
  const column = cn("mx-auto w-full", wide ? "max-w-none" : "max-w-[1400px]");
  return (
    // --db-gutter is the side padding. Phones: a top bar. From 900px: a fixed column on the left.
    <div
      data-workspace
      className="relative z-0 min-h-screen overflow-x-clip bg-db-bg font-inter text-[16px] leading-normal text-db-text [--db-gutter:20px] min-[900px]:flex min-[900px]:[--db-gutter:36px] min-[1200px]:[--db-gutter:48px]"
    >
      <WorkspaceSidebar current={current} />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky: the breadcrumb stays in view while the page scrolls. SlidePanel's top offset assumes its 66px height. */}
        <header className="sticky top-0 z-10 flex min-h-[52px] items-center border-b border-db-border bg-db-bg px-(--db-gutter) min-[900px]:min-h-[66px]">
          <nav className={cn(column, "flex min-w-0 items-center gap-2.5 text-[13px] text-db-muted")} aria-label="Breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={14} aria-hidden="true" className="flex-none" />
            {crumbs.map((crumb) => (
              <span key={crumb.key} className="hidden min-w-0 items-center gap-2.5 min-[720px]:flex">
                <span className="min-w-0 truncate">{crumb.node}</span>
                <ChevronRight size={14} aria-hidden="true" className="flex-none" />
              </span>
            ))}
            <span className="truncate font-semibold text-db-text" aria-current="page">
              {title}
            </span>
          </nav>
        </header>
        <main
          className={cn(
            "flex-1 px-(--db-gutter) pt-6 pb-8",
            wide ? "min-[900px]:pt-[31px] min-[900px]:pb-7" : "min-[900px]:pt-10 min-[900px]:pb-12",
          )}
        >
          <div className={cn(column, "flex flex-col gap-6", !wide && "min-[900px]:gap-8")}>{children}</div>
        </main>
      </div>
    </div>
  );
}

const NAV_ITEMS: { page: WorkspacePage; to: `/${WorkspacePage}`; icon: LucideIcon; label: string }[] = [
  { page: "dashboard", to: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { page: "study-guides", to: "/study-guides", icon: Files, label: "My study guides" },
  { page: "sample-decks", to: "/sample-decks", icon: LibraryBig, label: "Sample decks" },
];

function WorkspaceSidebar({ current }: { current: WorkspacePage }) {
  return (
    <aside className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-db-border bg-db-sidebar px-(--db-gutter) pt-3.5 pb-2.5 min-[900px]:sticky min-[900px]:top-0 min-[900px]:flex min-[900px]:h-screen min-[900px]:flex-[0_0_232px] min-[900px]:min-w-0 min-[900px]:flex-col min-[900px]:items-stretch min-[900px]:justify-between min-[900px]:gap-4 min-[900px]:border-r min-[900px]:border-b-0 min-[900px]:px-4 min-[900px]:pt-6 min-[900px]:pb-[18px]">
      {/* On phones this wrapper vanishes, so the wordmark and the nav sit in the top bar's grid. */}
      <div className="contents min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-[31px]">
        <Link
          to="/"
          className="col-start-1 row-start-1 flex items-center gap-2.5 justify-self-start min-[900px]:px-2"
          aria-label="SolveFirst home"
        >
          <span className="grid size-[34px] place-items-center rounded-[9px] bg-db-primary text-db-text">
            <Layers size={19} aria-hidden="true" />
          </span>
          <span className="text-[21px] font-bold tracking-[-0.033em]">SolveFirst</span>
        </Link>
        <nav
          className="col-span-2 row-start-2 flex gap-1 overflow-x-auto [scrollbar-width:none] min-[900px]:flex-col min-[900px]:gap-[7px] min-[900px]:overflow-visible"
          aria-label="Workspace"
        >
          <p className={cn(monoLabelMuted, "hidden px-2.5 pb-[5px] min-[900px]:block")}>WORKSPACE</p>
          {NAV_ITEMS.map(({ page, to, icon: Icon, label }) => {
            const active = page === current;
            return (
              <Link
                key={label}
                to={to}
                className={cn(
                  "flex h-[42px] flex-none items-center gap-[11px] rounded-lg px-2.5 text-[14px]",
                  active
                    ? "bg-db-tile font-semibold text-db-accent"
                    : "font-medium text-db-muted hover:text-db-text",
                )}
                aria-current={active ? "page" : undefined}
              >
                {/* Phones have no room for the icons: the three labels alone fit a 390px screen. */}
                <Icon size={17} aria-hidden="true" className="hidden flex-none min-[480px]:block" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
      <AccountMenu />
    </aside>
  );
}

/** The account control at the foot of the sidebar: who is signed in, and sign in or out. */
function AccountMenu() {
  const { user } = useAuth();
  const navigate = useNavigate();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group/account col-start-2 row-start-1 flex min-w-0 cursor-pointer items-center gap-2.5 p-0 text-left text-db-muted min-[900px]:border-t min-[900px]:border-db-border min-[900px]:px-[7px] min-[900px]:pt-3.5">
        <Avatar className="size-[34px]">
          <AvatarFallback className="text-db-accent">
            <UserRound size={16} aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
        {/* On phones only the avatar shows. The button still has the account name for screen readers. */}
        <span className="sr-only flex min-w-0 flex-1 flex-col gap-1 min-[900px]:not-sr-only min-[900px]:whitespace-nowrap">
          <span className="truncate text-[13px] leading-[1.3] font-semibold text-db-text group-hover/account:text-db-accent group-data-[state=open]/account:text-db-accent">
            {user ? fullName(user) : "Guest"}
          </span>
          <span className="text-[11px] leading-[1.3]">{user ? "Signed in" : "Not signed in"}</span>
        </span>
        <ChevronsUpDown size={14} aria-hidden="true" className="hidden min-[900px]:block min-[900px]:flex-none" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        className="w-56 min-[900px]:w-(--radix-dropdown-menu-trigger-width)"
      >
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{user ? fullName(user) : "Guest"}</span>
          {user ? (
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">
              Sign in to keep a list of your uploads.
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user ? (
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => void navigate({ to: "/login" })}>
            <LogIn aria-hidden="true" />
            Sign in
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
