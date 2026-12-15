import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";

export interface MailboxAddressChange {
    id: number;
    oldAddress: string;
    newAddress: string;
    /** IN_PROGRESS = trwa, UNCLEAR = do wyjaśnienia (nic nie skasowano), DONE = zakończona. */
    statusCode: "IN_PROGRESS" | "UNCLEAR" | "DONE";
    detail: string | null;
    startedAt: string;
    finishedAt: string | null;
}

export function changeMailboxAddress(id: number, address: string): Promise<MailboxAddressChange> {
    return ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}mailboxes/${id}/address`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
    });
}

export async function fetchAddressHistory(id: number): Promise<MailboxAddressChange[]> {
    const result = await ToolsFetch.fetchJsonWithSafeError(`${MainSetup.serverUrl}mailboxes/${id}/addressHistory`, {
        credentials: "include",
        cache: "no-store",
    });
    return result.changes;
}
