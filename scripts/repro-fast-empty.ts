/**
 * Reproduce fast unavailable reasons under bad/missing key conditions.
 */
import { giftProvider } from "../src/lib/gift-provider";

async function run(
  label: string,
  envPatch: Record<string, string | undefined>,
) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(envPatch)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const t0 = Date.now();
  try {
    const r = await giftProvider.search(
      "Christmas gift for dad who likes golf under $150",
      { forceResults: true },
    );
    console.log(
      JSON.stringify({
        label,
        ms: Date.now() - t0,
        status: r.status,
        ideas: r.ideas?.length ?? 0,
        reason: r.unavailableReason,
        detail: r.unavailableDetail,
        note: r.note?.slice(0, 160),
      }),
    );
  } catch (e) {
    console.log(
      JSON.stringify({ label, ms: Date.now() - t0, threw: String(e) }),
    );
  }
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

async function main() {
  await run("bad-key", { GIFTGURU_AI_API_KEY: "xai-invalid-key-for-repro" });
  await run("missing-key", { GIFTGURU_AI_API_KEY: undefined });
  await run("whitespace-key", { GIFTGURU_AI_API_KEY: "   " });
}

main();
