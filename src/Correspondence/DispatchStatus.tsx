import React, { ReactNode, useState } from "react";
import { Button, Form, Modal } from "../View/ui";
import { psAlertBase, psAlertTone, psStatusBase, psTone } from "../View/psAppearance";
import { missingPartialDetails, partialWarning, currentAttempt, DeliveryProof, deliveryTime, formatTime } from "./DeliveryProof";
import { DeliveryState } from "./DeliveryBadges";
import { AttemptOutcome, Dispatch, Resolution } from "./dispatchApi";

const outcomes: Record<AttemptOutcome, string> = {
    PRE_FAILURE: "nie udało się przygotować wiadomości",
    ACCEPTED: "serwer przyjął wiadomość",
    PARTIAL: "serwer przyjął tylko część adresatów",
    REJECTED: "serwer odrzucił wiadomość",
    UNKNOWN: "brak potwierdzenia wyniku",
};

const clarifyPills = { PARTIAL: ["warning", "Częściowe przyjęcie"], REJECTED: ["failed", "Serwer odrzucił wiadomość"], UNKNOWN: ["warning", "Brak potwierdzenia wyniku"] } as const;
const outcomePills = { PRE_FAILURE: ["error", "Nie udało się przygotować wiadomości"], ACCEPTED: ["success", "Serwer przyjął wiadomość"] } as const;
const copyPills = { PENDING: ["info", "Trwa zapisywanie kopii"], OK: ["success", "Kopia zapisana w Wysłanych"], FAILED: ["warning", "Problem z potwierdzeniem kopii"] } as const;

