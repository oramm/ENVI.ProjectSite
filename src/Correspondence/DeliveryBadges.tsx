import React from "react";
import { psStatusBase, psTone } from "../View/psAppearance";
import { DispatchSummary, stateLabel } from "./dispatchApi";

const tones = { DRAFT: "draft", SENDING: "sending", SENT: "sent", TO_CLARIFY: "clarify" } as const;
const copies = { FAILED: "Błąd kopii", PENDING: "Kopia w toku", OK: "Kopia zapisana" };

export function DeliveryState({ state, prefix = false }: { state: DispatchSummary["state"]; prefix?: boolean }) {
    return <span className={psStatusBase + " " + psTone[tones[state]]}>
        {prefix ? "Wysyłka: " : <span className="visually-hidden">Wysyłka: </span>}{stateLabel[state]}
    </span>;
}

export function DeliveryBadges({ delivery }: { delivery: Pick<DispatchSummary, "state" | "copyState"> }) {
    const { state, copyState } = delivery;
    return <>
        <DeliveryState state={state} />
        {copyState && copyState !== "NONE" && <span className={psStatusBase + " " + (copyState === "FAILED" ? psTone.error : copyState === "OK" ? psTone.success : psTone.draft)}>
            {copies[copyState]}
        </span>}
    </>;
}
