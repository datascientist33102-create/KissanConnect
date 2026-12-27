import { useQuery } from "@tanstack/react-query";
import { Calculator, CloudSun, MessageCircle, Store } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import FieldMosaic from "../../components/FieldMosaic";
import { api } from "../../lib/api";
import { savedDistrict, useDistricts, useForecast } from "../../lib/district";
import { useFormat } from "../../lib/format";
import { skyOf } from "../../lib/sky";
import type { MandiSnapshot } from "../Mandi/types";
import "./Home.css";

const tools = [
  { name: "weather", Icon: CloudSun },
  { name: "mandi", Icon: Store },
  { name: "calculator", Icon: Calculator },
  { name: "advisor", Icon: MessageCircle },
];

function TodayStrip() {
  const { t, i18n } = useTranslation(["home", "weather"]);
  const comma = i18n.language === "ur" ? "، " : ", ";
  const format = useFormat();
  const district = savedDistrict();
  const place = useDistricts().nameOf(district);
  const weather = useForecast({ district });
  const mandi = useQuery({
    queryKey: ["mandi"],
    queryFn: () => api<MandiSnapshot>("/v1/mandi"),
  });
  const day = weather.data?.days[0];
  const { Icon, key } = skyOf(day?.code ?? null);
  const mandiText = !mandi.data
    ? mandi.isPending
      ? "…"
      : t("mandiDown")
    : mandi.data.status === "available"
      ? t("mandiReady", { count: mandi.data.rates.length })
      : t(mandi.data.status === "stale" ? "mandiStale" : "mandiDown");

  return (
    <section className="today wrap" aria-label={t("today")}>
      <Link to="/weather" className="today-weather">
        {day && <Icon size={34} aria-hidden="true" />}
        <span>
          <strong>{t("todayIn", { place })}</strong>
          {day ? (
            <span>
              {t(`weather:sky.${key}`)}
              {comma}
              <bdi dir="ltr">
                {format.number(day.minC ?? 0)}–{format.number(day.maxC ?? 0)}°C
              </bdi>
              {day.rainChance !== null && <>{comma}{t("rain", { value: day.rainChance })}</>}
            </span>
          ) : (
            <span>{weather.isPending ? "…" : t("weatherDown")}</span>
          )}
        </span>
      </Link>
      <Link to="/mandi" className="today-mandi">
        <Store size={26} aria-hidden="true" />
        <span>{mandiText}</span>
      </Link>
    </section>
  );
}

export default function Home() {
  const { t } = useTranslation("home");
  return (
    <>
      <section className="hero">
        <div className="hero-art">
          <FieldMosaic />
        </div>
        <div className="wrap">
          <div className="hero-copy">
            <h1>{t("title")}</h1>
            <p>{t("intro")}</p>
            <div className="actions">
              <Link className="button button-primary" to="/weather">
                {t("weatherAction")}
              </Link>
              <Link className="button button-soft" to="/advisor">
                {t("askAction")}
              </Link>
            </div>
            <small>{t("artNote")}</small>
          </div>
        </div>
      </section>
      <TodayStrip />
      <section className="wrap home-tools">
        <h2>{t("toolsTitle")}</h2>
        <ul>
          {tools.map(({ name, Icon }) => (
            <li key={name} className="reveal">
              <Link to={`/${name}`}>
                <Icon size={28} aria-hidden="true" />
                <h3>{t(`tools.${name}.title`)}</h3>
                <p>{t(`tools.${name}.text`)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="home-honest">
        <div className="wrap">
          <h2>{t("honestTitle")}</h2>
          <ul>
            {["source", "empty", "safe"].map((name) => (
              <li key={name} className="reveal">
                {t(`honest.${name}`)}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
