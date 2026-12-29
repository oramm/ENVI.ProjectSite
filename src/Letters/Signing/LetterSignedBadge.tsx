import { faFilePdf } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import React from "react";
import { OverlayTrigger, Popover } from "../../View/ui";
import ToolsDate from "../../React/Tools/ToolsDate";
import { psStatusBase, psTone } from "../../View/psAppearance";
import { useLetterSignatures } from "./letterSignaturesStore";

/**
 * Plakietka „podpisane” przy numerze pisma w rejestrze. Klik otwiera listę podpisanych plików
 * (z odnośnikami do Dysku, nazwą podpisującego i datą). Pisma bez podpisów nie dostają niczego.
 */
export function LetterSignedBadge({ letterId }: { letterId: number }) {
    const entry = useLetterSignatures(letterId);
    if (!entry) return null;

    const popover = (
        <Popover id={`letter-signed-${letterId}`} style={{ maxWidth: "460px" }}>
            <Popover.Header as="h6">Podpisane pliki tego pisma</Popover.Header>
            <Popover.Body>
                <ul className="tw-list-none tw-pl-0 tw-mb-0 tw-flex tw-flex-col" style={{ gap: "8px" }}>
                    {entry.signatures.map((signature) => (
                        <li key={signature.id} style={{ wordBreak: "break-word" }}>
                            <FontAwesomeIcon icon={faFilePdf} className="tw-text-ps-danger tw-mr-1" />
                            <a href={signature.signedUrl} target="_blank" rel="noopener noreferrer">
                                {signature.signedName}
                            </a>
                            <div className="tw-text-ps-sm tw-text-ps-text-secondary">
                                {signature.signerName} · {ToolsDate.dateToDDmmmYYYYHHMM(new Date(signature.signedAt))}
                                {signature.method === "MANUAL_UPLOAD" ? " · wgrany ręcznie" : ""}
                            </div>
                        </li>
                    ))}
                </ul>
            </Popover.Body>
        </Popover>
    );

    return (
        <OverlayTrigger trigger="click" rootClose placement="bottom" overlay={popover}>
            <button type="button" title="Pokaż podpisane pliki" className={psStatusBase + " " + psTone.neutral + " tw-border-0"}>
                podpisane{entry.count > 1 ? ` (${entry.count})` : ""}
            </button>
        </OverlayTrigger>
    );
}
