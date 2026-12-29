import { ScreenTitle } from "../../React/MainWindow/ScreenTitle";
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Container, Form, Modal, Spinner, Tab, Table, Tabs } from '../../View/ui';
import { BankMatchingCandidate, BankTransfer, DuplicateGroup, PendingBankTransfer, WadiumMatchResult } from '../../../Typings/bussinesTypes';
import FilterableTable from '../../View/Resultsets/FilterableTable/FilterableTable';
import { IncrementalRows } from '../../View/Resultsets/FilterableTable/IncrementalRows';
import ConfirmModal from '../../View/Modals/ConfirmModal';
import AllocationModal from './AllocationModal';
import BankStatementsTab from './BankStatementsTab';
import DecisionQueue from './DecisionQueue';
import { BankTransferFilterBody } from './BankTransferFilterBody';
import {
    bankTransfersRepository, createAllocation, dismissTransfer, fetchBankStatementImport, fetchDuplicates, fetchPendingTransfers,
    fetchStatements, fetchWadiumMatches, restoreTransfer, StatementCoverage, UploadPreview, uploadBankStatement,
} from './BankSyncController';
import { BankTransferDescription, fmt, fmtDate, fmtPeriod, StatementGapAlert } from './BankSyncViews';

// Wiersze są gotowe po pobraniu; stała funkcja, bo nowa uruchamiałaby przygotowanie przy każdym rysowaniu.
const ROWS_READY = { prepare: () => {} };

function DirectionBadge({ direction }: { direction: BankTransfer['direction'] }) {
    return direction === 'IN' ? <Badge bg="success">Wpływ</Badge> : <Badge bg="secondary">Wydatek</Badge>;
}

function StatusBadge({ status }: { status: BankTransfer['matchingStatus'] }) {
    const labels = {
        UNMATCHED: ['secondary', 'Bez przypisania'],
        PROPOSED: ['warning', 'Propozycja'],
        CONFIRMED: ['success', 'Przypisany'],
        MANUAL: ['light', 'Poza kolejką'],
    };
    const [bg, label] = labels[status];
    return <Badge bg={bg} text={bg === 'light' || bg === 'warning' ? 'dark' : undefined}>{label}</Badge>;
}

function TransferRow({ transfer }: { transfer: BankTransfer }) {
    return <tr>
        <td><BankTransferDescription transfer={transfer} /></td>
        <td><DirectionBadge direction={transfer.direction} /></td>
        <td><StatusBadge status={transfer.matchingStatus} /></td>
    </tr>;
}

function transferTableHeader() {
    return <thead><tr><th>Przelew</th><th>Kierunek</th><th>Status</th></tr></thead>;
}

function TransfersTab({ onManage, onRestore, refreshKey, busy }: {
    onManage: (transfer: BankTransfer) => void;
    onRestore: (transfer: BankTransfer) => void;
    refreshKey: number;
    busy: boolean;
}) {
    return <FilterableTable<BankTransfer>
        key={refreshKey}
        id="bankTransfers"
        title=""
        repository={bankTransfersRepository}
        FilterBodyComponent={BankTransferFilterBody}
        isDeletable={false}
        isCopyable={false}
        searchOnMount
        snapshotMode="criteria-only"
        incrementalRows={ROWS_READY}
        tableStructure={[
            { header: 'Przelew', renderTdBody: transfer => <BankTransferDescription transfer={transfer} />, colMd: 6 },
            { header: 'Kierunek', renderTdBody: transfer => <DirectionBadge direction={transfer.direction} />, colMd: 2 },
            { header: 'Status', renderTdBody: transfer => <StatusBadge status={transfer.matchingStatus} />, colMd: 2 },
            { header: '', renderTdBody: transfer => <div className="tw-flex tw-flex-wrap tw-gap-1">
                <Button size="sm" variant="outline-secondary" onClick={() => onManage(transfer)}>Przypisania</Button>
                {transfer.canRestoreToQueue && <Button size="sm" variant="outline-primary" disabled={busy}
                    onClick={() => onRestore(transfer)}>Przywróć do kolejki</Button>}
            </div>, colMd: 2 },
        ]}
    />;
}

