import { act, fireEvent, render, screen } from "@testing-library/react";
import { Later, More } from "./index";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubObserver() {
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    disconnect() {}
  });
}

test("a part far below waits, and comes when the reader does anything", () => {
  stubObserver();
  render(<Later><h2>Nights</h2></Later>);
  expect(screen.queryByRole("heading")).toBeNull();
  fireEvent.keyDown(window, { key: "Tab" });
  expect(screen.getByRole("heading", { name: "Nights" })).toBeVisible();
});

test("without any sign it comes by itself, for people who read by headings", () => {
  vi.useFakeTimers();
  stubObserver();
  render(<Later><h2>Nights</h2></Later>);
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByRole("heading", { name: "Nights" })).toBeVisible();
});

test("a long table is built only when it is opened", async () => {
  render(<More summary="All days"><p>Long table</p></More>);
  expect(screen.queryByText("Long table")).toBeNull();
  fireEvent.click(screen.getByText("All days"));
  expect(await screen.findByText("Long table")).toBeVisible();
});
