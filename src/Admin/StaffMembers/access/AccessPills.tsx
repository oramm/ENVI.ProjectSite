import React from "react";
import { AccessSource, AreaAccess } from "./accessOverviewApi";

const SOURCE_TONE: Record<AccessSource, string> = {
    rola: "tw-bg-ps-info-bg tw-text-ps-info-fg",
    przypisanie: "tw-bg-ps-success-bg tw-text-ps-success-fg",
    wyjątek: "tw-bg-ps-warning-bg tw-text-ps-warning-fg",
};

/** Skąd osoba ma dostęp - ta sama plakietka w przeglądzie, widoku osoby i podglądzie. */
export function SourcePill({ source }: { source: AccessSource | null }) {
    if (!source) return <span className="tw-text-ps-text-secondary">—</span>;
    return <span className={`ui-badge tw-font-ps-normal ${SOURCE_TONE[source]}`}>{source}</span>;
}

export function SeesPill({ access }: { access: AreaAccess }) {
    return access.sees ? (
        <span className="ui-badge tw-font-ps-normal tw-bg-ps-success-bg tw-text-ps-success-fg">widzi</span>
    ) : (
        <span className="ui-badge tw-font-ps-normal tw-bg-ps-surface-muted tw-text-ps-text-secondary">nie widzi</span>
    );
}

export function SourceLegend() {
    return (
        <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-flex tw-flex-wrap tw-gap-4 tw-items-center">
            <b>Skąd:</b>
            <span><SourcePill source="rola" /> wynika z kręgu osoby</span>
            <span><SourcePill source="przypisanie" /> z przypisania do projektu albo kontraktu</span>
            <span><SourcePill source="wyjątek" /> dodane ręcznie, ponad przypisanie</span>
        </div>
    );
}
