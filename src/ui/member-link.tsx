import type { ComponentProps } from "react";
import { MEMBER_LINK_REL } from "@/lib/content/member-link-rel";

type Props = Omit<ComponentProps<"a">, "rel" | "target">;

/** A link a member wrote. It opens in a new tab and passes on neither ranking nor `window.opener`. */
export function MemberLink(props: Props) {
  // oxlint-disable-next-line react/jsx-no-target-blank -- MEMBER_LINK_REL holds "noopener noreferrer"
  return <a {...props} target="_blank" rel={MEMBER_LINK_REL} />;
}
