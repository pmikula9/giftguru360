import { Suspense } from "react";
import { PersonDetail } from "@/components/PersonDetail";

async function PersonPageBody({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PersonDetail personId={id} />;
}

export default function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100svh] bg-[color:var(--ink)] px-5 py-16 text-mist">
          Loading profile…
        </div>
      }
    >
      <PersonPageBody params={params} />
    </Suspense>
  );
}
