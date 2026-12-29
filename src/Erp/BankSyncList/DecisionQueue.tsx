import React, { useState } from 'react';
import { Badge, Button, Form, Table } from '../../View/ui';
import { BankMatchingCandidate, BankStatement, PendingBankTransfer } from '../../../Typings/bussinesTypes';
import { BankTransferDescription, fmt, fmtDate, fmtPeriod, stackedCell, stackedRow } from './BankSyncViews';

function category(transfer: PendingBankTransfer) {
    if (transfer.importNeedsReview) return 'review';
    if (transfer.matchingStatus !== 'PROPOSED') return 'none';
    return transfer.matchingCandidates.length > 1 ? 'choice' : 'proposal';
}

const labels = { proposal: 'Propozycja', choice: 'Do wyboru', none: 'Bez propozycji', review: 'Do sprawdzenia' };

function signedRemainingAmount(transfer: PendingBankTransfer) {
    return transfer.direction === 'OUT' ? -transfer.remainingAmount : transfer.remainingAmount;
}

function CandidateDescription({ candidate }: { candidate: BankMatchingCandidate }) {
    const numberMatch = candidate.flags?.includes('INVOICE_NUMBER');
    const amountMatch = candidate.flags?.includes('EQUAL_AMOUNT');
    const paid = candidate.grossAmount !== undefined && candidate.remainingAmount !== undefined
        ? candidate.grossAmount - candidate.remainingAmount : 0;
    const correction = candidate.grossAmount === undefined || candidate.originalAmount === undefined
        ? 0 : Math.round((candidate.grossAmount - candidate.originalAmount) * 100) / 100;
    return <>
        <strong>Faktura {candidate.invoiceNumber}</strong>
        {candidate.entityName && ` · ${candidate.entityName}`}
        {candidate.contractNumber && ` · umowa ${candidate.contractNumber}`}
        {candidate.originalAmount !== undefined && candidate.grossAmount !== undefined && correction !== 0 && <div>
            Należność z korektami {fmt(candidate.originalAmount)} {correction < 0 ? '−' : '+'}{' '}
            {fmt(Math.abs(correction))} = <strong>{fmt(candidate.grossAmount)}</strong>
        </div>}
        <div>
            {candidate.remainingAmount !== undefined && <>Do zapłaty <strong>{fmt(candidate.remainingAmount)}</strong></>}
            {candidate.paymentDeadline && ` · termin ${fmtDate(candidate.paymentDeadline)}`}
            {paid > 0 && ` · wpłacono już ${fmt(paid)}`}
        </div>
        {(numberMatch || amountMatch) && <div className="tw-text-ps-text-secondary tw-text-ps-sm">
            {[numberMatch && 'Numer faktury zgadza się z danymi przelewu', amountMatch && 'Kwota odpowiada pozostałej należności']
                .filter(Boolean).join('. ')}.
        </div>}
    </>;
}

interface QueueProps {
    transfers: PendingBankTransfer[];
    statements: BankStatement[];
    statementId: string;
    onStatementChange: (value: string) => void;
    onManage: (transfer: PendingBankTransfer) => void;
    onApprove: (transfer: PendingBankTransfer, candidate: BankMatchingCandidate) => void;
    onDismiss: (transfer: PendingBankTransfer) => void;
    busy: number | null;
}

export default function DecisionQueue({
    transfers, statements, statementId, onStatementChange, onManage, onApprove, onDismiss, busy,
}: QueueProps) {
    const [kind, setKind] = useState('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [search, setSearch] = useState('');
    const text = search.trim().toLocaleLowerCase('pl-PL');
    const rows = transfers.filter(transfer => {
        return (!statementId || transfer.bankStatementId === Number(statementId))
            && (kind === 'all' || category(transfer) === kind)
            && (!dateFrom || transfer.execDate >= dateFrom)
            && (!dateTo || transfer.execDate <= dateTo)
            && (!text || [transfer.counterpartyName, transfer.title, fmt(signedRemainingAmount(transfer), transfer.currency),
                String(transfer.remainingAmount), String(signedRemainingAmount(transfer))]
                .some(value => value?.toLocaleLowerCase('pl-PL').includes(text)));
    });
    const counts = { proposal: 0, choice: 0, none: 0, review: 0 };
    for (const row of rows) counts[category(row)]++;

    return <>
        <div className="tw-grid sm:tw-flex sm:tw-flex-wrap tw-gap-4 tw-mb-4">
            <Form.Group controlId="bank-queue-kind">
                <Form.Label>Pokaż</Form.Label>
                <Form.Select size="sm" value={kind} onChange={event => setKind(event.target.value)}>
                    <option value="all">Wszystkie do decyzji</option>
                    <option value="proposal">Z propozycją</option>
                    <option value="choice">Do wyboru z kilku faktur</option>
                    <option value="none">Bez propozycji</option>
                    <option value="review">Do sprawdzenia</option>
                </Form.Select>
            </Form.Group>
            <Form.Group controlId="bank-queue-statement">
                <Form.Label>Z wyciągu</Form.Label>
                <Form.Select size="sm" value={statementId} onChange={event => onStatementChange(event.target.value)}>
                    <option value="">Wszystkie wyciągi</option>
                    {statements.map(statement => <option key={statement.id} value={statement.id}>{fmtPeriod(statement)}</option>)}
                </Form.Select>
            </Form.Group>
            <Form.Group controlId="bank-queue-date-from">
                <Form.Label>Data przelewu od</Form.Label>
                <Form.Control size="sm" type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} />
            </Form.Group>
            <Form.Group controlId="bank-queue-date-to">
                <Form.Label>do</Form.Label>
                <Form.Control size="sm" type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} />
            </Form.Group>
            <Form.Group controlId="bank-queue-search">
                <Form.Label>Szukaj kontrahenta, tytułu lub kwoty</Form.Label>
                <Form.Control size="sm" type="search" value={search} onChange={event => setSearch(event.target.value)} />
            </Form.Group>
        </div>
        {rows.length === 0 ? <p className="tw-text-ps-text-secondary">Brak operacji do decyzji dla wybranych filtrów.</p> : <>
            <p className="tw-text-ps-sm">
                Do decyzji <strong>{rows.length}</strong> · z propozycją {counts.proposal} · do wyboru {counts.choice} ·
                {' '}bez propozycji {counts.none}{counts.review > 0 && ` · do sprawdzenia ${counts.review}`}.
                {' '}Najstarsza operacja z {fmtDate(rows[rows.length - 1].execDate)}.
            </p>
            <Table responsive hover>
                <thead className="max-md:tw-sr-only"><tr>
                    <th>Przelew</th><th>Faktura, którą proponuje system</th><th><span className="tw-sr-only">Działania</span></th>
                </tr></thead>
                <tbody>{rows.map(transfer => <DecisionRow key={transfer.id} {...{
                    transfer, statement: statements.find(statement => statement.id === transfer.bankStatementId),
                    onManage, onApprove, onDismiss, disabled: busy !== null,
                }} />)}</tbody>
            </Table>
            <p className="tw-text-ps-text-secondary tw-text-ps-sm">Przelewy własne znajdziesz na zakładce „Wszystkie przelewy”.</p>
        </>}
    </>;
}

