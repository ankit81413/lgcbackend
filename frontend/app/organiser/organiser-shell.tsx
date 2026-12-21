"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { apiFetch, type AuthUser } from "../lib/api";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/organiser" },
  { label: "Teams", href: "/organiser/teams" },
  { label: "Schedule", href: "/organiser/schedule" },
  { label: "Live", href: "/organiser/live" },
  { label: "Results", href: "/organiser/results" },
];

export default function OrganiserShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadUser() {
      try {
        const me = await apiFetch<{ success: boolean; user: AuthUser }>(
          "/auth/me",
        );
        if (!active) return;
        setCurrentUser(me.user);
      } catch {
        if (!active) return;
        router.replace("/login");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadUser();
    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f5ff] text-[#1f1930]">
        <p className="text-sm font-medium text-[#5d556b]">
          Loading organiser workspace...
        </p>
      </main>
    );
  }

  if (!currentUser) {
    return null;
  }

  const isVerifiedAdmin = currentUser.role === "admin";

  async function handleLogout() {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
    window.sessionStorage.removeItem("lgc_verified_role");
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-[#f7f5ff] text-[#1f1930]">
      {isVerifiedAdmin && !bannerDismissed && (
        <div className="bg-[#f7da33] text-[#2e155c]">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-8">
            <p className="m-0">
              <strong className="font-bold">Admin only:</strong> you&apos;re
              running games as Little Grey Cells — same screens any organiser
              sees.
            </p>
            <div className="flex items-center gap-3">
              <Link
                href="/admin"
                className="font-semibold underline underline-offset-2 hover:text-[#1a0b38]"
              >
                ← Back to admin
              </Link>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Close admin notification"
                title="Close"
                className="grid h-5 w-5 place-items-center rounded text-sm leading-none font-bold text-[#2e155c]/80 transition hover:bg-[#2e155c]/10 hover:text-[#1a0b38]"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="bg-gradient-to-r from-[#3a1170] via-[#511d99] to-[#6728b8] text-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-6 lg:gap-9">
            <Link href="/organiser" className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-[#ffd82d] text-sm font-bold text-[#3a1170] shadow-xs">
                ⌘
              </span>
              <span className="text-base font-extrabold tracking-tight text-[#ffd82d] sm:text-lg">
                The Fund Manager
              </span>
              <span className="rounded border border-purple-300/40 bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-purple-100">
                ORGANISER
              </span>
            </Link>

            <nav className="hidden items-center gap-1.5 md:flex">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/organiser"
                    ? pathname === "/organiser"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                      isActive
                        ? "bg-[#f7da33] text-[#2e155c] shadow-xs"
                        : "text-purple-100/90 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden text-xs font-medium text-purple-100/90 sm:inline">
              {currentUser.name}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-purple-100 transition hover:bg-white/10"
            >
              Log out
            </button>
            <div className="flex items-center gap-2">
              <span className="hidden text-[10px] font-semibold tracking-wider text-purple-200/90 sm:inline">
                A GAME BY
              </span>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#ffd82d] text-[10px] font-extrabold text-[#3a1170] shadow-xs">
                LGC
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/10 px-4 py-2 md:hidden">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/organiser"
                ? pathname === "/organiser"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                  isActive
                    ? "bg-[#f7da33] text-[#2e155c]"
                    : "text-purple-100/90 hover:bg-white/10"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      <div className="mx-auto max-w-[1380px] px-4 py-7 sm:px-8">
        {children}
      </div>
    </main>
  );
}
