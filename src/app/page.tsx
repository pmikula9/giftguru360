import { Suspense } from "react";
import { GiftSearch } from "@/components/GiftSearch";

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100svh] items-center justify-center bg-[#0b1c16] px-5 text-mist">
          Loading GiftGuru360…
        </div>
      }
    >
      <GiftSearch />
    </Suspense>
  );
}
