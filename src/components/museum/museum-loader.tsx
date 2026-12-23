"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import WebGL from "three/examples/jsm/capabilities/WebGL.js";
import { BUTTON } from "./ui/kit";

function Loading() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#efe9df]">
      <div className="flex flex-col items-center gap-3 text-neutral-600">
        <span aria-hidden className="flex gap-1.5">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="size-2 animate-bounce rounded-full bg-neutral-500 motion-reduce:animate-none" style={{ animationDelay: `${dot * 150}ms` }} />
          ))}
        </span>
        <p className="text-sm font-medium">Opening the doors…</p>
      </div>
    </div>
  );
}

/** What shows instead of the museum in a browser that can't draw it. */
function NoWebGL() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#efe9df] p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-balance text-center text-sm text-neutral-600">
        <p className="font-medium">The doors won&apos;t open in this browser.</p>
        <p>The museum is in 3D, and that takes WebGL 2. Come back with a newer browser or another device, and you&apos;re in.</p>
        <Link href="/" className={`${BUTTON} mt-2`}>
          Back to steventravers.fr
        </Link>
      </div>
    </div>
  );
}

/** Three.js only runs in the browser, so the museum skips server rendering. Without WebGL 2 none of it loads. */
const MuseumApp = dynamic(() => (WebGL.isWebGL2Available() ? import("./museum-app") : Promise.resolve(NoWebGL)), {
  ssr: false,
  loading: Loading,
});

export function MuseumLoader() {
  return <MuseumApp />;
}
