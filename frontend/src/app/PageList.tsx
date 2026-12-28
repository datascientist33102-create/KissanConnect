import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { useAuth } from "./auth";

type Entry = { to: string; title: string };

const page = (title: string, to = `/${title}`): Entry => ({ to, title: `titles.${title}` });

/** Every page of the site in four groups. The menu and the footer show the same list. */
export default function PageList({ unread = 0 }: { unread?: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const groups: Record<string, Entry[]> = {
    farm: [page("myFarm", "/farm"), page("fieldNew", "/farm/new"), page("alerts"), page("survey")],
    coming: [page("forecast"), page("accuracy"), page("cotton"), page("weather")],
    decide: [page("advisor"), page("photo"), page("calculator"), page("mandi"), page("schemes"), page("community")],
    site: [
      ...(user ? [{ to: "/panel", title: "nav.panel" }, page("account")] : [page("signIn", "/sign-in")]),
      page("about"),
      page("contact"),
      page("privacy"),
      page("terms"),
    ],
  };
  return (
    <div className="wrap page-list">
      {Object.entries(groups).map(([name, entries]) => (
        <div key={name}>
          <h2>{t(`groups.${name}`)}</h2>
          <ul>
            {entries.map(({ to, title }) => (
              <li key={to}>
                <NavLink to={to} end>
                  {t(title)}
                  {to === "/alerts" && <UnreadCount count={unread} />}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function UnreadCount({ count }: { count: number }) {
  const { t } = useTranslation();
  if (count === 0) return null;
  return (
    <span className="nav-count">
      {count}
      <span className="visually-hidden"> {t("nav.unread")}</span>
    </span>
  );
}
