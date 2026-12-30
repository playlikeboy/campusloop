import Link from "next/link";
import {
  DocLayout,
  DocList,
  DocNote,
  DocSection,
  type DocSectionRef,
  DocSummary,
  DocTable,
  LegalDocHeader,
  MailLink,
} from "@/features/marketing/components/legal-doc";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { breadcrumbJsonLd, buildMetadata, SITE_URL } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";

export const metadata = buildMetadata({
  title: "Refund and Cancellation Policy",
  description:
    "CampusLoop Plus and Pro are one-time passes that never auto-renew. Failed or duplicate charges are refunded in 5 to 7 business days. How to ask for a refund.",
  path: "/refunds",
});

const UPDATED = "6 December 2026";

const SECTIONS: DocSectionRef[] = [
  { id: "passes", label: "One-time passes" },
  { id: "cancel", label: "Cancelling" },
  { id: "refunds", label: "When we refund" },
  { id: "failed", label: "Failed or duplicate charges" },
  { id: "request", label: "Asking for a refund" },
  { id: "after", label: "After a refund" },
];

const link = "font-medium text-brand-text underline underline-offset-4 hover:no-underline";

export default function RefundsPage() {
  return (
    <MarketingShell>
      <JsonLd
        data={[
          {
            "@type": "WebPage",
            name: "CampusLoop Refund and Cancellation Policy",
            url: `${SITE_URL}/refunds`,
            inLanguage: "en-IN",
            dateModified: "2026-12-06",
            publisher: { "@id": `${SITE_URL}/#organization` },
          },
          breadcrumbJsonLd([{ name: "Refunds", path: "/refunds" }]),
        ]}
      />
      <DocLayout
        sections={SECTIONS}
        header={
          <LegalDocHeader
            title="Refunds and cancellations"
            summary="How refunds work for CampusLoop Plus and Pro passes."
            meta={[`Updated ${UPDATED}`, "Applies to all purchases on campusloop.space"]}
          />
        }
      >
        <DocSummary
          items={[
            "Plus and Pro are one-time passes. They never auto-renew, so there is nothing to cancel.",
            "A pass is non-refundable once you have used it, except where the law requires a refund.",
            "Failed, duplicate or wrong charges are refunded in full within 5 to 7 business days.",
            "Email support@campusloop.space with your receipt id to ask for a refund.",
          ]}
        />

        <DocSection id="passes" title="One-time passes">
          <p>
            CampusLoop is free. Plus and Pro are optional passes that last 30 or 365 days from purchase. You pay
            once, through Razorpay, and the pass ends on its end date. We don&apos;t keep your card or UPI details
            and we never charge you again unless you buy another pass. Prices are on the{" "}
            <Link href="/pricing" className={link}>
              pricing page
            </Link>
            .
          </p>
        </DocSection>

        <DocSection id="cancel" title="Cancelling">
          <p>
            Because passes don&apos;t renew, you don&apos;t need to cancel anything. If you stop wanting the
            perks, just let the pass run out. Your account, posts and everything free stay exactly as they are.
          </p>
        </DocSection>

        <DocSection id="refunds" title="When we refund">
          <p>
            Once a pass is active and you have used it, it is non-refundable, except where Indian consumer law
            or the law where you live requires a refund. We will also refund:
          </p>
          <DocList
            items={[
              "a pass that never activated on your account because of a fault on our side.",
            ]}
          />
        </DocSection>

        <DocSection id="failed" title="Failed or duplicate charges">
          <p>
            If money left your account but the payment failed, or you were charged twice for the same pass, you
            get the full amount back. Razorpay usually returns failed payments on its own. Otherwise we refund
            within 5 to 7 business days of confirming it, to the same card, UPI or bank account you paid with.
          </p>
          <DocNote>
            Banks can take a few extra days to show a refund after we send it. Your receipt id helps them trace it.
          </DocNote>
        </DocSection>

        <DocSection id="request" title="Asking for a refund">
          <DocTable
            rows={[
              { label: "Email", value: <MailLink email="support@campusloop.space" /> },
              {
                label: "Include",
                value: "Your CampusLoop username and the receipt id from your email or Settings > Plan",
              },
              { label: "We reply", value: "Within 2 business days" },
              { label: "Refund lands", value: "5 to 7 business days after we approve it" },
            ]}
          />
          <p>
            Still unhappy with the answer? Write to our Grievance Officer at{" "}
            <MailLink email="grievance@campusloop.space" />, as set out in our{" "}
            <Link href="/terms#grievance" className={link}>
              terms
            </Link>
            .
          </p>
        </DocSection>

        <DocSection id="after" title="After a refund">
          <p>
            When a pass is refunded, the refunded days come off your plan. If no paid time is left, your account
            goes back to Free straight away. Nothing else on your account changes.
          </p>
        </DocSection>
      </DocLayout>
    </MarketingShell>
  );
}
