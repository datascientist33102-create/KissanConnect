import { ArrowRight, CloudSun, MessageCircle, Sprout, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";

const cards = [
  { to: "/mandi", icon: TrendingUp, title: "Mandi rates", text: "Browse market prices when a source snapshot is available." },
  { to: "/weather", icon: CloudSun, title: "Local weather", text: "View a five-day forecast for supported locations." },
  { to: "/calculator", icon: Sprout, title: "Profit calculator", text: "Estimate from the yield, price, and costs you enter." },
  { to: "/advisor", icon: MessageCircle, title: "AI advisor", text: "Ask farming questions in a private signed-in session." },
];

export default function Home() {
  return <>
    <section className="hero wrap">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> FARMING TOOLS, TOGETHER</div>
        <h1>Make your next farm decision with <em>more clarity.</em></h1>
        <p>Weather, market information, a practical profit estimate, and an AI farming assistant in one place.</p>
        <div className="hero-actions"><Link className="button button-primary" to="/weather">Check local weather <ArrowRight size={18} /></Link><Link className="button button-soft" to="/calculator">Estimate crop profit</Link></div>
        <div className="hero-note"><span>●</span> Built for farmers and growing conditions in Pakistan</div>
      </div>
      <div className="hero-art" aria-hidden="true"><div className="sun" /><div className="hill hill-back" /><div className="hill hill-front" /><div className="field-line fline-one" /><div className="field-line fline-two" /><div className="hero-stamp"><Sprout size={22} /><span>Grow with<br />good information</span></div></div>
    </section>
    <section className="feature-section">
      <div className="wrap"><div className="section-heading"><div><div className="eyebrow">YOUR FARM WORKSPACE</div><h2>Useful tools, in their own place.</h2></div><p>Each feature has a dedicated page, so you can get straight to the task.</p></div>
        <div className="feature-grid">{cards.map(({ to, icon: Icon, title, text }, index) => <Link className="feature-card" to={to} key={to}><div className={`feature-icon feature-icon-${index}`}><Icon size={22} /></div><span className="card-arrow"><ArrowRight size={17} /></span><h3>{title}</h3><p>{text}</p><span className="card-link">Open tool <ArrowRight size={15} /></span></Link>)}</div>
      </div>
    </section>
    <section className="trust-strip wrap"><span>USE THE NUMBERS THAT FIT YOUR FARM</span><p>Calculations use your inputs. Market prices and weather show their source and availability.</p></section>
  </>;
}
