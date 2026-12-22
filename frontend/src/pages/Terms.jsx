import { PageShell } from "./Weather";

export default function Terms() {
  return <PageShell eyebrow="TERMS" title="Terms of use" intro="Draft for owner and local legal review. Do not publish this draft as final legal advice.">
    <div className="form-card legal-copy"><h2>Use of information</h2><p>KisanConnect provides user-entered farm estimates, third-party weather forecasts, market information when available, and AI-generated responses. Check source dates, units, labels, and local expert guidance before acting.</p><h2>No guarantee</h2><p>The calculator only works from values entered by the user. Weather and market information can be incomplete, delayed, or unavailable. AI answers can be inaccurate and do not diagnose crops or replace an agriculture extension officer. The app does not promise yield, revenue, a market price, subsidy eligibility, or financing.</p><h2>Safe use</h2><p>Keep account credentials private and do not submit sensitive personal information to the advisor. Do not use an AI response as the sole basis for pesticide, fertilizer, health, or safety decisions.</p><h2>Availability</h2><p>Some account and provider features require owner-supplied Firebase and Anthropic configuration. External provider availability and terms apply.</p></div>
  </PageShell>;
}
