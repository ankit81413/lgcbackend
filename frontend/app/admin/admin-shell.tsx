"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { apiFetch, type AuthUser } from "../lib/api";
import "./admin.css";

const NAV_ITEMS = [
  { label: "Summary", href: "/admin" },
  { label: "Payments", href: "/admin/payments" },
  { label: "Results", href: "/admin/results" },
];

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const isLoginPage = pathname === "/admin/login";

  useEffect(() => {
    if (isLoginPage) {
      return;
    }

    let active = true;
    async function checkAuth() {
      try {
        const me = await apiFetch<{ success: boolean; user: AuthUser }>(
          "/auth/me",
        );
        if (!active) return;
        if (me.user.role !== "admin") {
          router.replace("/admin/login");
          return;
        }
        window.sessionStorage.setItem("lgc_verified_role", "ADMIN");
        setAuthorized(true);
      } catch {
        if (!active) return;
        router.replace("/admin/login");
      } finally {
        if (active) setLoading(false);
      }
    }
    void checkAuth();
    return () => {
      active = false;
    };
  }, [isLoginPage, router]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <main className="admin-shell grid min-h-screen place-items-center">
        <p className="text-sm font-medium text-[#5d556b]">
          Loading admin dashboard...
        </p>
      </main>
    );
  }

  if (!authorized) {
    return null;
  }

  async function handleLogout() {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
    window.sessionStorage.removeItem("lgc_verified_role");
    router.push("/admin/login");
  }

  return (
    <main className="admin-shell">
      <header className="bg-gradient-to-r from-[#3a1170] via-[#511d99] to-[#6728b8] text-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-6 lg:gap-9">
            <Link href="/admin" className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-[#ffd82d] text-sm font-bold text-[#3a1170] shadow-xs">
                ⌘
              </span>
              <span className="text-base font-extrabold tracking-tight text-[#ffd82d] sm:text-lg">
                The Fund Manager
              </span>
              <span className="rounded border border-purple-300/40 bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-purple-100">
                ADMIN
              </span>
            </Link>

            <nav className="hidden items-center gap-1.5 md:flex">
              {NAV_ITEMS.map((item) => {
                const isActive = pathname === item.href;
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

          <div className="flex items-center gap-3">
            <Link
              href="/organiser"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.sessionStorage.setItem("lgc_verified_role", "ADMIN");
                }
              }}
              className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#2e155c] shadow-xs transition hover:bg-purple-50"
            >
              Switch to my organiser view →
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-purple-100 transition hover:bg-white/10"
            >
              Log out
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-[10px] font-semibold tracking-wider text-purple-200/90">
                A GAME BY
              </span>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#ffd82d] text-[10px] font-extrabold text-[#3a1170] shadow-xs">
                LGC
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 border-t border-white/10 px-4 py-2 md:hidden">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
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
