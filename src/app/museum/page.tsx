import type { Metadata } from "next";
import { MuseumLoader } from "@/components/museum/museum-loader";
import { TitleWall } from "@/components/museum/ui/title-wall";
import { MUSEUM_TITLE } from "@/data/museum";

export const metadata: Metadata = {
  title: "Museum",
  description:
    "Walk through a museum of a year of Music Assistant: one wing per release and season, with the best features hung like paintings.",
};

export default function MuseumPage() {
  return (
    <main>
      {/* The page behind the museum doesn't scroll, bounce or reload on a pull down. */}
      <style>{":root { overflow: hidden; overscroll-behavior: none }"}</style>
      <h1 className="sr-only">{MUSEUM_TITLE}</h1>
      <MuseumLoader>
        <TitleWall />
      </MuseumLoader>
    </main>
  );
}
