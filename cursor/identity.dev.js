// Local simulated viewer for Turbopack (resolves the .js import from identity.ts).
// Keep in sync with identity.dev.ts — that file remains the editable sibling from add-app-identity.

/** @type {import('./identity.ts').DevViewer | null} */
export const DEV_VIEWER = {
  sub: "user:dev",
  email: "dev@example.com",
  name: "Dev Viewer",
  teamId: 1,
  teamRole: "admin",
};
