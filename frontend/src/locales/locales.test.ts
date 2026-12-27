import en from "./en";
import ur from "./ur";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.assign(
    {},
    ...Object.entries(tree).map(([key, value]) =>
      typeof value === "string" ? { [prefix + key]: value } : flatten(value, `${prefix}${key}.`),
    ),
  );
}
const later = (files: Record<string, Tree>): Tree =>
  Object.fromEntries(Object.entries(files).map(([path, words]) => [path.split("/").pop()!, words]));
const english = flatten({
  ...en,
  ...later(import.meta.glob("./en/later/*.json", { eager: true, import: "default" })),
});
const urdu = flatten({
  ...ur,
  ...later(import.meta.glob("./ur/later/*.json", { eager: true, import: "default" })),
});
const slots = (text: string) => (text.match(/\{\{\w+\}\}|<\/?\w+>/g) ?? []).sort();

test("both languages have the same keys", () => {
  expect(Object.keys(urdu).sort()).toEqual(Object.keys(english).sort());
});

test("translations keep every placeholder and link", () => {
  for (const key of Object.keys(english)) {
    // Names such as {{first}} may be reordered in Urdu, but none may be lost.
    expect([key, slots(urdu[key])]).toEqual([key, slots(english[key])]);
  }
});

test("Urdu texts are really in Urdu", () => {
  for (const [key, text] of Object.entries(urdu)) {
    // A line made only of placeholders, such as "{{text}} ({{n}})", has no words to translate.
    const words = text.replace(/\{\{\w+\}\}/g, "");
    if (/\p{L}/u.test(words)) expect([key, /[\u0600-\u06ff]/.test(words)]).toEqual([key, true]);
  }
});
