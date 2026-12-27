import type { PhotoName } from "../../components/ui";

/** What the ask box can suggest a question about. Each topic has a page that shows more. */
export type Topic = "farm" | "alerts" | "forecast" | "cotton" | "survey" | "weather" | "mandi" | "calculator" | "schemes";

/** A question that was sent. The topic is known when the farmer took the suggested question. */
export type Asked = { id: number; text: string; topic?: Topic; spoken: boolean };

type TopicInfo = { title: string; photo: PhotoName; words: RegExp };

/** The order matters: the first topic whose words appear in the question is the one to show. */
export const TOPICS: Record<Topic, TopicInfo> = {
  survey: { title: "survey", photo: "sat-dec", words: /survey|satellite|سروے|سیٹلائٹ/i },
  cotton: { title: "cotton", photo: "cotton", words: /cotton|bollworm|moth|\btraps?\b|کپاس|سنڈی|پروان/i },
  schemes: { title: "schemes", photo: "green", words: /scheme|\bloan|subsid|tractor|قرض|سبسڈی|سکیم|ٹریکٹر|سرکاری/i },
  calculator: { title: "calculator", photo: "green", words: /profit|\bcosts?\b|\bloss|\bearn|منافع|خرچ|نقصان|بچت/i },
  mandi: { title: "mandi", photo: "rice", words: /\bprices?\b|mandi|\bsell|\brates?\b|نرخ|منڈی|ریٹ|بیچ|قیمت/i },
  forecast: { title: "forecast", photo: "sunrise", words: /\brisk|outlook|district|\bmap\b|خطر|ضلع|نقش/i },
  weather: { title: "weather", photo: "sunrise", words: /\brain|weather|frost|\bwind|\bcold|\bhot\b|\bwater|irrigat|بارش|موسم|کہر|ہوا|سردی|پانی/i },
  alerts: { title: "alerts", photo: "ears", words: /alert|\bpests?\b|insect|disease|\brust|aphid|کیڑ|بیمار|کنگی|تیل/i },
  farm: { title: "myFarm", photo: "ears", words: /\bfields?\b|wheat|\bcrops?\b|کھیت|گندم|فصل/i },
};

const names = Object.keys(TOPICS) as Topic[];

/** The topic of the page that is open. Pages without their own topic suggest one about the field. */
export function topicOf(pathname: string): Topic {
  const first = pathname.split("/")[1];
  return names.find((name) => name === first) ?? "farm";
}

/** The topic of a question in the farmer's own words, if one is clear. */
export const topicIn = (question: string) => names.find((name) => TOPICS[name].words.test(question));

/** If this browser can hear a question. The speech code itself is loaded only with the answer card. */
export const canSpeakTo = () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
