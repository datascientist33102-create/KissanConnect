import type { LucideIcon } from "lucide-react";
import { Suspense, useEffect, useLayoutEffect, useRef, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { useMe } from "../../app/useMe";
import { Button, ErrorBoundary, ErrorNotice, PageShell, Skeleton } from "../ui";
import { PANEL_OF, type PanelName } from "./roles";
import { useSignOut } from "./useSignOut";
import "./panel.css";

export type PanelTab = {
  /** The last part of the address: /panel/farmer/<id>. The first tab has the short address /panel/farmer. */
  id: string;
  /** The translated name. */
  label: string;
  Icon: LucideIcon;
  /** The content, usually `lazy(() => import("./Fields"))`. It brings its own PageShell or PageHeader. */
  Component: ComponentType;
  /** Something waits here, such as new alerts. Zero shows nothing. */
  count?: number;
};

type Props = { panel: PanelName; tabs: PanelTab[] };

/**
 * The frame of the three panels: a side menu on a computer, a strip of tabs on a phone.
 * It checks the role only to avoid a confusing page. The server refuses the data itself.
 */
export default function PanelShell({ panel, tabs }: Props) {
  const { t } = useTranslation();
  const me = useMe();
  if (me.data && PANEL_OF[me.data.role] === panel) return <Panel panel={panel} tabs={tabs} name={me.data.profile.fullName ?? me.data.email} />;
  if (me.data) {
    const own = PANEL_OF[me.data.role];
    return (
      <PageShell
        title={t("panel.refused.title")}
        intro={t("panel.refused.body", { panel: t(`panel.roles.${panel}`), role: t(`panel.roles.${own}`) })}
        actions={
          <Link className="button button-primary" to={`/panel/${own}`}>
            {t("panel.refused.own")}
          </Link>
        }
      >
        {null}
      </PageShell>
    );
  }
  return (
    <div className="wrap page">
      {me.isError ? <ErrorNotice error={me.error} onRetry={() => me.refetch()} /> : <Skeleton lines={5} />}
    </div>
  );
}

function Panel({ panel, tabs, name }: Props & { name: string | null }) {
  const { t } = useTranslation();
  const { tab = tabs[0].id } = useParams();
  const signOut = useSignOut();
  const strip = useRef<HTMLElement>(null);
  const current = tabs.find(({ id }) => id === tab);
  const title = current && `${current.label} | ${t("brand")}`;

  useLayoutEffect(() => {
    if (title) document.title = title;
  }, [title]);

  // On a phone the open tab moves to the middle of the strip.
  useEffect(() => {
    const row = strip.current;
    const link = row?.querySelector('[aria-current="page"]');
    if (!row || !link) return;
    const [outer, inner] = [row.getBoundingClientRect(), link.getBoundingClientRect()];
    row.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [tab]);

  if (!current) return <Navigate to={`/panel/${panel}`} replace />;
  const { Component } = current;
  return (
    <div className={`panel panel-${panel}`}>
      <div className="panel-side">
        <p className="panel-who">
          <strong dir="auto">{name}</strong>
          <span>{t(`panel.roles.${panel}`)}</span>
        </p>
        <nav ref={strip} className="panel-tabs" aria-label={t("panel.tabs")}>
          {tabs.map(({ id, label, Icon, count = 0 }, index) => (
            <NavLink key={id} to={index === 0 ? `/panel/${panel}` : `/panel/${panel}/${id}`} end>
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
              {count > 0 && (
                <span className="panel-count">
                  {count}
                  <span className="visually-hidden"> {t("nav.unread")}</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <p className="panel-out">
          <Link to="/">{t("panel.site")}</Link>
          <button type="button" onClick={() => void signOut()}>
            {t("panel.signOut")}
          </button>
        </p>
      </div>
      <div className="panel-body">
        <ErrorBoundary key={tab}>
          <Suspense
            fallback={
              <div className="wrap page">
                <Skeleton lines={6} />
              </div>
            }
          >
            <Component />
          </Suspense>
        </ErrorBoundary>
        <div className="wrap actions panel-foot">
          <Link className="button button-soft" to="/">
            {t("panel.site")}
          </Link>
          <Button look="soft" onClick={() => void signOut()}>
            {t("panel.signOut")}
          </Button>
        </div>
      </div>
    </div>
  );
}
