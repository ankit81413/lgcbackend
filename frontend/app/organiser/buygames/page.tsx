"use client";

import Link from "next/link";

export default function OrganiserBuyGamesPage() {
  return (
    <section className="mx-auto max-w-2xl py-6">
      <div className="mb-4">
        <Link
          href="/organiser"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6330c7] hover:text-[#4b1fa3] hover:underline"
        >
          ← Back to Dashboard
        </Link>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#e6e1ed] bg-white shadow-[0_4px_20px_rgba(50,16,102,0.06)]">
        <div className="border-b border-[#edeaf2] bg-gradient-to-r from-[#2c1257] via-[#431d84] to-[#6330c7] px-6 py-7 text-white sm:px-8">
          <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wider text-[#ffd44d] uppercase">
            The Fund Manager · Organiser
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            Contact Little Grey Cells to buy more games
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/85">
            Need additional game allocations for your school, college, or
            corporate workshop? Reach out to the Little Grey Cells team and
            we&apos;ll top up your organiser account right away.
          </p>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#edeaf2] bg-[#faf9fe] p-4">
              <p className="text-[11px] font-bold tracking-wider text-[#6330c7] uppercase">
                Step 1
              </p>
              <p className="mt-1 text-sm font-bold text-[#1f1930]">
                Share your requirement
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5d556b]">
                Let us know your registered organiser name/phone, room, and how
                many games (teams) you need.
              </p>
            </div>

            <div className="rounded-xl border border-[#edeaf2] bg-[#faf9fe] p-4">
              <p className="text-[11px] font-bold tracking-wider text-[#6330c7] uppercase">
                Step 2
              </p>
              <p className="mt-1 text-sm font-bold text-[#1f1930]">
                Quick confirmation
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5d556b]">
                Our team verifies your booking or invoice and allocates the
                games directly to your account.
              </p>
            </div>

            <div className="rounded-xl border border-[#edeaf2] bg-[#faf9fe] p-4">
              <p className="text-[11px] font-bold tracking-wider text-[#6330c7] uppercase">
                Step 3
              </p>
              <p className="mt-1 text-sm font-bold text-[#1f1930]">
                Ready to schedule
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5d556b]">
                Your new balance appears immediately on your Dashboard so you can
                assign teams and schedule games.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#f2994a]/40 bg-[#fff9f2] p-5">
            <p className="text-xs font-bold tracking-wider text-[#9a5b13] uppercase">
              Little Grey Cells Support
            </p>
            <p className="mt-1.5 text-sm font-semibold text-[#1f1930]">
              Contact Little Grey Cells to buy more games for your upcoming
              sessions.
            </p>
            <p className="mt-1 text-xs text-[#5d556b]">
              Once allocated by the Little Grey Cells admin team, your updated
              game count and payment reference will automatically appear on your
              Dashboard.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#edeaf2] pt-5">
            <Link
              href="/organiser/schedule"
              className="rounded-lg border border-[#dcd6e6] bg-white px-4 py-2 text-xs font-semibold text-[#1f1930] transition hover:bg-[#faf8ff]"
            >
              Go to Schedule
            </Link>
            <Link
              href="/organiser"
              className="rounded-lg bg-[#ff8238] px-5 py-2 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324]"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
