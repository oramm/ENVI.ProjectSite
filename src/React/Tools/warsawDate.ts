const WARSAW_DAY = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
});

/** Calendar date for office records, independent of the browser's timezone. */
export function warsawDate(now: Date = new Date()): string {
    const parts = WARSAW_DAY.formatToParts(now);
    const part = (name: string) => parts.find((p) => p.type === name)!.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
}