// memo: zmiana zakładki rysuje cały ekran, a setki grup się przy tym nie zmieniają.
const DuplicatesTab = React.memo(function DuplicatesTab() {
    const [groups, setGroups] = useState<(DuplicateGroup & { id: number })[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const loaded = useRef(false);

    useEffect(() => {
        if (loaded.current) return;
        loaded.current = true;
        setLoading(true);
        fetchDuplicates()
            .then(items => setGroups(items.map((group, id) => ({ ...group, id }))))
            .catch(e => setError(e instanceof Error ? e.message : 'Błąd'))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="tw-text-center tw-py-6"><Spinner animation="border" /></div>;
    if (error) return <Alert variant="danger">{error}</Alert>;
    if (groups.length === 0) return <Alert variant="success">Brak duplikatów przelewów.</Alert>;

    return (
        <div>
            <Alert variant="warning" className="tw-mb-4">
                Znaleziono <strong>{groups.length}</strong> grup potencjalnych duplikatów.
            </Alert>
            {/* content-visibility: ponowne pokazanie zakładki układa tylko grupy widoczne na ekranie, nie setki tabel. */}
            <IncrementalRows id="bankDuplicates" rows={groups} prepare={ROWS_READY.prepare} searchPending={false}
                resultNumber={1} activeRowId="" className="" renderRow={group => (
                <div key={`${group.type}-${group.signal}`} className="tw-mb-6 tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-4 [contain-intrinsic-size:auto_220px] [content-visibility:auto]">
                    <div className="tw-mb-2">
                        <Badge bg={group.type === 'COUNTERPARTY' ? 'primary' : 'warning'} className="tw-mr-2">
                            {group.type === 'COUNTERPARTY' ? 'Kontrahent + kwota' : 'Nr faktury'}
                        </Badge>
                        <strong className="[overflow-wrap:anywhere]">{group.signal}</strong>
                        <span className="tw-text-ps-text-secondary tw-ml-2">({group.transfers.length} przelewy)</span>
                    </div>
                    <Table size="sm" className="tw-mb-0">
                        {transferTableHeader()}
                        <tbody>
                            {group.transfers.map(t => <TransferRow key={t.id} transfer={t} />)}
                        </tbody>
                    </Table>
                </div>
            )} />
        </div>
    );
});

/* ------------------------------------------------------------------ */
/* Wadium tab                                                           */
/* ------------------------------------------------------------------ */

function WadiumTab() {
    const [matches, setMatches] = useState<WadiumMatchResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const loaded = useRef(false);

    useEffect(() => {
        if (loaded.current) return;
        loaded.current = true;
        setLoading(true);
        fetchWadiumMatches()
            .then(setMatches)
            .catch(e => setError(e instanceof Error ? e.message : 'Błąd'))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="tw-text-center tw-py-6"><Spinner animation="border" /></div>;
    if (error) return <Alert variant="danger">{error}</Alert>;
    if (matches.length === 0) return <Alert variant="info">Brak wadiów gotówkowych do weryfikacji.</Alert>;

    const returned = matches.filter(m => m.isReturned);
    const pending  = matches.filter(m => !m.isReturned);

    return (
        <div>
            <p className="tw-text-ps-text-secondary tw-mb-4">
                Wadium gotówkowe: <strong>{matches.length}</strong>
                &nbsp;|&nbsp; Zwrócone: <strong>{returned.length}</strong>
                &nbsp;|&nbsp; Oczekują zwrotu: <strong>{pending.length}</strong>
            </p>

            {matches.map(m => {
                const bond = m.bond;
                return (
                    <div key={bond.id} className="tw-mb-6 tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-4">
                        <div className="tw-flex tw-flex-wrap tw-gap-2 tw-justify-between tw-items-start tw-mb-2">
                            <div>
                                <strong>{bond.offerAlias ?? 'Oferta'}</strong>
                                <span className="tw-ml-2 tw-text-ps-text-secondary">Wadium</span>
                            </div>
                            <div className="tw-flex tw-flex-wrap tw-gap-2 tw-items-center">
                                <span className="tw-font-ps-semibold">{fmt(bond.value)}</span>
                                {m.isReturned
                                    ? <Badge bg="success">Zwrócone</Badge>
                                    : <Badge bg="warning" text="dark">Do zwrotu</Badge>
                                }
                                <Badge bg="secondary">{bond.status}</Badge>
                            </div>
                        </div>
                        {bond.expiryDate && (
                            <small className="tw-text-ps-text-secondary tw-block tw-mb-2">Ważne do: {fmtDate(bond.expiryDate)}</small>
                        )}
                        {m.matchingTransfers.length === 0
                            ? <Alert variant="secondary" className="tw-py-1 tw-mb-0 tw-text-ps-sm">
                                Brak pasujących przelewów przychodzących z "wadium" w opisie.
                              </Alert>
                            : <>
                                <small className="tw-text-ps-text-secondary tw-font-ps-semibold tw-block tw-mb-1">
                                    Pasujące przelewy ({m.matchingTransfers.length}):
                                </small>
                                <Table size="sm" className="tw-mb-0">
                                    {transferTableHeader()}
                                    <tbody>
                                        {m.matchingTransfers.map(t => <TransferRow key={t.id} transfer={t} />)}
                                    </tbody>
                                </Table>
                              </>
                        }
                    </div>
                );
            })}
        </div>
    );
}


const IMPORT_POLL_TIMEOUT_MS = 5 * 60 * 1000;

function UploadModal({ onHide, onUploaded, onShowPending }: {
    onHide: () => void;
    onUploaded: () => void;
    onShowPending: (statementId: number) => void;
}) {
    const [file, setFile] = useState<File>();
    const [uploading, setUploading] = useState(false);
    const [pollingTimedOut, setPollingTimedOut] = useState(false);
    const [preview, setPreview] = useState<UploadPreview>();
    const [error, setError] = useState('');
    const pendingUpload = useRef<AbortController>();

    useEffect(() => () => pendingUpload.current?.abort(), []);

    async function upload() {
        if (!file || pendingUpload.current || pollingTimedOut) return;
        const request = new AbortController();
        const { signal } = request;
        pendingUpload.current = request;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        setUploading(true);
        setError('');
        try {
            const { jobId } = await uploadBankStatement(file);
            if (signal.aborted) return;
            timeout = setTimeout(() => {
                request.abort();
                setPollingTimedOut(true);
                setUploading(false);
            }, IMPORT_POLL_TIMEOUT_MS);
            signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });

            let networkFailures = 0;
            while (!signal.aborted) {
                let job;
                try {
                    job = await fetchBankStatementImport(jobId, signal);
                    networkFailures = 0;
                } catch (error) {
                    if (signal.aborted) return;
                    if ((error instanceof Error && 'status' in error) || ++networkFailures >= 3) throw error;
                }

                if (signal.aborted) return;
                if (job?.status === 'done') {
                    setPreview(job.result);
                    onUploaded();
                    return;
                }
                if (job?.status === 'failed') throw new Error(job.error);
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        } catch (e) {
            if (!signal.aborted) setError(e instanceof Error ? e.message : 'Nie udało się wgrać wyciągu.');
        } finally {
            clearTimeout(timeout);
            pendingUpload.current = undefined;
            if (!signal.aborted) setUploading(false);
        }
    }

    const summary = preview ? [
        ['Operacje w pliku', preview.total + preview.alreadyKnown],
        ['Już znane z wcześniejszych wyciągów', preview.alreadyKnown],
        ['Nowe operacje', preview.total],
        ['Wpływy przypisane automatycznie', preview.incomeMatched],
        ['Wpływy czekające na decyzję', preview.incomePending],
        ['Przelewy własne', preview.ownTransfers],
        ['Wydatki', preview.expenses],
        ['Opłaty bankowe', preview.fees],
        ...(preview.otherIncoming ? [['Pozostałe wpływy poza kolejką', preview.otherIncoming]] : []),
    ] : [];

    return <Modal show onHide={uploading ? undefined : onHide}>
        <Modal.Header closeButton={!uploading}>
            <Modal.Title>{preview ? 'Wyciąg wgrany' : 'Wgraj wyciąg bankowy'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
            {error && <Alert variant="danger">{error}</Alert>}
            {pollingTimedOut && <Alert variant="warning">Wgrywanie trwa dłużej niż zwykle. Sprawdź za chwilę zakładkę Wyciągi.</Alert>}
            {uploading && <p role="status">Wgrywam wyciąg...</p>}
            {preview ? <>
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">{file?.name} · okres {fmtPeriod(preview)}</p>
                <Table size="sm">
                    <tbody>{summary.map(([label, value], index) => <tr key={label} className={index === 2 || index === 4 ? 'tw-font-ps-bold' : ''}>
                        <th className={index === 2 || index === 4 ? 'tw-pl-2' : 'tw-font-ps-normal'} scope="row">{label}</th>
                        <td className="tw-text-right">{value}</td>
                    </tr>)}</tbody>
                </Table>
                {!!preview.needsReview && <Alert variant="warning">
                    <details>
                        <summary>Nowe operacje do sprawdzenia: {preview.needsReview}</summary>
                        <ul className="tw-mb-1">
                            {preview.reviewOperations?.map(op => <li key={op.fileOperationNumber}>
                                Poz. {op.fileOperationNumber} w pliku, {fmtDate(op.execDate)}, {fmt(op.direction === 'OUT' ? -op.amount : op.amount, op.currency)}
                            </li>)}
                        </ul>
                        <p className="tw-mb-0">Mogą to być te same operacje co wcześniej zapisane, z inną datą. System nie przypina ich do faktur automatycznie - sprawdź je w kolejce „Do decyzji”.</p>
                    </details>
                </Alert>}
                <StatementGapAlert gaps={preview.gaps} afterUpload />
            </> : !pollingTimedOut && <Form.Group controlId="bank-statement-file">
                <Form.Label>Plik XML z PKO BP</Form.Label>
                <Form.Control type="file" accept=".xml" disabled={uploading}
                    onChange={event => setFile((event.target as HTMLInputElement).files?.[0])} />
            </Form.Group>}
        </Modal.Body>
        <Modal.Footer>
            <Button variant="secondary" onClick={onHide} disabled={uploading}>{preview || pollingTimedOut ? 'Zamknij' : 'Anuluj'}</Button>
            {!preview && !pollingTimedOut && <Button onClick={upload} disabled={!file || uploading}>Wgraj wyciąg</Button>}
            {preview && !!(preview.incomePending || preview.needsReview) && <Button onClick={() => onShowPending(preview.statementId)}>
                Przejdź do decyzji{!preview.needsReview && ` (${preview.incomePending})`}
            </Button>}
        </Modal.Footer>
    </Modal>;
}

export default function BankSyncSearch({ title }: { title: string }) {
    const [showUpload, setShowUpload] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [queueKey, setQueueKey] = useState(0);
    const [activeTab, setActiveTab] = useState('pending');
    const [statementId, setStatementId] = useState('');
    const [coverage, setCoverage] = useState<StatementCoverage[]>();
    const [transfers, setTransfers] = useState<PendingBankTransfer[]>();
    const [coverageError, setCoverageError] = useState('');
    const [queueError, setQueueError] = useState('');
    const [managed, setManaged] = useState<BankTransfer>();
    const [dismissal, setDismissal] = useState<PendingBankTransfer>();
    const [busy, setBusy] = useState<number | null>(null);
    const [notice, setNotice] = useState<{ error?: boolean; text: string }>();
    const running = useRef(false);

    useEffect(() => { document.title = title; }, [title]);

    useEffect(() => {
        let active = true;
        setCoverageError('');
        setQueueError('');
        fetchPendingTransfers().then(items => { if (active) setTransfers(items); }).catch((error: Error) => {
            if (active) { setTransfers(undefined); setQueueError(error.message); }
        });
        fetchStatements().then(items => { if (active) setCoverage(items); }).catch((error: Error) => {
            if (active) { setCoverage(undefined); setCoverageError(error.message); }
        });
        return () => { active = false; };
    }, [refreshKey]);

    function refresh() {
        setRefreshKey(key => key + 1);
    }

    function showPending(id: number) {
        setShowUpload(false);
        setStatementId(String(id));
        setQueueKey(key => key + 1);
        setActiveTab('pending');
    }

    function reportAssignment(amount: number, requested: number, remaining?: number) {
        const parts = [`Przypisano ${fmt(amount)}.`];
        if (amount < requested) parts.push('Kwotę ograniczono do pozostałej należności faktury.');
        if (remaining) parts.push(`Pozostałe ${fmt(remaining)} czeka w kolejce „Do decyzji”.`);
        setNotice({ text: parts.join(' ') });
    }

    async function changeTransfer(id: number, action: () => Promise<void>) {
        if (running.current) return;
        running.current = true;
        setBusy(id);
        setNotice(undefined);
        try {
            await action();
        } finally {
            // The remounted list must not reuse an in-flight search from before the decision.
            await Promise.allSettled(bankTransfersRepository.pendingRequests.values());
            refresh();
            running.current = false;
            setBusy(null);
        }
    }

    function reportDecisionError(error: unknown) {
        setNotice({ error: true, text: error instanceof Error ? error.message : 'Nie udało się zapisać decyzji' });
    }

    function approve(transfer: PendingBankTransfer, candidate: BankMatchingCandidate) {
        void changeTransfer(transfer.id, async () => {
            const result = await createAllocation(transfer.id, {
                invoiceId: candidate.invoiceId, amount: transfer.remainingAmount, expectedRemaining: transfer.remainingAmount,
            });
            reportAssignment(result.allocatedAmount, transfer.remainingAmount, result.transferRemaining);
        }).catch(reportDecisionError);
    }

    function restore(transfer: BankTransfer) {
        void changeTransfer(transfer.id, async () => {
            await restoreTransfer(transfer.id);
            setNotice({ text: 'Wpływ wrócił do kolejki „Do decyzji”.' });
        }).catch(reportDecisionError);
    }

    return <Container className="tw-mt-4">
        <div className="tw-flex tw-flex-wrap tw-gap-2 tw-justify-between tw-items-center tw-mb-4">
            <ScreenTitle title={title} />
            <Button variant="outline-primary" onClick={() => setShowUpload(true)}>Wgraj wyciąg (plik z PKO BP)</Button>
        </div>
        {notice && <Alert variant={notice.error ? 'danger' : 'success'} dismissible onClose={() => setNotice(undefined)}>{notice.text}</Alert>}
        {showUpload && <UploadModal onHide={() => setShowUpload(false)} onUploaded={refresh} onShowPending={showPending} />}
        {managed && <AllocationModal transfer={managed} onHide={() => setManaged(undefined)}
            onChanged={refresh} onAssigned={reportAssignment} />}
        {dismissal && <ConfirmModal show lockWhileWaiting onClose={() => setDismissal(undefined)}
            title={dismissal.importNeedsReview ? 'Zakończyć sprawdzanie operacji?' : 'Usuń wpływ z kolejki?'}
            prompt={<>
                <BankTransferDescription transfer={dismissal} amount={dismissal.direction === 'OUT' ? -dismissal.remainingAmount : dismissal.remainingAmount} />
                {!dismissal.importNeedsReview && <p className="tw-mt-4 tw-mb-0">Wpływ można później przywrócić na zakładce „Wszystkie przelewy”.
                    Jeśli ma przypisane wpłaty, trzeba je najpierw odpiąć.</p>}
            </>}
            confirmLabel={dismissal.importNeedsReview ? 'Zakończ sprawdzanie' : 'Usuń z kolejki'}
            onConfirm={() => changeTransfer(dismissal.id, async () => {
                await dismissTransfer(dismissal.id, dismissal.remainingAmount, dismissal.importNeedsReview ? dismissal.operationHash : undefined);
                setNotice({ text: dismissal.importNeedsReview ? 'Sprawdzanie operacji zakończone.' : 'Wpływ został usunięty z kolejki decyzji.' });
            })} />}
        <Tabs activeKey={activeTab} onSelect={key => {
            if (key === 'statements') refresh();
            if (key) setActiveTab(key);
        }} className="tw-mb-4" mountOnEnter>
            <Tab eventKey="pending" title={transfers ? `Do decyzji (${transfers.length})` : 'Do decyzji'}>
                {queueError ? <Alert variant="danger">{queueError}</Alert> : !transfers ? <Spinner animation="border" /> :
                    <DecisionQueue key={queueKey} transfers={transfers} statements={coverage?.flatMap(account => account.statements) ?? []}
                        statementId={statementId} onStatementChange={setStatementId} onManage={setManaged}
                        onApprove={approve} onDismiss={setDismissal} busy={busy} />}
            </Tab>
            <Tab eventKey="transfers" title="Wszystkie przelewy" unmountOnExit>
                <TransfersTab onManage={setManaged} onRestore={restore} refreshKey={refreshKey} busy={busy !== null} />
            </Tab>
            <Tab eventKey="statements" title="Wyciągi">
                {coverageError ? <Alert variant="danger">{coverageError}</Alert> : !coverage ? <Spinner animation="border" /> :
                    !coverage.length ? <p className="tw-text-ps-text-secondary">Brak wgranych wyciągów.</p> : coverage.map(account =>
                        <section key={account.accountNumber} className="tw-mb-6">
                            {coverage.length > 1 && <h5>Rachunek …{account.accountNumber.slice(-8)}</h5>}
                            <BankStatementsTab coverage={account} onShowPending={showPending} />
                        </section>)}
            </Tab>
            <Tab eventKey="duplicates" title="Duplikaty"><DuplicatesTab key={refreshKey} /></Tab>
            <Tab eventKey="wadium" title="Wadium"><WadiumTab key={refreshKey} /></Tab>
        </Tabs>
    </Container>;
}
