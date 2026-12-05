/**
 * The public event page renders the in-app event client, which expects the app
 * shell: its gutter, and the bottom nav that its sticky register bar sits on.
 * Without the shell the page ran edge to edge and the bar floated a nav-height
 * above the bottom with content showing under it. Reuse the events layout,
 * which already handles signed-out visitors.
 */
export { default } from "@/app/(app)/(events)/layout";
