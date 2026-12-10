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
import { signOut } from "../supabase";
import { fullName, useAuth } from "../useAuth";
import "../ui.css";
import "../dashboard.css";

export type WorkspacePage = "dashboard" | "study-guides" | "sample-decks";

interface WorkspaceLayoutProps {
  current: WorkspacePage; // highlighted in the sidebar
  title: string; // the last breadcrumb
  children: ReactNode;
}

/** The sidebar, breadcrumb and page frame shared by the workspace screens. */
export function WorkspaceLayout({ current, title, children }: WorkspaceLayoutProps) {
  return (
    <div className="dashboard workspace-ui">
      <WorkspaceSidebar current={current} />
      <div className="db-main">
        <header className="db-header">
          <nav className="db-breadcrumb" aria-label="Breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="db-breadcrumb-current" aria-current="page">
              {title}
            </span>
          </nav>
        </header>
        <main className="db-content">{children}</main>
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
    <aside className="db-sidebar">
      <div className="db-sidebar-top">
        <Link to="/" className="db-wordmark" aria-label="SolveFirst home">
          <span className="db-brand-tile">
            <Layers size={19} aria-hidden="true" />
          </span>
          <span className="db-product-name">SolveFirst</span>
        </Link>
        <nav className="db-nav" aria-label="Workspace">
          <p className="db-mono-label db-nav-caption">WORKSPACE</p>
          {NAV_ITEMS.map(({ page, to, icon: Icon, label }) => {
            const active = page === current;
            return (
              <Link
                key={label}
                to={to}
                className={active ? "db-nav-link is-active" : "db-nav-link"}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={17} aria-hidden="true" />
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
      <DropdownMenuTrigger className="db-account">
        <Avatar className="size-[34px]">
          <AvatarFallback className="text-(--db-accent)">
            <UserRound size={16} aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
        <span className="db-account-identity">
          <span className="db-account-name">{user ? fullName(user) : "Guest"}</span>
          <span className="db-account-state">{user ? "Signed in" : "Not signed in"}</span>
        </span>
        <ChevronsUpDown size={14} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        className="workspace-ui w-56 min-[900px]:w-(--radix-dropdown-menu-trigger-width)"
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
