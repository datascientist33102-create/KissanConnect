import { useTranslation } from "react-i18next";
import type { OutlookDay } from "../pests/useOutlook";
import { useWords } from "./words";
import "./outlook.css";

type Props = {
  dates: string[];
  /** The values of the chosen district. A day that is not in it has no value. */
  days: OutlookDay[];
  picked: string;
  onPick: (date: string) => void;
};

/** The coming days side by side: one touch chooses the day of the map and of the chart. */
export default function DayStrip({ dates, days, picked, onPick }: Props) {
  const { t } = useTranslation(["forecast", "common", "alerts"]);
  const words = useWords();
  return (
    <div className="day-strip" role="group" aria-label={t("chooseDay")}>
      {dates.map((date) => {
        const value = days.find((day) => day.date === date);
        return (
          <button
            key={date}
            type="button"
            aria-pressed={date === picked}
            onClick={() => onPick(date)}
          >
            <span>{words.shortDay(date)}</span> <span>{Number(date.slice(8))}</span>{" "}
            <strong>{value?.score ?? "–"}</strong>{" "}
            <span className="visually-hidden">
              {value?.level ? t(`common:levels.${value.level}`) : t("alerts:risk.unknown")}
            </span>
            <span className={`day-bar day-${value?.level ?? "none"}`} />
          </button>
        );
      })}
    </div>
  );
}
