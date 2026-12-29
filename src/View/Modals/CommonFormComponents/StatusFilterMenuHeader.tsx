import React from "react";
import { Badge } from "../../ui";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFilter } from "@fortawesome/free-solid-svg-icons";

/**
 * Pasek filtra statusów renderowany JAKO NAGŁÓWEK w menu selektora
 * (react-bootstrap-typeahead `renderMenu`). Widoczny od razu po otwarciu selektora —
 * nie wymaga klikania osobnego przycisku. Statusy działają jak przełączniki (multi-select):
 * kliknięcie pigułki dodaje/usuwa status z filtra.
 *
 * `onMouseDown` preventDefault na kontenerze utrzymuje focus w polu (menu nie zamyka się
 * przy kliknięciu), a `stopPropagation` na kliknięciu pigułki zapobiega wyborowi opcji.
 */
export function StatusFilterMenuHeader({
    allStatuses,
    selectedStatuses,
    onChange,
}: {
    allStatuses: string[];
    selectedStatuses: string[];
    onChange: (statuses: string[]) => void;
}) {
    function toggleStatus(status: string) {
        onChange(
            selectedStatuses.includes(status)
                ? selectedStatuses.filter((s) => s !== status)
                : [...selectedStatuses, status],
        );
    }

    return (
        <div
            className="tw-px-4 tw-py-2 tw-border-0 tw-border-b-ps tw-border-solid tw-border-ps-border tw-sticky tw-top-0 tw-flex tw-items-center tw-gap-2 tw-flex-wrap"
            style={{ zIndex: 5, backgroundColor: "var(--ps-surface-subtle)" }}
            onMouseDown={(e) => e.preventDefault()}
        >
            <FontAwesomeIcon icon={faFilter} className="tw-text-ps-text-secondary" size="sm" />
            <span className="tw-text-ps-sm tw-text-ps-text-secondary tw-mr-1">Statusy:</span>
            {allStatuses.map((status) => {
                const active = selectedStatuses.includes(status);
                return (
                    <Badge
                        key={status}
                        bg={active ? "primary" : "light"}
                        text={active ? "light" : "dark"}
                        className="tw-border-ps tw-border-solid tw-border-ps-border"
                        role="button"
                        title={active ? "Kliknij, aby ukryć" : "Kliknij, aby pokazać"}
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleStatus(status);
                        }}
                    >
                        {active ? "✓ " : ""}
                        {status}
                    </Badge>
                );
            })}
        </div>
    );
}
