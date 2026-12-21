import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import OrganiserShell from "./organiser-shell";

export const instant = false;

export const metadata: Metadata = {
  title: "The Fund Manager · Organiser",
};

export default function OrganiserLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-[#f7f5ff] text-sm text-[#5d556b]">
          Loading organiser workspace...
        </main>
      }
    >
      <OrganiserShell>{children}</OrganiserShell>
    </Suspense>
  );
}
