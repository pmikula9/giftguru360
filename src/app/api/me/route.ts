import { jsonPrivate, optionalViewer } from "@/lib/auth";

export async function GET(request: Request) {
  const viewer = await optionalViewer(request);
  return jsonPrivate({
    signedIn: Boolean(viewer),
    viewer,
  });
}
