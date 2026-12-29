import React from 'react';
import { Badge, Button, Table } from '../../View/ui';
import { StatementCoverage } from './BankSyncController';
import { fmtDate, fmtPeriod, stackedCell, stackedRow, StatementGapAlert } from './BankSyncViews';

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

export default function BankStatementsTab({ coverage, onShowPending }: {
    coverage: StatementCoverage;
    onShowPending: (statementId: number) => void;
}) {
    const { statements, months, gaps } = coverage;
    if (!statements.length) return <p className="tw-text-ps-text-secondary">Brak wgranych wyciągów.</p>;
    const byMonth = new Map(months.map(month => [month.month, month]));
    const years = [...new Set(months.map(month => month.month.slice(0, 4)))];
    const rows = [
        ...statements.map(statement => ({ period: statement, key: `statement-${statement.id}`, statement })),
        ...gaps.map(gap => ({ period: gap, key: `gap-${gap.periodFrom}`, statement: null })),
    ].sort((a, b) => b.period.periodTo.localeCompare(a.period.periodTo));

    return <>
        <StatementGapAlert gaps={gaps} />
        <div className="tw-mb-4" aria-label="Oś miesięcy">
            {years.map(year => <div key={year} className="tw-mb-2">
                <h6>{year}</h6>
                <div className="tw-grid tw-grid-cols-3 sm:tw-grid-cols-6 lg:tw-grid-cols-12 tw-gap-1">
                    {MONTHS.map((label, index) => {
                        const month = byMonth.get(`${year}-${String(index + 1).padStart(2, '0')}`);
                        return <div key={label} className="tw-text-center tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-py-1 tw-text-ps-sm">
                            {month?.status === 'missing' ? <Badge bg="warning" text="dark">{label} — brak</Badge>
                                : month?.status === 'partial' ? <Badge bg="warning" text="dark"
                                    title={`Niepełny miesiąc. Ostatni dzień ujęty w wyciągu: ${fmtDate(month.coveredThrough)}`}>
                                    {label} — część
                                </Badge>
                                : month?.status === 'covered' ? <Badge bg="primary">{label}<span className="tw-sr-only"> — wgrano</span></Badge>
                                : <span className="tw-text-ps-text-secondary">{label}</span>}
                        </div>;
                    })}
                </div>
            </div>)}
        </div>
        <Table responsive hover>
            <thead className="max-md:tw-sr-only"><tr><th>Okres</th><th>Plik</th><th>Wgrano</th><th className="tw-text-right">Nowe operacje</th>
                <th className="tw-text-right">Do decyzji</th></tr></thead>
            <tbody>{rows.map(({ key, period, statement }) => statement ? <tr key={key} className={stackedRow}>
                <td className={`${stackedCell} tw-whitespace-nowrap max-md:tw-font-ps-semibold`}>{fmtPeriod(period)}</td>
                <td className={`${stackedCell} [overflow-wrap:anywhere]`}>{statement.fileName}</td>
                <td className={stackedCell}>{fmtDate(statement.importedAt)}{statement.importedByName && ` · ${statement.importedByName}`}</td>
                <td className={`${stackedCell} md:tw-text-right max-md:before:tw-content-['Nowe_operacje:_']`}>{statement.newOperations}</td>
                <td className={`${stackedCell} md:tw-text-right max-md:before:tw-content-['Do_decyzji:_']`}>{statement.pendingTransfers ? <Button variant="link" size="sm" className="tw-p-0"
                    aria-label={`Do decyzji z wyciągu ${fmtPeriod(period)}: ${statement.pendingTransfers}`}
                    onClick={() => onShowPending(statement.id)}>{statement.pendingTransfers}</Button> : 0}</td>
            </tr> : <tr key={key} className={`ui-table-warning ${stackedRow}`}>
                <td className={`${stackedCell} tw-whitespace-nowrap`}>{fmtPeriod(period)}</td><td colSpan={4} className={stackedCell}>Brak wyciągu</td>
            </tr>)}</tbody>
        </Table>
    </>;
}
