import { expect, test } from "bun:test";
import { arrangePlan, localDate } from "./planning";

const today = "2026-12-21";
const entry = (id: string, plannedFor: string | null) => ({ id, plannedFor });
const ids = (entries: { id: string }[]) => entries.map((item) => item.id);

test("an undated meal first in the queue is not today's meal", () => {
  const plan = arrangePlan(
    [entry("undated", null), entry("dated", today)],
    today,
  );
  expect(plan.hero?.id).toBe("dated");
  expect(ids(plan.rest)).toEqual(["undated"]);
});

test("without a meal for today there is no hero", () => {
  const plan = arrangePlan([entry("a", null), entry("b", "2026-12-23")], today);
  expect(plan.hero).toBeUndefined();
  expect(ids(plan.rest)).toEqual(["b", "a"]);
});

test("orders today, overdue, upcoming by date, then undated in queue order", () => {
  const plan = arrangePlan(
    [
      entry("undated-1", null),
      entry("next-week", "2026-12-28"),
      entry("today-1", today),
      entry("overdue-new", "2026-12-20"),
      entry("tomorrow", "2026-12-22"),
      entry("undated-2", null),
      entry("today-2", today),
      entry("overdue-old", "2026-12-18"),
    ],
    today,
  );
  expect(plan.hero?.id).toBe("today-1");
  expect(ids(plan.rest)).toEqual([
    "today-2",
    "overdue-old",
    "overdue-new",
    "tomorrow",
    "next-week",
    "undated-1",
    "undated-2",
  ]);
});

test("localDate uses the local calendar day", () => {
  expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  expect(localDate(new Date(2026, 11, 21, 0, 0))).toBe("2026-12-21");
});
