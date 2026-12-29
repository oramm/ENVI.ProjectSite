import React from "react";
import type { Dispatch } from "./dispatchApi";

export function formatTime(value?: string | null, dayOnly = false) {
    if (!value || value.startsWith("0001-01-01")) return "Brak daty";
    return new Date(value).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: dayOnly ? undefined : "short", timeZone: "Europe/Warsaw" });
}

export function currentAttempt(item: Dispatch) {
    return item.attempts?.find(a => a.attempt === item.attempt);
}

export function deliveryTime(item: Dispatch) {
    const attempt = currentAttempt(item);
    return (attempt?.outcome === "ACCEPTED" || attempt?.outcome === "PARTIAL")
        ? attempt.finishedAt ?? item.sentAt : item.sentAt;
}

export function missingPartialDetails(item: Dispatch) {
    const attempt = currentAttempt(item);
    return (item.clarifyReason === "PARTIAL" || attempt?.outcome === "PARTIAL") &&
        (attempt?.outcome !== "PARTIAL" || !attempt.acceptedRecipients.length || !attempt.rejectedRecipients.length);
}

export const partialWarning = "Brakuje pełnej listy przyjętych i odrzuconych adresów. Przed ponowną wysyłką sprawdź wynik u adresatów.";

export function DeliveryProof({ item }: { item: Dispatch }) {
    const attempt = currentAttempt(item);
    const accepted = attempt?.outcome === "ACCEPTED" || attempt?.outcome === "PARTIAL";
    const note = item.resolutionNote ?? attempt?.resolutionNote;
    if (item.state !== "SENT" && item.state !== "TO_CLARIFY") return null;
    return <div className="[overflow-wrap:anywhere]">
        {missingPartialDetails(item) && <p role="alert">{partialWarning}</p>}
        {accepted ? <div className="delivery-proof">
            {attempt.outcome === "PARTIAL" ? "Serwer pocztowy przyjął tylko część adresów." : "Serwer pocztowy przyjął wiadomość."}
            {!!attempt.acceptedRecipients.length && <div>Przyjęte adresy: {attempt.acceptedRecipients.join(", ")}</div>}
        </div> : item.state === "SENT" || item.clarifyReason === "UNKNOWN" ?
            <p>Brak dowodu przyjęcia przez serwer pocztowy.</p> : null}
        {!!attempt?.rejectedRecipients.length && attempt.outcome !== "UNKNOWN" &&
            <div className="tw-text-ps-danger">Odrzucone adresy: {attempt.rejectedRecipients.join(", ")}</div>}
        {attempt?.resolution === "CONFIRM_SENT" && <div>
            <strong>Uznano ręcznie za wysłane</strong> · {attempt.resolvedByName || "Brak danych osoby"} · {formatTime(attempt.resolvedAt)}
        </div>}
        {note && <p className="tw-whitespace-pre-wrap">{note}</p>}
        {attempt?.smtpResponse && <details><summary>Odpowiedź serwera w tej próbie</summary>{attempt.smtpResponse}</details>}
    </div>;
}
