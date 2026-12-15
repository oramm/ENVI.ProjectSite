import React, { useMemo, useState } from "react";
import { Alert, Button, Col, Nav, Row } from "react-bootstrap";
import { useSearchParams } from "react-router-dom";
import { MailMessageData } from "../../Typings/bussinesTypes";
import FilterableTable from "../View/Resultsets/FilterableTable/FilterableTable";
import { CorrespondenceRepository, MailFolder, syncMailboxes } from "./correspondenceApi";
import { makeCorrespondenceFilterBody } from "./CorrespondenceFilterBody";
import { MessageView } from "./MessageView";

const FOLDERS: { key: MailFolder | "DRAFTS"; label: string }[] = [
    { key: "INBOX", label: "Odebrane" },
    { key: "SENT", label: "Wysłane" },
    { key: "DRAFTS", label: "Szkice" },
    { key: "ATTENTION", label: "Wymagające reakcji" },
];

const hhmm = (date: Date) => date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
const toNumber = (value: string | number | null | undefined) => (value !== null && value !== undefined && value !== "" && !Number.isNaN(Number(value)) ? Number(value) : undefined);

/** Najstarszy udany przebieg synchronizacji z podanych skrzynek (null = którejś jeszcze nie synchronizowano). */
function oldestRun(runs: (string | null | undefined)[]): Date | null {
    if (runs.length === 0 || runs.some(run => !run)) return null;
    return new Date(Math.min(...runs.map(run => new Date(run!).getTime())));
}

export default function CorrespondencePage({ embedded = false, contractId }: { embedded?: boolean; contractId?: number }) {
    const [params] = useSearchParams();
    const [folder, setFolder] = useState<MailFolder | "DRAFTS">("INBOX");
    const [selected, setSelected] = useState<MailMessageData | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [syncing, setSyncing] = useState(false);
    const [syncError, setSyncError] = useState("");
    const [syncedAt, setSyncedAt] = useState<Date | null>(null);
    const [mailboxProblems, setMailboxProblems] = useState<string[]>([]);
    const [remaining, setRemaining] = useState(0);

    const scope = useMemo(() => ({
        mailboxId: toNumber(params.get("mailboxId")),
        projectOurId: params.get("projectOurId") || undefined,
        contractId: contractId ?? toNumber(params.get("contractId")),
        caseId: toNumber(params.get("caseId")),
    }), [params, contractId]);
    const hasProjectScope = !!(scope.projectOurId || scope.contractId || scope.mailboxId);

    // Czas i błędy skrzynek bierzemy z samej listy - ekran nie synchronizuje się sam przy otwarciu.
    const repository = useMemo(() => new CorrespondenceRepository(items => {
        const boxes = new Map(items.filter(item => item._mailbox).map(item => [item._mailbox!.id, item._mailbox!]));
        setSyncedAt(oldestRun([...boxes.values()].map(box => box.lastRunAt)));
        setMailboxProblems([...boxes.values()].filter(box => box.lastError).map(box => `${box.address}: ${box.lastError}`));
    }), []);
    const FilterBody = useMemo(() => makeCorrespondenceFilterBody({ showProject: !hasProjectScope, showToReview: folder === "SENT" }), [hasProjectScope, folder]);
    const fixedCriteria = useMemo(() => ({ ...scope, folder }), [scope, folder]);

    async function refresh() {
        setSyncing(true);
        setSyncError("");
        try {
            const result = await syncMailboxes();
            setSyncedAt(oldestRun(result.mailboxes.map(box => box.lastRunAt)) ?? new Date());
            setMailboxProblems(result.mailboxes.filter(box => box.error).map(box => `${box.address}: ${box.error}`));
            setRemaining(result.remaining);
            setRefreshKey(key => key + 1);
        } catch (e) {
            setSyncError(e instanceof Error ? e.message : "Nie udało się pobrać nowej poczty.");
        } finally { setSyncing(false); }
    }

    return (
        <div className={embedded ? "" : "container-fluid py-3"}>
            {!embedded && <h2 className="h4">Korespondencja</h2>}
            <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
                <Button size="sm" variant="outline-primary" disabled={syncing} onClick={() => void refresh()}>{syncing ? "Odświeżam…" : "Odśwież"}</Button>
                <small className="text-muted">{syncedAt ? `Zsynchronizowano ${hhmm(syncedAt)}` : "Brak informacji o ostatniej synchronizacji"}</small>
                {remaining > 0 && <small className="text-muted">Jest jeszcze więcej poczty do pobrania - kliknij „Odśwież” ponownie.</small>}
            </div>
            {syncError && <Alert variant="warning">{syncError}</Alert>}
            {mailboxProblems.length > 0 && <Alert variant="warning">Nie udało się pobrać poczty ze skrzynki: {mailboxProblems.join("; ")}</Alert>}
            <Nav variant="tabs" activeKey={folder} onSelect={key => { setFolder(key as MailFolder | "DRAFTS"); setSelected(null); }} className="mb-3">
                {FOLDERS.map(item => <Nav.Item key={item.key}><Nav.Link eventKey={item.key}>{item.label}</Nav.Link></Nav.Item>)}
            </Nav>
            {folder === "DRAFTS"
                ? <p className="text-muted">Szkice pism powstają w PS od etapu wysyłki (POCZTA_PROJEKTU-3).</p>
                : <Row className="g-3">
                    <Col xs={12} lg={5}>
                        <FilterableTable<MailMessageData>
                            key={`${folder}-${refreshKey}`}
                            id={`correspondence-${folder}-${JSON.stringify(scope)}`}
                            repository={repository}
                            fixedCriteria={fixedCriteria}
                            searchOnMount
                            isDeletable={false}
                            showTableHeader={false}
                            FilterBodyComponent={FilterBody}
                            onRowClick={setSelected}
                            tableStructure={[{
                                renderTdBody: item => <div>
                                    <div className="d-flex justify-content-between gap-2"><strong className="text-truncate">{item.subject || "(bez tematu)"}</strong>
                                        <small className="text-muted text-nowrap">{new Date(item.date).toLocaleDateString("pl-PL")}</small></div>
                                    <small className="d-block text-truncate">{folder === "SENT" ? `Do: ${item.to}` : item.from}</small>
                                    <small className="text-muted">
                                        {item._mailbox?.projectOurId ?? item._mailbox?.address}
                                        {item.hasAttachments && " · załącznik"}
                                        {!!item.messagesInThread && item.messagesInThread > 1 && ` · ${item.messagesInThread} wiadomości`}
                                        {item._letters?.map(letter => ` · pismo ${letter.number}`)}
                                        {item._case && " · sprawa"}
                                    </small>
                                </div>,
                            }]}
                        />
                    </Col>
                    <Col xs={12} lg={7}>
                        {selected ? <MessageView messageId={selected.id} scope={selected._mailbox} onChanged={() => setRefreshKey(key => key + 1)} />
                            : <p className="text-muted">Wybierz wiadomość z listy.</p>}
                    </Col>
                </Row>}
        </div>
    );
}