export function DispatchStatus({ draft, disabled, resolve, copy }: {
    draft: Dispatch; disabled: boolean; resolve: (choice: Resolution) => void; copy: () => void;
}) {
    const [manual, setManual] = useState(false);
    const [basis, setBasis] = useState("");
    const [date, setDate] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [risk, setRisk] = useState(false);
    const sentAt = new Date(date);
    const clarify = draft.state === "TO_CLARIFY";
    const attempt = currentAttempt(draft);
    const outcome = attempt?.outcome;
    const partial = draft.clarifyReason === "PARTIAL" || (draft.clarifyReason === "UNKNOWN" && outcome === "PARTIAL");
    const waitingForCopy = clarify && draft.copyState === "PENDING";
    const time = deliveryTime(draft);
    const pill = ([tone, text]: readonly [keyof typeof psTone, string]) => <span key={text} className={`${psStatusBase} ${psTone[tone]}`}>{text}</span>;
    // Funkcja, nie komponent, wiec pola formularza nie traca fokusu. `alert`: istotny blad oglaszany od razu; ostrzezenie z formularzem nie dostaje aktywnego regionu.
    const warn = (children: ReactNode, className = "", alert = false) =>
        <div role={alert ? "alert" : undefined} className={`${psAlertBase} ${psAlertTone.warning} ${className}`}><div className="tw-min-w-0 tw-flex-1">{children}</div></div>;
    const pills = [
        draft.clarifyReason && pill(clarifyPills[draft.clarifyReason]),
        outcome && outcome in outcomePills && pill(outcomePills[outcome as keyof typeof outcomePills]),
        draft.copyState && draft.copyState in copyPills && pill(copyPills[draft.copyState as keyof typeof copyPills]),
    ].filter(Boolean);
    const head = <>
        <DeliveryState state={draft.state} prefix />
        {time && <> · {formatTime(time)}</>}
        {pills.length > 0 && <div className="tw-flex tw-flex-wrap tw-gap-ps-6 tw-my-ps-8">{pills}</div>}
    </>;
    return <section aria-label="Stan wysyłki" className="tw-mb-4">
        {/* Jeden region status (stan, powod, kopia). Jest stabilny w obrebie biezacej proby (zmiana kopii PENDING -> OK/FAILED jest ogłaszana); DispatchView ma klucz próby i wersji, wiec nowa proba montuje komponent od nowa. */}
        <div role="status">{head}</div>
        {!clarify && draft.state !== "SENT" && draft.resolutionNote && <p className="tw-whitespace-pre-wrap">{draft.resolutionNote}</p>}
        <DeliveryProof item={draft} />
        {draft.lastError && warn(draft.lastError, "tw-my-ps-8", true)}
        {!!draft.attempts?.length && <details className="tw-text-[.875em] tw-my-1">
            <summary>Historia prób wysyłki</summary>
            {draft.attempts.map(item => <div key={item.attempt}>
                {formatTime(item.finishedAt ?? item.claimedAt)} · {item.outcome ? outcomes[item.outcome] : "brak zapisanego wyniku"}
                {item.outcome === "PARTIAL" && <>
                    <div>Przyjęte adresy w tej próbie: {item.acceptedRecipients.join(", ")}</div>
                    <div>Odrzucone adresy w tej próbie: {item.rejectedRecipients.join(", ")}</div>
                </>}
                {item.resolutionNote && <div>{item.resolutionNote}</div>}
            </div>)}
        </details>}
        {clarify && warn(<>
            {waitingForCopy && <p id="dispatch-copy-wait">Zaczekaj. Do szkicu możesz wrócić, gdy PS zakończy zapis kopii w Wysłanych.</p>}
            {(partial || draft.clarifyReason === "REJECTED") && <>
                {!missingPartialDetails(draft) && <p>{partial ? "Przed ponowną wysyłką usuń ze szkicu adresy, które serwer już przyjął."
                    : "Serwer odrzucił wiadomość. Możesz poprawić szkic."}</p>}
                <Button disabled={disabled || waitingForCopy} aria-describedby={waitingForCopy ? "dispatch-copy-wait" : undefined}
                    onClick={() => partial ? setConfirming(true) : resolve({ action: "BACK_TO_DRAFT" })}>Wróć do szkicu</Button>
            </>}
            {(draft.clarifyReason === "UNKNOWN" || partial) && <>
                {!partial && <p>{outcome === "ACCEPTED" ? "Potwierdź wysyłkę na podstawie historii próby."
                    : "Nie wiadomo, czy wiadomość została wysłana. Sprawdź to u adresata lub w skrzynce."}</p>}
                {partial && <div className="tw-mt-ps-16">
                    <Button variant="outline-primary" disabled={disabled}
                        aria-expanded={manual} onClick={() => setManual(!manual)}>Uznaj za wysłane</Button>
                </div>}
                {(!partial || manual) && <>
                    <p className="tw-my-ps-8">Ta decyzja zapisze wynik w PS. Nikomu nie wyśle wiadomości.</p>
                    <Form.Group controlId="basis">
                        <Form.Label>Podstawa potwierdzenia wysyłki</Form.Label>
                        <Form.Control required maxLength={2000} value={basis} onChange={e => setBasis(e.target.value)}
                            placeholder="Np. adresat potwierdził odbiór telefonicznie" />
                    </Form.Group>
                    <Form.Group controlId="sentAt" className="tw-my-2">
                        <Form.Label>Rzeczywista data i godzina wysyłki</Form.Label>
                        <Form.Control type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
                    </Form.Group>
                    <Button disabled={disabled || !basis.trim() || !(sentAt.getTime() <= Date.now())}
                        onClick={() => resolve({ action: "CONFIRM_SENT", basis: basis.trim(), sentAt: sentAt.toISOString() })}>
                        Potwierdź wysłanie
                    </Button>
                </>}
                {!partial && draft.copyState === "NONE" && outcome !== "ACCEPTED" && <div className="tw-mt-4 tw-border-0 tw-border-t-ps tw-border-solid tw-border-ps-border tw-pt-2">
                    <Button variant="outline-danger" disabled={disabled}
                        onClick={() => setConfirming(true)}>Przywróć szkic do ponownej wysyłki</Button>
                </div>}
            </>}
            <Modal show={confirming && !waitingForCopy} aria-labelledby="risk-title"
                onHide={() => { setConfirming(false); setRisk(false); }}>
                <Modal.Header closeButton closeLabel="Zamknij"><Modal.Title id="risk-title">Ryzyko podwójnej wysyłki</Modal.Title></Modal.Header>
                <Modal.Body>
                    <p>{missingPartialDetails(draft) ? partialWarning : partial ? "Usuń wcześniej przyjęte adresy przed ponowną wysyłką." : "Nie znamy wyniku poprzedniej próby."}</p>
                    {outcome === "PARTIAL" && !!attempt?.rejectedRecipients.length && <p className="tw-break-words">Odrzucone adresy: {attempt.rejectedRecipients.join(", ")}</p>}
                    {outcome === "PARTIAL" && !!attempt?.acceptedRecipients.length && <p className="tw-break-words">Przyjęte adresy: {attempt.acceptedRecipients.join(", ")}</p>}
                    <p>Powrót do szkicu nie wysyła wiadomości.</p>
                    <Form.Check id="duplicateRisk" checked={risk} onChange={e => setRisk(e.target.checked)}
                        label="Rozumiem, że przy ponownej wysyłce adresat może dostać wiadomość dwa razy." />
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="outline-primary" onClick={() => { setConfirming(false); setRisk(false); }}>Anuluj</Button>
                    <Button disabled={disabled || !risk} onClick={() => {
                        setConfirming(false);
                        setRisk(false);
                        resolve({ action: partial ? "BACK_TO_DRAFT" : "RESEND", confirmPossibleDuplicate: true });
                    }}>Potwierdzam powrót do szkicu</Button>
                </Modal.Footer>
            </Modal>
        </>, "tw-my-ps-8")}
        {draft.copyState === "PENDING" && <div className="tw-mt-ps-8">
            {draft.copyError}{" "}
            <Button variant="outline-primary" disabled={disabled} onClick={copy}>Ponów kopię</Button>
        </div>}
        {draft.copyState === "FAILED" && warn(<>
            Sprawdź kopię w Wysłanych. {draft.copyError || "PS nie mógł jej jednoznacznie potwierdzić."}
        </>, "", true)}
    </section>;
}
