import { isMemberAdvert, LOOKS_LIKE_ADVERT, refuseSpamComment } from "@/server/moderation/member-spam";
import { decidePostStatus, type PostDecision } from "@/server/moderation/post-status";
import type { runSafetyCheck } from "@/server/moderation/rules";
import type { Capability } from "@/lib/account/trust";
import { assertCapability } from "@/server/auth/trust-server";
import type { McpContext } from "@/lib/mcp/types";

/**
 * Member rules for the MCP tools. The website checks what an unverified member
 * may do on every write route; without this file an MCP key would be a way
 * around those checks. Admins and verified students always pass.
 */

const TOOL_CAPABILITY: Readonly<Record<string, Capability>> = {
  campusloop_create_post: "post",
  campusloop_create_poll: "post",
  campusloop_create_confession: "anonymous_post",
  campusloop_post_to_community: "post",
  campusloop_trigger_community_webhook: "post",
  campusloop_publish_article: "post",
  campusloop_vote_post: "vote",
  campusloop_add_comment: "comment",
  campusloop_send_direct_message: "chat_dm",
  campusloop_join_leave_community: "join_community",
  campusloop_upload_academic_note: "upload_media",
  campusloop_post_story: "stories",
  campusloop_create_event: "events_create",
  campusloop_register_event: "events_register",
};

/** Throws when this member may not use the tool, or is over the hourly limit. */
export async function assertToolAllowed(context: McpContext, toolName: string): Promise<void> {
  const capability = TOOL_CAPABILITY[toolName];
  if (capability) await assertCapability(context.user, capability);
}

/** Status and risk score for a new post, or an error the caller can read. */
export async function mcpPostStatus(
  context: McpContext,
  text: string,
  safety: ReturnType<typeof runSafetyCheck>,
  anonymous = false
): Promise<Extract<PostDecision, { ok: true }>> {
  const decision = await decidePostStatus(context.user, { text, safety, anonymous });
  if (!decision.ok) throw new Error(decision.message);
  return decision;
}

/** For content with no author id or no review queue: articles and bot posts. */
export function assertNoAdvert(context: McpContext, ...texts: Array<string | null | undefined>): void {
  if (isMemberAdvert(context.user, ...texts)) throw new Error(LOOKS_LIKE_ADVERT);
}

export async function assertCommentAllowed(context: McpContext, text: string, anonymous = false): Promise<void> {
  const refused = await refuseSpamComment(context.user, text, anonymous);
  if (!refused) return;
  const { error } = (await refused.json()) as { error?: string };
  throw new Error(error ?? LOOKS_LIKE_ADVERT);
}
