import React, { ButtonHTMLAttributes, ReactNode, useState } from "react";
import { Alert, Button, Form, Modal } from "react-bootstrap";
import { PsAppearance, psAlertBase, psAlertTone, psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import { missingPartialDetails, partialWarning, currentAttempt, DeliveryProof, deliveryTime, formatTime } from "./DeliveryProof";
import { DeliveryState } from "./DeliveryBadges";
import { AttemptOutcome, Dispatch, Resolution, stateLabel } from "./dispatchApi";

const outcomes: Record<AttemptOutcome, string> = {
    PRE_FAILURE: "nie udało się przygotować wiadomości",
    ACCEPTED: "serwer przyjął wiadomość",
    PARTIAL: "serwer przyjął tylko część adresatów",
    REJECTED: "serwer odrzucił wiadomość",
    UNKNOWN: "brak potwierdzenia wyniku",
};

/** Przycisk akcji: Bootstrap (legacy) albo natywny przycisk PS; `psClassName` dotyczy tylko wygladu ps. */
function Act({ appearance, variant = "primary", size, className, psClassName, ...rest }: {
    appearance: PsAppearance; variant?: "primary" | "outline-primary" | "outline-danger"; size?: "sm"; className?: string; psClassName?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className">) {
    const psClass = appearance === "ps" ? psButtonClass(variant) : undefined;
    return psClass ? <button type="button" className={psClassName ? `${psClass} ${psClassName}` : psClass} {...rest} />
        : <Button variant={variant} size={size} className={className} {...rest} />;
}

const clarifyPills = { PARTIAL: ["warning", "Częściowe przyjęcie"], REJECTED: ["failed", "Serwer odrzucił wiadomość"], UNKNOWN: ["warning", "Brak potwierdzenia wyniku"] } as const;
const outcomePills = { PRE_FAILURE: ["error", "Nie udało się przygotować wiadomości"], ACCEPTED: ["success", "Serwer przyjął wiadomość"] } as const;
const copyPills = { PENDING: ["info", "Trwa zapisywanie kopii"], OK: ["success", "Kopia zapisana w Wysłanych"], FAILED: ["warning", "Problem z potwierdzeniem kopii"] } as const;

export function DispatchStatus({ draft, disabled, resolve, copy, appearance = "legacy" }: {
    draft: Dispatch; disabled: boolean; resolve: (choice: Resolution) => void; copy: () => void; appearance?: PsAppearance;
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
    const ps = appearance === "ps";
    const pill = ([tone, text]: readonly [keyof typeof psTone, string]) => <span key={text} className={`${psStatusBase} ${psTone[tone]}`}>{text}</span>;
    // Ostrzezenie: Alert Bootstrapa albo (ps) jasny komunikat bez klas `alert-*`; wywolanie funkcji, nie komponent, wiec pola formularza nie traca fokusu.
    // `alert`: istotny blad oglaszany od razu (Alert Bootstrapa ma role="alert"); ostrzezenie z formularzem nie dostaje aktywnego regionu.
    const warn = (children: ReactNode, legacyClassName: string, psClassName = "", alert = false) => ps
        ? <div role={alert ? "alert" : undefined} className={`${psAlertBase} ${psAlertTone.warning} ${psClassName}`}><div className="tw-min-w-0 tw-flex-1">{children}</div></div>
        : <Alert variant="warning" className={legacyClassName}>{children}</Alert>;
    const pills = !ps ? [] : [
        draft.clarifyReason && pill(clarifyPills[draft.clarifyReason]),
        outcome && outcome in outcomePills && pill(outcomePills[outcome as keyof typeof outcomePills]),
        draft.copyState && draft.copyState in copyPills && pill(copyPills[draft.copyState as keyof typeof copyPills]),
    ].filter(Boolean);
    const head = <>
        {ps ? <DeliveryState state={draft.state} prefix />
            : <strong role="status">Wysyłka: {stateLabel[draft.state]}</strong>}
        {time && <> · {formatTime(time)}</>}
        {pills.length > 0 && <div className="tw-flex tw-flex-wrap tw-gap-ps-6 tw-my-ps-8">{pills}</div>}
    </>;
    return <section aria-label="Stan wysyłki" className="mb-3">
        {/* ps: jeden region status (stan, powod, kopia). Jest stabilny w obrebie biezacej proby (zmiana kopii PENDING -> OK/FAILED jest ogłaszana); DispatchView ma klucz próby i wersji, wiec nowa proba montuje komponent od nowa. Legacy: <strong role="status"> i Alert Bootstrapa bez zmian. */}
        {ps ? <div role="status">{head}</div> : head}
        {!clarify && draft.state !== "SENT" && draft.resolutionNote && <p className="tw-whitespace-pre-wrap">{draft.resolutionNote}</p>}
        <DeliveryProof item={draft} />
        {draft.lastError && warn(draft.lastError, "my-2", "tw-my-ps-8", true)}
        {!!draft.attempts?.length && <details className="small my-1">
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
                <Act appearance={appearance} disabled={disabled || waitingForCopy} aria-describedby={waitingForCopy ? "dispatch-copy-wait" : undefined}
                    onClick={() => partial ? setConfirming(true) : resolve({ action: "BACK_TO_DRAFT" })}>Wróć do szkicu</Act>
            </>}
            {(draft.clarifyReason === "UNKNOWN" || partial) && <>
                {!partial && <p>{outcome === "ACCEPTED" ? "Potwierdź wysyłkę na podstawie historii próby."
                    : "Nie wiadomo, czy wiadomość została wysłana. Sprawdź to u adresata lub w skrzynce."}</p>}
                {partial && <div className="tw-mt-ps-16">
                    <Act appearance={appearance} variant="outline-primary" disabled={disabled}
                        aria-expanded={manual} onClick={() => setManual(!manual)}>Uznaj za wysłane</Act>
                </div>}
                {(!partial || manual) && <>
                    <p className={ps ? "tw-my-ps-8" : "my-2"}>Ta decyzja zapisze wynik w PS. Nikomu nie wyśle wiadomości.</p>
                    <Form.Group controlId="basis">
                        <Form.Label>Podstawa potwierdzenia wysyłki</Form.Label>
                        <Form.Control required maxLength={2000} value={basis} onChange={e => setBasis(e.target.value)}
                            placeholder="Np. adresat potwierdził odbiór telefonicznie" />
                    </Form.Group>
                    <Form.Group controlId="sentAt" className="my-2">
                        <Form.Label>Rzeczywista data i godzina wysyłki</Form.Label>
                        <Form.Control type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
                    </Form.Group>
                    <Act appearance={appearance} disabled={disabled || !basis.trim() || !(sentAt.getTime() <= Date.now())}
                        onClick={() => resolve({ action: "CONFIRM_SENT", basis: basis.trim(), sentAt: sentAt.toISOString() })}>
                        Potwierdź wysłanie
                    </Act>
                </>}
                {!partial && draft.copyState === "NONE" && outcome !== "ACCEPTED" && <div className="mt-3 border-top pt-2">
                    <Act appearance={appearance} variant="outline-danger" disabled={disabled}
                        onClick={() => setConfirming(true)}>Przywróć szkic do ponownej wysyłki</Act>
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
                    <Act appearance={appearance} variant="outline-primary" onClick={() => { setConfirming(false); setRisk(false); }}>Anuluj</Act>
                    <Act appearance={appearance} disabled={disabled || !risk} onClick={() => {
                        setConfirming(false);
                        setRisk(false);
                        resolve({ action: partial ? "BACK_TO_DRAFT" : "RESEND", confirmPossibleDuplicate: true });
                    }}>Potwierdzam powrót do szkicu</Act>
                </Modal.Footer>
            </Modal>
        </>, "my-2", "tw-my-ps-8")}
        {draft.copyState === "OK" && !ps && <div>Kopia zapisana w Wysłanych.</div>}
        {draft.copyState === "PENDING" && <div className={ps ? "tw-mt-ps-8" : "mt-2"}>
            {draft.copyError || (ps ? "" : "Trwa zapisywanie kopii w Wysłanych.")}{" "}
            <Act appearance={appearance} size="sm" variant="outline-primary" disabled={disabled} onClick={copy}>Ponów kopię</Act>
        </div>}
        {draft.copyState === "FAILED" && warn(<>
            Sprawdź kopię w Wysłanych. {draft.copyError || "PS nie mógł jej jednoznacznie potwierdzić."}
        </>, "", "", true)}
    </section>;
}
