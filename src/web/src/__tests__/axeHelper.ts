import { axe } from "vitest-axe";
import { expect } from "vitest";

/**
 * Menjalankan audit aksesibilitas axe-core pada container DOM yang dirender RTL/Vitest.
 * Menonaktifkan rule `color-contrast` karena `happy-dom` tidak mengimplementasikan canvas 2D context.
 */
export async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const results = await axe(container, {
    rules: {
      "color-contrast": { enabled: false },
      region: { enabled: false },
    },
  });
  const summary = results.violations
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`)
    .join("\n");
  expect(results.violations, summary).toEqual([]);
}
