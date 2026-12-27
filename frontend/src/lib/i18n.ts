import i18n from "i18next";
import { initReactI18next } from "react-i18next";

export const LANGUAGES = ["en", "ur"] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = "kc-language";
const bundles = {
  en: () => import("../locales/en"),
  ur: () => import("../locales/ur"),
};

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

function preferredLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (isLanguage(saved)) return saved;
  return navigator.languages?.some((tag) => tag.toLowerCase().startsWith("ur")) ? "ur" : "en";
}

function applyToDocument(language: string) {
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ur" ? "rtl" : "ltr";
}

async function loadBundle(language: Language) {
  if (i18n.hasResourceBundle(language, "common")) return;
  const { default: namespaces } = await bundles[language]();
  for (const [name, texts] of Object.entries(namespaces)) {
    i18n.addResourceBundle(language, name, texts);
  }
}

export async function setLanguage(language: Language) {
  await loadBundle(language);
  await i18n.changeLanguage(language);
  localStorage.setItem(STORAGE_KEY, language);
}

export async function startI18n(language: Language = preferredLanguage()) {
  i18n.on("languageChanged", applyToDocument);
  void bundles[language]().catch(() => undefined); // fetched while the library starts
  await i18n.use(initReactI18next).init({
    resources: {},
    lng: language,
    fallbackLng: false,
    defaultNS: "common",
    interpolation: { escapeValue: false }, // React already escapes
  });
  await loadBundle(language);
  await i18n.changeLanguage(language);
}

export default i18n;
