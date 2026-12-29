import React, { useState } from "react";
import { Alert, Badge, Button } from "../../../View/ui";
import PrivacyNoticeSections from "../../../Privacy/PrivacyNoticeSections";
import { PublicProfileSubmissionPrivacyNoticeDto } from "./publicProfileSubmissionApi.types";

interface Props {
    /** Treść z backendu; brak (starszy backend) = komponent nic nie renderuje. */
    notice: PublicProfileSubmissionPrivacyNoticeDto | undefined;
    /** Tryb zwinięty na kroku wysyłki: jedno zdanie przypomnienia i przycisk rozwijający pełną treść. */
    compact?: boolean;
}

export const PRIVACY_NOTICE_PLACEHOLDER_LABEL = "Tekst zastępczy - do zastąpienia przez administratora danych";

/**
 * ROD-7: informacja o przetwarzaniu danych osobowych na publicznym formularzu. Treść przychodzi
 * z backendu razem z informacją o zgłoszeniu (jedno źródło dla strony i maila z linkiem) - tu tylko
 * wyświetlanie. Plakietka „tekst zastępczy" ma być nie do przeoczenia, dopóki owner nie wstawi treści.
 */
export function PublicProfilePrivacyNotice({ notice, compact = false }: Props) {
    const [expanded, setExpanded] = useState(!compact);
    if (!notice) return null;

    return (
        <section className="tw-mb-4" aria-label={notice.title} data-testid="privacy-notice">
            {compact && (
                <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mb-2">
                    Informacja o przetwarzaniu danych osobowych jest dostępna do ponownego wglądu.{" "}
                    <Button
                        variant="link"
                        size="sm"
                        className="tw-p-0 tw-align-baseline"
                        onClick={() => setExpanded((value) => !value)}
                    >
                        {expanded ? "Ukryj informację" : "Pokaż informację"}
                    </Button>
                </div>
            )}
            {expanded && (
                <Alert variant="light" className="tw-border-ps tw-border-solid tw-border-ps-border tw-mb-0">
                    <div className="tw-flex tw-items-center tw-flex-wrap tw-gap-2 tw-mb-2">
                        <h6 className="tw-mb-0">{notice.title}</h6>
                        {notice.isPlaceholder && <Badge bg="danger">{PRIVACY_NOTICE_PLACEHOLDER_LABEL}</Badge>}
                    </div>
                    <PrivacyNoticeSections sections={notice.sections} />
                </Alert>
            )}
        </section>
    );
}
