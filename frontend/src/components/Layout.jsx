import { Link, NavLink, Outlet } from "react-router-dom";
import { Leaf, Menu, X } from "lucide-react";
import { useState } from "react";
import ChatWidget from "./ChatWidget";

const links = [
  ["/", "Home"],
  ["/mandi", "Mandi rates"],
  ["/weather", "Weather"],
  ["/calculator", "Profit calculator"],
  ["/advisor", "AI advisor"],
  ["/contact", "Contact"],
];

export default function Layout({ user }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <Link className="brand" to="/" onClick={() => setOpen(false)}>
          <span className="brand-mark"><Leaf size={22} /></span>
          <span>Kissan<span className="brand-light">Connect</span><small>Farmer tools for Pakistan</small></span>
        </Link>
        <button className="mobile-menu" aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav className={open ? "nav-links nav-open" : "nav-links"} aria-label="Main navigation">
          {links.map(([to, label]) => <NavLink key={to} to={to} end={to === "/"} onClick={() => setOpen(false)}>{label}</NavLink>)}
          <NavLink className="account-link" to="/account" onClick={() => setOpen(false)}>Account</NavLink>
        </nav>
      </header>
      <main id="main"><Outlet /></main>
      <footer className="footer">
        <Link className="brand footer-brand" to="/"><span className="brand-mark"><Leaf size={20} /></span><span>KissanConnect<small>Tools for farm decisions</small></span></Link>
        <p>Market information and forecasts can change. Check the source and date before making a farm decision.</p>
        <div className="footer-links"><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><span>© {new Date().getFullYear()} KissanConnect</span></div>
      </footer>
      <ChatWidget user={user} />
    </>
  );
}
