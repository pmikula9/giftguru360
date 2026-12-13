import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthScreen } from "@/components/AuthScreen";

export const metadata: Metadata = {
  title: "Create account — GiftGuru360",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100svh] items-center justify-center bg-[#0b1c16] px-5 text-mist">
          Loading…
        </div>
      }
    >
      <AuthScreen mode="register" />
    </Suspense>
  );
}