function DecisionRow({ transfer, statement, onManage, onApprove, onDismiss, disabled }: {
    transfer: PendingBankTransfer;
    statement?: BankStatement;
    onManage: QueueProps['onManage'];
    onApprove: QueueProps['onApprove'];
    onDismiss: QueueProps['onDismiss'];
    disabled: boolean;
}) {
    const [selected, setSelected] = useState<number>();
    const kind = category(transfer);
    const canAssignReview = transfer.matchingStatus !== 'MANUAL' && transfer.currency === 'PLN' && transfer.remainingAmount > 0;
    const [first] = transfer.matchingCandidates;
    const candidate = kind === 'choice'
        ? transfer.matchingCandidates.find(item => item.invoiceId === selected)
        : kind === 'proposal' ? first : undefined;

    return <tr className={stackedRow}>
        <td className={`${stackedCell} md:tw-w-1/4`}>
            <BankTransferDescription transfer={transfer} amount={signedRemainingAmount(transfer)}>
                <Badge bg={kind === 'none' ? 'secondary' : 'warning'} text={kind === 'none' ? undefined : 'dark'}>{labels[kind]}</Badge>
            </BankTransferDescription>
            {transfer.remainingAmount < transfer.amount && <div className="tw-text-ps-text-secondary tw-text-ps-sm">
                Pozostało z przelewu na {fmt(transfer.amount, transfer.currency)}
            </div>}
            {statement && <div className="tw-text-ps-text-secondary tw-text-ps-sm">Wyciąg {fmtPeriod(statement)}</div>}
        </td>
        <td className={stackedCell}>
            {kind === 'review' ? <div>Porównaj operację z wcześniejszymi wyciągami.</div> : kind === 'choice' ? <fieldset>
                <legend className="tw-text-ps-lg">Pasuje kilka faktur. Wybierz, którą zapłacono.</legend>
                {transfer.matchingCandidates.map(item => <Form.Check
                    key={item.invoiceId} type="radio" name={`bank-candidate-${transfer.id}`}
                    id={`bank-candidate-${transfer.id}-${item.invoiceId}`}
                    label={<CandidateDescription candidate={item} />}
                    checked={selected === item.invoiceId}
                    onChange={() => setSelected(item.invoiceId)}
                    disabled={disabled}
                />)}
            </fieldset> : kind === 'proposal' ? <CandidateDescription candidate={first} /> : <>
                <div className="tw-text-ps-text-secondary">System nie znalazł wystarczająco pewnego dopasowania.</div>
                {first && <div className="tw-mt-1">Najbliższe dopasowanie <CandidateDescription candidate={first} /></div>}
            </>}
        </td>
        <td className={`${stackedCell} md:tw-text-right`}>
            {(kind === 'proposal' || kind === 'choice') && <Button size="sm" variant="success" disabled={disabled || !candidate}
                onClick={() => candidate && onApprove(transfer, candidate)}>Zatwierdź</Button>}
            {kind === 'choice' && !candidate && <div className="tw-text-ps-text-secondary tw-text-ps-sm">Najpierw wybierz fakturę</div>}
            {(kind !== 'review' || canAssignReview) && <div>
                <Button size="sm" className="tw-mt-1 tw-whitespace-nowrap" variant="outline-secondary" disabled={disabled}
                    onClick={() => onManage(transfer)}>{kind === 'none' || kind === 'review' ? 'Przypisz ręcznie…' : 'Inna faktura…'}</Button>
            </div>}
            {kind === 'review' && <Button size="sm" variant="link" disabled={disabled}
                onClick={() => onDismiss(transfer)}>Zakończ sprawdzanie</Button>}
            {kind === 'none' && <Button size="sm" variant="link" disabled={disabled}
                onClick={() => onDismiss(transfer)}>To nie zapłata faktury</Button>}
        </td>
    </tr>;
}
