"use client";

import Link from "next/link";
import { BUTTON } from "@/components/museum/ui/kit";

/** What you see instead of the museum when a part of it doesn't load. */
export default function MuseumError() {
  return (
    <main className="fixed inset-0 grid place-items-center bg-[#445240] p-6 text-center text-white">
      <div className="max-w-md text-balance">
        <h1 className="text-3xl font-bold tracking-tight">Closed for a moment</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-white/85">A part of the museum didn&apos;t load. Trying again usually fixes it.</p>
        {/* Next's own reset would run into the same failed file: the loaders remember it. */}
        <button type="button" onClick={() => window.location.reload()} className={`${BUTTON} mt-6`}>
          Try again
        </button>
        <p className="mt-6 text-sm">
          <Link href="/" className="rounded-sm text-white/85 underline underline-offset-4 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            Back to steventravers.fr
          </Link>
        </p>
      </div>
    </main>
  );
}
