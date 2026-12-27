import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, PageShell } from "../../components/ui";
import { Loaded, Pager, useCode, useStaffQuery } from "../../features/adminpanel/parts";
import type { AdminScheme, Log as Answer, LogEntry } from "../../features/adminpanel/types";
import { useCatalog, useLanguage } from "../../features/pests/usePests";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";

/** Every important change, the newest first. Nobody can edit or delete an entry. */
export default function Log() {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  const format = useFormat();
  const [page, setPage] = useState(1);
  const query = useStaffQuery<Answer>("admin", `/admin/log?page=${page}`);
  const words = useDetailWords();
  return (
    <PageShell title={t("tabs.log")} intro={t("log.intro")}>
      <Loaded query={query}>
        {({ entries, ...pages }) => (
          <>
            {entries.length === 0 ? (
              <EmptyState title={t("log.none")} />
            ) : (
              <ul className="plain-list">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <strong>{code("log.actions", entry.action)}</strong>
                    {entry.personName && (
                      <>
                        {": "}
                        <bdi>{entry.personName}</bdi>
                      </>
                    )}
                    {words(entry).map((text) => (
                      <span key={text} className="staff-log-part">
                        <bdi>{text}</bdi>
                      </span>
                    ))}
                    <span className="staff-log-part staff-note">
                      {format.dateTime(entry.at)}, {entry.role ? t("log.by", { role: code("roles", entry.role) }) : t("log.noRole")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Pager panel="admin" {...pages} onPage={setPage} />
          </>
        )}
      </Loaded>
    </PageShell>
  );
}

/** The details of an entry with names instead of codes. A code without a name stays as it is. */
function useDetailWords() {
  const { t } = useTranslation(["admin", "common"]);
  const code = useCode("admin");
  const language = useLanguage();
  const { nameOf } = useDistricts();
  const pests = useCatalog().data?.pests;
  const schemes = useStaffQuery<{ schemes: AdminScheme[] }>("admin", "/admin/schemes").data?.schemes;
  const nameFor: Record<string, (value: string) => string> = {
    pest: (value) => pests?.find(({ id }) => id === value)?.name[language] ?? value,
    district: (value) => nameOf(value) || value,
    crop: (value) => t(`common:crops.${value}`, { defaultValue: value }),
    scheme: (value) => schemes?.find(({ id }) => id === value)?.title[language] ?? value,
    job: (value) => code("jobs.names", value),
    from: (value) => code("roles", value),
    to: (value) => code("roles", value),
  };
  return ({ detail }: LogEntry) =>
    Object.entries(detail).flatMap(([key, value]) =>
      value === null ? [] : [t(`log.details.${key}`, { value: nameFor[key]?.(value) ?? value, defaultValue: `${key}: ${value}` })],
    );
}
