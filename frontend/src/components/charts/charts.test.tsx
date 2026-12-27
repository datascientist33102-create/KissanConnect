import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { startI18n } from "../../lib/i18n";
import LineChart from "../LineChart";
import DayChart from "./DayChart";
import ScatterChart from "./ScatterChart";
import { ticksFor } from "./scale";

beforeAll(() => startI18n("en"));

test("the lines behind a chart have round values around the data", () => {
  expect(ticksFor([3.2, 18.7])).toEqual([0, 5, 10, 15, 20]);
  expect(ticksFor([-3.1, 12])).toEqual([-5, 0, 5, 10, 15]);
  expect(ticksFor([])).toEqual([0, 1]);
  const [low, high] = ticksFor([7]);
  expect(high).toBeGreaterThan(low);
});

const days = { dates: ["2026-12-27", "2026-12-28", "2026-12-29"], now: { date: "2026-12-28", label: "Forecast" } };
const words = { words: { day: "Day", missing: "No value" }, formatDate: (date: string) => date, formatTick: String };

test("a missing day leaves a gap and is read as missing, never as 0", () => {
  const { container } = render(
    <DayChart
      {...days}
      {...words}
      title="Temperature"
      sentence="Mild."
      unit="°C"
      series={[
        { key: "max", label: "Highest", values: [18, null, 20] },
        { key: "min", label: "Lowest", values: [4, 5, 6] },
      ]}
      formatValue={(value) => `${value} °C`}
    />,
  );
  const chart = screen.getByRole("img", { name: "Temperature. Mild." });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByText("2026-12-28: Highest No value, Lowest 5 °C")).toBeVisible();
  expect(container.querySelector(".chart-line.is-first")!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
  expect(screen.getAllByRole("row", { hidden: true })).toHaveLength(4);
});

test("bars leave out missing days but keep them in the table", () => {
  const { container } = render(
    <DayChart {...days} {...words} bars title="Rain" sentence="Some." unit="mm" series={[{ key: "r", label: "Rain", values: [2, null, 0] }]} formatValue={(value) => `${value} mm`} />,
  );
  expect(container.querySelectorAll(".chart-bar")).toHaveLength(1);
  expect(screen.getByText("No value")).toBeInTheDocument();
  expect(screen.getByText("0 mm")).toBeInTheDocument();
});

test("a series may be called day, like the column of the dates", () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(
    <DayChart {...days} {...words} title="Humidity" sentence="Damp." unit="%" series={[{ key: "day", label: "Whole day", values: [70, 71, 72] }]} formatValue={(value) => `${value}%`} />,
  );
  expect(errors).not.toHaveBeenCalled(); // React would report two columns with one key
  errors.mockRestore();
});

test("the arrow keys walk through a scatter plot from left to right", () => {
  function Example() {
    const [active, setActive] = useState("b");
    return (
      <>
        <ScatterChart
          label="Nights"
          dots={[
            { id: "a", name: "Gilgit", x: -2, y: 40 },
            { id: "c", name: "Karachi", x: 14, y: 60 },
            { id: "b", name: "Lahore", x: 7, y: 80 },
          ]}
          active={active}
          onActive={setActive}
          xLabel="°C"
          yLabel="%"
          formatTick={String}
        />
        <output>{active}</output>
      </>
    );
  }
  render(<Example />);
  const chart = screen.getByRole("img", { name: "Nights" });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByRole("status")).toHaveTextContent("c");
  fireEvent.keyDown(chart, { key: "Home" });
  expect(screen.getByRole("status")).toHaveTextContent("a");
});

test("a day of the line chart can be chosen by touch and by key", () => {
  const onPick = vi.fn();
  render(
    <LineChart
      label="Risk"
      points={[
        { date: "2026-12-27", value: 34 },
        { date: "2026-12-28", value: 41 },
      ]}
      formatDate={(date) => date}
      formatValue={String}
      onPick={onPick}
      picked="2026-12-27"
    />,
  );
  const chart = screen.getByRole("img", { name: "Risk" });
  expect(screen.getByText("2026-12-27: 34")).toBeVisible(); // the chosen day keeps its value
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  fireEvent.keyDown(chart, { key: "Enter" });
  expect(onPick).toHaveBeenLastCalledWith("2026-12-28");
  chart.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 240 }) as DOMRect;
  fireEvent.click(chart, { clientX: 70 });
  expect(onPick).toHaveBeenLastCalledWith("2026-12-27");
});
