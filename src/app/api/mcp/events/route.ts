export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT,
} from "@/app/mcp/events/route";

// Next reads this at build time, so it cannot be re-exported.
export const dynamic = "force-dynamic";
