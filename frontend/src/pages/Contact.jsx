import { Mail, MessageCircle } from "lucide-react";
import { PageShell, Notice } from "./Weather";

export default function Contact() {
  const email = import.meta.env.VITE_SUPPORT_EMAIL;
  return <PageShell eyebrow="CONTACT" title="Get in touch" intro="Questions or feedback about KissanConnect? Use the support address below when one has been configured.">
    {email ? <div className="contact-grid"><article className="contact-card"><span className="feature-icon feature-icon-2"><Mail /></span><h2>Email support</h2><p>Send your question or describe what you need help with.</p><a className="button button-primary" href={`mailto:${email}`}>Email {email}</a></article><article className="contact-card"><span className="feature-icon feature-icon-0"><MessageCircle /></span><h2>Before you write</h2><p>Please do not include passwords, API keys, or private account information in a support email.</p></article></div> : <Notice kind="warning">The support email address has not been configured yet. Set VITE_SUPPORT_EMAIL in your local .env file to enable the email link.</Notice>}
  </PageShell>;
}
