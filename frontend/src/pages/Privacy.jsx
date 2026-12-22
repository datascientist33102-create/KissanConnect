import { PageShell } from "./Weather";

export default function Privacy() {
  return <PageShell eyebrow="PRIVACY" title="Privacy information" intro="Draft for owner and local legal review. This page describes the current local-development application.">
    <div className="form-card legal-copy"><h2>Information used by the app</h2><p>Firebase Authentication is optional. Guest advisor messages stay in the current browser session; signed-in users can save recent advisor history to their Firestore account.</p><h2>External services</h2><p>Advisor questions are sent to OpenRouter from the server, with Anthropic as a final provider backup if the OpenRouter model chain fails. Weather requests are sent to Open-Meteo through the Python API. Mandi requests fetch the configured AMIS page. Do not send passwords, payment details, or other sensitive personal information in a farming question.</p><h2>Local configuration</h2><p>Provider secrets belong in the ignored server-side .env file and are not included in the React bundle. No analytics or advertising service is configured in this app.</p><h2>Questions and deletion</h2><p>Contact support using the configured email link. Account deletion and a complete personal-data export workflow are not currently included in this React migration; do not treat this draft as a production privacy notice.</p></div>
  </PageShell>;
}
