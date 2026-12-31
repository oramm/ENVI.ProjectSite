import MainSetup from "../React/MainSetupReact";
import { formatDate } from "../Letters/LettersList/LetterRowContent";
import type { MailMessageData } from "../../Typings/bussinesTypes";
import type { FeedRow, MailLetter, MailLetterRole } from "./feed";

/** „21-12-2026, 10:20”, zawsze w czasie polskim. */
export function formatStamp(value?: string | null) {
    const time = value && !value.startsWith("0001-01-01") ? new Date(value) : undefined;
    if (!time || Number.isNaN(time.getTime())) return "brak daty";
    const [day, hour] = time.toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" }).split(" ");
    return `${formatDate(day)}, ${hour.slice(0, 5)}`;
}

export function senderName(from: string) {
    const name = from.replace(/<[^<>]+>\s*$/, "").trim().replace(/^"(.+)"$/, "$1");
    return name.split("|")[0].trim() || name || from;
}

export function plural(n: number, one: string, few: string, many: string) {
    const tens = n % 100;
    return `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (tens < 12 || tens > 14) ? few : many}`;
}

export const rowSubject = (row: FeedRow) =>
    (row.kind === "letter" ? row.letter.description || "Bez opisu" : (row.kind === "mail" ? row.mail : row.dispatch).subject?.trim() || "(bez tematu)");

const mailLetterText: Record<MailLetterRole, [one: string, many: string]> = {
    CARRIES: ["Zawiera pismo", "Zawiera pisma"], ABOUT: ["Dotyczy pisma", "Dotyczy pism"], THREAD: ["Rozmowa o piśmie", "Rozmowa o pismach"],
};
/** Pisma maila pogrupowane powodem, od najmocniejszego: „Zawiera pismo 12 · Rozmowa o pismach 3, 4”. */
export const mailLettersText = (letters: MailLetter[] = []) => (Object.keys(mailLetterText) as MailLetterRole[]).flatMap(role => {
    const numbers = letters.filter(letter => letter.role === role).map(letter => letterNumber(letter.number));
    return numbers.length ? [mailLetterText[role][numbers.length > 1 ? 1 : 0] + " " + numbers.join(", ")] : [];
});
export const messageLetters = ({ _letters = [], _aboutLetters = [] }: Pick<MailMessageData, "_letters" | "_aboutLetters">): MailLetter[] =>
    [..._letters.map(letter => ({ ...letter, role: "CARRIES" as const })), ..._aboutLetters];
export const letterNumber = (number?: string | number | null) => number || "bez numeru";

export function rowName(row: FeedRow) {
    return row.kind === "letter" ? "Pismo " + letterNumber(row.letter.number) : "Mail";
}

/** „pismem 7003”, „mailem „Termin narady””: dopełnienie do „Powiązane z …”. */
export const relatedTo = (row: FeedRow) =>
    row.kind === "letter" ? "pismem " + letterNumber(row.letter.number) : `mailem „${rowSubject(row)}”`;

const events: Record<string, string> = {
    CREATED: "Zarejestrowano", TO_CORRECT: "Zwrócono do poprawy", CHANGED: "Zmieniono",
    APPROVED: "Zatwierdzono", SENT: "Oznaczono jako wysłane", CANCELED: "Anulowano",
};
export const eventLabel = (type: string) => events[type] ?? type;

export const isApproved = (status?: string | null) => status === MainSetup.OurLetterStatus.APPROVED;
export const isSent = (status?: string | null) => status === MainSetup.OurLetterStatus.SENT;
