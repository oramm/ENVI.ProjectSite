/** Teksty ekranu „Sprawy projektów”: daty, nazwy powiązań, historia zdaniami i polecenia dla agenta. */
import { plural } from "../Correspondence/feedText";
import type { BoardContract, DueKind, Relation, RelationKind, Step, TopicEvent, TopicRecord } from "./topicsApi";

const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const utc = (day: string) => new Date(day + "T00:00:00Z");
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
/** Dzień w Polsce dla chwili z serwera (UTC). */
export const warsawDay = (stamp: string | Date) => new Date(stamp).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });

/** „22 gru”; rok tylko przy dacie odległej o ponad pół roku. */
export function shortDay(day: string, today = day) {
    const text = `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
    return Math.abs(daysBetween(today, day)) > 183 ? `${text} ${day.slice(0, 4)}` : text;
}
export function distance(day: string, today: string) {
    const days = daysBetween(today, day);
    return days === 0 ? "dziś" : days > 0 ? `za ${plural(days, "dzień", "dni", "dni")}` : `${plural(-days, "dzień", "dni", "dni")} po terminie`;
}
const format = (day: string, options: Intl.DateTimeFormatOptions) => utc(day).toLocaleDateString("pl-PL", { timeZone: "UTC", ...options });
export function longDay(day: string) {
    const text = format(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return text[0].toUpperCase() + text.slice(1);
}
/** „21–27 grudnia” albo „28 grudnia – 3 stycznia” dla tygodnia kończącego się w `sunday`. */
export function weekRange(sunday: string) {
    const monday = new Date(utc(sunday).getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
    const end = format(sunday, { day: "numeric", month: "long" });
    return monday.slice(0, 7) === sunday.slice(0, 7) ? `${Number(monday.slice(8))}–${end}` : `${format(monday, { day: "numeric", month: "long" })} – ${end}`;
}
/** Uwagi serwera niosą daty RRRR-MM-DD. */
export const humanDates = (text: string, today: string) => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, day => shortDay(day, today));

export const counted = {
    letters: (n: number) => plural(n, "pismo", "pisma", "pism"),
    mails: (n: number) => plural(n, "mail", "maile", "maili"),
    topics: (n: number) => plural(n, "sprawa", "sprawy", "spraw"),
    openTopics: (n: number) => plural(n, "otwarta sprawa", "otwarte sprawy", "otwartych spraw"),
    leads: (n: number) => plural(n, "sprawę", "sprawy", "spraw"),
    inTopics: (n: number) => plural(n, "sprawie", "sprawach", "sprawach"),
    tasks: (n: number) => plural(n, "stare zadanie", "stare zadania", "starych zadań"),
    contracts: (n: number) => plural(n, "umowa", "umowy", "umów"),
    projects: (n: number) => plural(n, "projekt", "projekty", "projektów"),
    steps: (n: number) => plural(n, "otwarty krok", "otwarte kroki", "otwartych kroków"),
    relations: (n: number) => plural(n, "powiązanie", "powiązania", "powiązań"),
    moves: (n: number) => plural(n, "ruch", "ruchy", "ruchów"),
    items: (n: number) => plural(n, "krok lub odpowiedź", "kroki i odpowiedzi", "kroków i odpowiedzi"),
};

export const contractName = (c: Pick<BoardContract, "ourId" | "number" | "name" | "alias">) => [c.ourId || c.number, c.alias || c.name].filter(Boolean).join(" · ");

/** Nazwa powiązania czytana od tej sprawy (`out`) i od drugiej strony (`in`). */
export const RELATIONS: Record<RelationKind, { out: string; in: string }> = {
    "odpowiedz-na": { out: "odpowiedź na", in: "ma odpowiedź w" },
    "wymaga": { out: "wymaga", in: "potrzebna dla" },
    "czeka-na-odpowiedz": { out: "czeka na odpowiedź", in: "ma dać odpowiedź dla" },
    "warunek-dla": { out: "warunek dla", in: "zależy od" },
    "blokuje": { out: "blokuje", in: "zablokowana przez" },
    "zastapiony-przez": { out: "zastąpiona przez", in: "zastępuje" },
    "wspolne-pismo": { out: "wspólne pismo", in: "wspólne pismo" },
};
export const relationName = ({ kind, direction }: Pick<Relation, "kind" | "direction">) => RELATIONS[kind][direction];

export const DUE_KINDS: Record<DueKind, string> = { umowny: "umowny", zadany: "zadany", ustalony: "ustalony", deklarowany: "deklarowany" };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function topicChange(before: TopicRecord, after: TopicRecord, leads: Map<number, string>) {
    type Ids = "letterIds" | "mailIds";
    // Zdarzenia sprzed przypisywania maili nie mają `mailIds`.
    const missing = (from: TopicRecord, other: TopicRecord, key: Ids) => (from[key] ?? []).filter(id => !(other[key] ?? []).includes(id)).length;
    const added = (key: Ids) => missing(after, before, key);
    const removed = (key: Ids) => missing(before, after, key);
    const lead = after.leadPersonId;
    const parts = [
        before.title !== after.title && `Zmieniono nazwę z „${before.title}”`,
        !same(before.summary, after.summary) && "Zmieniono opis",
        before.leadPersonId !== lead && (!lead ? "Nikt już nie prowadzi sprawy" : leads.has(lead) ? `Sprawę prowadzi ${leads.get(lead)}` : "Zmieniono prowadzącego"),
        added("letterIds") && `Dodano ${counted.letters(added("letterIds"))}`,
        removed("letterIds") && `Odłączono ${counted.letters(removed("letterIds"))}`,
        added("mailIds") && `Dodano ${counted.mails(added("mailIds"))}`,
        removed("mailIds") && `Odłączono ${counted.mails(removed("mailIds"))}`,
        !same(before.caseIds, after.caseIds) && "Zmieniono sprawy PS",
        !same(before.relations, after.relations) && "Zmieniono powiązania z innymi sprawami",
        !same(before.noteInfo, after.noteInfo) && "Uzupełniono analizy w Second Brain",
    ].filter(Boolean);
    return parts.join(". ") || (before.checkedAt !== after.checkedAt ? "Sprawdzono stan sprawy" : "Uzupełniono sprawę");
}
function stepChange(before: Step, after: Step, today: string) {
    const parts = [
        before.dueDate !== after.dueDate && (after.dueDate ? `termin ${shortDay(after.dueDate, today)}${before.dueDate ? ` zamiast ${shortDay(before.dueDate, today)}` : ""}` : "bez terminu"),
        before.performerName !== after.performerName && `ruch ma ${after.performerName}`,
        before.action !== after.action && "nowa treść",
        !same(before.conditionText, after.conditionText) && (after.conditionText ? `dopiero gdy: ${after.conditionText}` : "nie czeka już na warunek"),
    ].filter(Boolean);
    if (!parts.length && before.remindedAt !== after.remindedAt) return `Wysłano przypomnienie: ${after.action}`;
    return `Poprawiono krok „${after.action}”${parts.length ? ": " + parts.join(", ") : ""}`;
}
/** Jedno zdanie o zdarzeniu z historii. `leads`: nazwiska znane ekranowi (historia trzyma tylko numery osób). */
export function eventText({ kind, before, after }: TopicEvent, today: string, leads = new Map<number, string>()): string {
    switch (kind) {
        case "TOPIC_CREATED": return "Założono sprawę";
        case "TOPIC_UPDATED": return topicChange(before, after, leads);
        case "TOPIC_CLOSED": return `Zamknięto sprawę: ${after.closedBasis}`;
        case "TOPIC_REOPENED": return "Otwarto sprawę ponownie";
        case "STEP_CREATED": return `Nowy krok: ${after.action} (${after.performerName}${after.dueDate ? `, do ${shortDay(after.dueDate, today)}` : ""})`;
        case "STEP_DONE": return after.outcome || `Wykonano: ${after.action}`;
        case "STEP_VOIDED": return `Krok nieaktualny: ${after.action}${after.outcome ? `. ${after.outcome}` : ""}`;
        case "STEP_REOPENED": return `Krok znów otwarty: ${after.action}`;
        case "STEP_UPDATED": return stepChange(before, after, today);
        default: return "Zmieniono sprawę";
    }
}

const RULES = "PS trzyma stan (kroki, terminy, na kogo czekamy), notatka w Second Brain trzyma analizy. Pokaż jedną propozycję, zapisz dopiero po mojej zgodzie i niczego nie wysyłaj.";
type Named = { ourId: string; name?: string | null; alias?: string | null };
const projectName = (project: Named) => [project.ourId, project.alias || project.name].filter(Boolean).join(" · ");
export const topicPrompt = (topic: { id: number; title: string }, project: Named) =>
    `Sprawdź i kontynuuj sprawę „${topic.title}” w projekcie ${projectName(project)}. To sprawa nr ${topic.id} na tablicy „Sprawy projektów” w PS (GET /v2/topics/${topic.id}).
Przeczytaj jej kroki, pisma i historię, a potem folder i pocztę od ostatniej zmiany. Zaproponuj następny krok albo zamknięcie z podstawą.
${RULES}`;
export const projectPrompt = (project: Named) =>
    `Przejrzyj projekt ${projectName(project)} na tablicy „Sprawy projektów” w PS (GET /v2/topics/board?projects=${encodeURIComponent(project.ourId)}).
Sprawdź nowe pisma i pocztę, przypisz wpływy do spraw i wskaż sprawy bez kroku albo po terminie. Zacznij od najpilniejszej.
${RULES}`;
export const claudeLink = (prompt: string) => `claude://code/new?q=${encodeURIComponent(prompt)}`;
