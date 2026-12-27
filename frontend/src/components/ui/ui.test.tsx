import { fireEvent, render, screen, within } from "@testing-library/react";
import { startI18n } from "../../lib/i18n";
import LineChart from "../LineChart";
import { Compare, LevelChip, photo, Table, TextField } from ".";

beforeAll(() => startI18n("en"));

test("the border between two pictures moves with the slider", () => {
  const { container } = render(
    <Compare
      label="Compare October with December"
      before={{ ...photo("sat-oct"), alt: "October", label: "31 October" }}
      after={{ ...photo("sat-dec"), alt: "December", label: "15 December" }}
    />,
  );
  const slider = screen.getByRole("slider", { name: "Compare October with December" });
  expect(slider).toHaveValue("50");
  fireEvent.change(slider, { target: { value: "20" } });
  expect(container.firstChild).toHaveStyle({ "--cut": "20%" });
  expect(screen.getAllByRole("img")).toHaveLength(2);
});

test("a level is always written as a word", () => {
  render(<LevelChip level="warning" />);
  expect(screen.getByText("Warning")).toBeVisible();
});

test("a table names its columns and rows", () => {
  render(
    <Table
      caption="Rates"
      columns={[
        { key: "crop", label: "Crop", cell: (row) => row.crop },
        { key: "rate", label: "Rate", numeric: true, cell: (row) => row.rate },
      ]}
      rows={[{ crop: "Wheat", rate: 3900 }]}
      rowKey={(row) => row.crop}
    />,
  );
  const table = screen.getByRole("table", { name: "Rates" });
  expect(within(table).getByRole("columnheader", { name: "Rate" })).toBeVisible();
  expect(within(table).getByRole("rowheader", { name: "Wheat" })).toBeVisible();
});

test("a wrong value is explained at its input", () => {
  render(<TextField label="Acres" hint="Up to 494" error="Enter a number" />);
  const input = screen.getByLabelText("Acres");
  expect(input).toBeInvalid();
  expect(input).toHaveAccessibleDescription("Up to 494 Enter a number");
});

test("a chart has exact values by key, a marked level and a table", () => {
  render(
    <LineChart
      label="Risk for three days"
      points={[
        { date: "2026-12-27", value: 34 },
        { date: "2026-12-28", value: 41 },
        { date: "2026-12-29", value: 66 },
      ]}
      mark={{ value: 50, label: "Warning from 50" }}
      table={{ date: "Day", value: "Risk" }}
      formatDate={(date) => date}
      formatValue={(value) => String(Math.round(value))}
    />,
  );
  const chart = screen.getByRole("img", { name: "Risk for three days" });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByText("2026-12-29: 66")).toBeVisible();
  expect(screen.getByText("Warning from 50")).toBeInTheDocument();
  expect(screen.getByText("Show as a table")).toBeVisible();
  expect(screen.getAllByRole("row", { hidden: true })).toHaveLength(4);
});
