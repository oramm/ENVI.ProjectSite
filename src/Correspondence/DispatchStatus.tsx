import React, { useState } from "react";
import { Alert, Button, Form } from "react-bootstrap";
import { AttemptOutcome, Dispatch, Resolution, stateLabel } from "./dispatchApi";

const outcomes: Record<AttemptOutcome, string> = {
    PRE_FAILURE: "nie udało się przygotować wiadomości",
    ACCEPTED: "serwer przyjął wiadomość",
    PARTIAL: "serwer przyjął tylko część adresatów",
    REJECTED: "serwer odrzucił wiadomość",
    UNKNOWN: "brak potwierdzenia wyniku",
};

export function DispatchStatus({ draft, disabled, resolve, copy }: {
    draft: Dispatch; disabled: boolean; resolve: (choice: Resolution) => void; copy: () => void;
}) {
    const [basis, setBasis] = useState("");
    const [date, setDate] = useState("");
    const [risk, setRisk] = useState(false);
    const sentAt = new Date(date);
    const clarify = draft.state === "TO_CLARIFY";
    const attempt = draft.attempts?.find(item => item.attempt === draft.attempt);
    const outcome = attempt?.outcome;
    const partial = draft.clarifyReason === "PARTIAL" || (draft.clarifyReason === "UNKNOWN" && outcome === "PARTIAL");
    const waitingForCopy = partial && draft.copyState === "PENDING";
    const recipients = outcome === "PARTIAL" && attempt ? attempt : draft;
    return <section aria-label="Stan wysyłki" className="mb-3">
        <strong role="status">Wysyłka: {stateLabel[draft.state]}</strong>
        {draft.sentAt && <> · {new Date(draft.sentAt).toLocaleString("pl-PL")}</>}
        {draft.lastError && <Alert variant="warning" className="my-2">{draft.lastError}</Alert>}
        {!!draft.attempts?.length && <details className="small my-1">
            <summary>Historia prób wysyłki</summary>
            {draft.attempts.map(item => <div key={item.attempt}>
                {new Date(item.finishedAt ?? item.claimedAt).toLocaleString("pl-PL")} · {item.outcome ? outcomes[item.outcome] : "brak zapisanego wyniku"}
                {item.outcome === "PARTIAL" && <>
                    <div>Przyjęte adresy w tej próbie: {item.acceptedRecipients.join(", ")}</div>
                    <div>Odrzucone adresy w tej próbie: {item.rejectedRecipients.join(", ")}</div>
                </>}
                {item.resolutionNote && <div>{item.resolutionNote}</div>}
            </div>)}
        </details>}
        {recipients.acceptedRecipients.length > 0 && <div>Serwer przyjął adresy: {recipients.acceptedRecipients.join(", ")}</div>}
        {recipients.rejectedRecipients.length > 0 && <div className="text-danger">Odrzucone adresy: {recipients.rejectedRecipients.join(", ")}</div>}
        {clarify && <Alert variant="warning" className="my-2">
            {(partial || draft.clarifyReason === "REJECTED") && <>
                <p>{partial ? "Część adresatów już dostała wiadomość. Po powrocie do szkicu sprawdź adresy, aby nie wysłać jej do nich ponownie."
                    : "Serwer odrzucił wiadomość. Możesz poprawić szkic."}</p>
                {waitingForCopy && <p id="dispatch-copy-wait">Do szkicu możesz wrócić, gdy PS zapisze kopię w Wysłanych lub zgłosi błąd kończący próby zapisu.</p>}
                <Button disabled={disabled || waitingForCopy} aria-describedby={waitingForCopy ? "dispatch-copy-wait" : undefined}
                    onClick={() => resolve({ action: "BACK_TO_DRAFT" })}>Wróć do szkicu</Button>
            </>}
            {(draft.clarifyReason === "UNKNOWN" || partial) && <>
                {!partial && <p>{outcome === "ACCEPTED" ? "Potwierdź wysyłkę na podstawie historii próby."
                    : "Nie wiadomo, czy wiadomość została wysłana. Sprawdź to u adresata lub w skrzynce."}</p>}
                <Form.Group controlId="basis">
                    <Form.Label>Podstawa potwierdzenia wysyłki</Form.Label>
                    <Form.Control required maxLength={2000} value={basis} onChange={e => setBasis(e.target.value)}
                        placeholder="Np. adresat potwierdził odbiór telefonicznie" />
                </Form.Group>
                <Form.Group controlId="sentAt" className="my-2">
                    <Form.Label>Rzeczywista data i godzina wysyłki</Form.Label>
                    <Form.Control type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
                </Form.Group>
                <Button disabled={disabled || !basis.trim() || !(sentAt.getTime() <= Date.now())}
                    onClick={() => resolve({ action: "CONFIRM_SENT", basis: basis.trim(), sentAt: sentAt.toISOString() })}>
                    {partial ? "Uznaj za wysłane" : "Potwierdź wysłanie"}
                </Button>
                {!partial && draft.copyState === "NONE" && outcome !== "ACCEPTED" && <div className="mt-3 border-top pt-2">
                    <Form.Check id="duplicateRisk" checked={risk} onChange={e => setRisk(e.target.checked)}
                        label="Rozumiem, że przy ponownej wysyłce adresat może dostać wiadomość dwa razy." />
                    <Button variant="outline-danger" className="mt-1" disabled={disabled || !risk}
                        onClick={() => resolve({ action: "RESEND", acceptDuplicateRisk: true })}>Przywróć szkic do ponownej wysyłki</Button>
                </div>}
            </>}
        </Alert>}
        {draft.copyState === "OK" && <div>Kopia zapisana w Wysłanych.</div>}
        {draft.copyState === "PENDING" && <div className="mt-2">
            {draft.copyError || "Trwa zapisywanie kopii w Wysłanych."}{" "}
            <Button size="sm" variant="outline-primary" disabled={disabled} onClick={copy}>Ponów kopię</Button>
        </div>}
        {draft.copyState === "FAILED" && <Alert variant="warning">
            Sprawdź kopię w Wysłanych. {draft.copyError || "PS nie mógł jej jednoznacznie potwierdzić."}
        </Alert>}
    </section>;
}
