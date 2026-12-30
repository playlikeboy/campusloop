export {
  GET,
  OPTIONS,
} from "@/app/mcp/academics/openapi.json/route";

// Next reads this at build time, so it cannot be re-exported.
export const dynamic = "force-dynamic";
