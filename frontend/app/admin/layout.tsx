import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import AdminShell from "./admin-shell";

export const instant = false;

export const metadata: Metadata = {
  title: "The Fund Manager · Admin",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-[#f7f5ff] text-sm text-[#5d556b]">
          Loading admin dashboard...
        </main>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
