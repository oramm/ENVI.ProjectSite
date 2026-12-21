import React, { useEffect } from "react";
import { EntityData, IncomingLetterContract, OurLetterContract } from "../../../Typings/bussinesTypes";
import { PartialEditTrigger } from "../../View/Modals/GeneralModalButtons";
import { LetterStatusBadge } from "../../View/Resultsets/CommonComponents";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { useRowActions } from "../../View/Resultsets/FilterableTable/FilterableTableContext";
import { LettersFilterBody } from "./LetterFilterBody";
import { lettersRepository } from "./LettersController";
import { LetterRowContent, LetterRowMarkers } from "./LetterRowContent";
import { LetterModalBodyStatus } from "./Modals/LetterModalBodiesPartial";
import {
    ExportOurLetterContractToPDFButton,
    IncomingLetterAddNewModalButton,
    LetterEditModalButton,
    OurLetterAddNewModalButton,
    RespondToLetterButton,
} from "./Modals/LetterModalButtons";
import { SignOurLetterPdfButton, UploadSignedLetterButton } from "../Signing/SigningRowActions";
import MainSetup from "../../React/MainSetupReact";
import { SendLetterButton, SendLetterProvider } from "./SendLetterButton";
import { prepareLetterSignatures } from "../Signing/letterSignaturesStore";
import { PsAppearance } from "../../View/psAppearance";
import { useMailAccess } from "../../Correspondence/MailAccess";
import { dispatchApi } from "../../Correspondence/dispatchApi";
import { LetterMail } from "../../Correspondence/LetterMail";

function CompactFilters() { return <LettersFilterBody compact />; }

export default function LettersSearch({ title, appearance }: { title: string; appearance?: PsAppearance }) {
    const { access, revision } = useMailAccess();
    const [rows, setRows] = React.useState<(OurLetterContract | IncomingLetterContract)[]>([]);
    const [counts, setCounts] = React.useState<Map<number, number>>();
    React.useLayoutEffect(() => {
        setCounts(undefined);
        if (appearance !== "ps" || typeof access !== "number" || !rows.length) return;
        let active = true;
        const ids = [...new Set(rows.map(row => Number(row.id)).filter(id => Number.isSafeInteger(id) && id > 0))];
        const requests = [];
        for (let start = 0; start < ids.length; start += 1000)
            requests.push(dispatchApi.draftCounts(ids.slice(start, start + 1000)));
        void Promise.all(requests).then(results => {
            if (active) setCounts(new Map(results.flat().map(row => [row.id, row.draftCount ?? 0])));
        }).catch(() => { if (active) setCounts(undefined); });
        return () => { active = false; };
    }, [appearance, access, revision, rows]);
    useEffect(() => {
        document.title = title;
    }, [title]);
    const readOnly = MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);

    function buildLabelFromEntities(entities: EntityData[] | undefined): string {
        if (!entities || entities.length === 0) return "";

        let label = "";
        for (let i = 0; i < entities.length - 1; i++) {
            label += entities[i].name + "\n ";
        }
        label += entities[entities.length - 1].name;

        return label;
    }

    function makeEntitiesLabel(letter: OurLetterContract | IncomingLetterContract) {
        const mainEntitiesLabel = buildLabelFromEntities(letter._entitiesMain);
        const ccEntitiesLabel = buildLabelFromEntities(letter._entitiesCc);

        if (!mainEntitiesLabel) return <></>;

        let label = mainEntitiesLabel;
        if (ccEntitiesLabel?.length > 0) {
            label += "\n\nDW: " + ccEntitiesLabel;
        }

        return <div style={{ whiteSpace: "pre-line" }}>{label}</div>;
    }

    function renderIconTdBody(letter: OurLetterContract | IncomingLetterContract) {
        return <LetterRowMarkers letter={letter} />;
    }

    function renderRowContent(letter: OurLetterContract | IncomingLetterContract, active?: boolean) {
        return (
            <>
                <LetterRowContent
                    letter={letter}
                    context="contract"
                    renderStatus={(rowLetter) => <StatusCell appearance={appearance} letter={rowLetter as OurLetterContract | IncomingLetterContract} readOnly={readOnly} />}
                />
                {appearance === "ps" && typeof access === "number" && !!counts?.get(Number(letter.id)) &&
                    <span className="badge text-bg-secondary">Szkice ({counts.get(Number(letter.id))})</span>}
                {active && !readOnly && appearance === "ps" &&
                    <SendLetterButton dataObject={letter} layout="horizontal" appearance="ps" />}
                {active && typeof access === "number" && appearance === "ps" && <LetterMail letter={letter} />}
            </>
        );
    }

    return (
        <SendLetterProvider>
        <FilterableTable<OurLetterContract | IncomingLetterContract>
            id="contractsLetters"
            onRowsChange={setRows}
            appearance={appearance}
            incrementalRows={{ prepare: prepareLetterSignatures }}
            title={appearance === "ps" && typeof access === "number" ? undefined : title}
            FilterBodyComponent={appearance === "ps" ? CompactFilters : LettersFilterBody}
            tableStructure={[
                // Kolumny „Utworzono” i „Wysłano” zeszły do paska meta w bloku pisma
                // (decyzja właściciela 2026-07-31) — odzyskane miejsce idzie na treść.
                // Suma colLg musi zostawić 1 kolumnę na RowActionMenu aktywnego wiersza,
                // czyli maks. 11 — przy 12 menu zawija się na nowy wiersz i ląduje po lewej.
                { selectionIcon: true, renderThBody: () => <i className="fa fa-inbox fa-lg"></i>, renderTdBody: renderIconTdBody, colLg: 1 },
                { header: "Pismo", renderTdBody: renderRowContent, colLg: 7 },
                { header: "Odbiorcy", renderTdBody: makeEntitiesLabel, colLg: 3 },
            ]}
            // Użytkownik zewnętrzny ma od serwera tylko odczyt pism (projectScopedPolicy).
            AddNewButtonComponents={readOnly ? [] : [OurLetterAddNewModalButton, IncomingLetterAddNewModalButton]}
            EditButtonComponent={readOnly ? undefined : LetterEditModalButton}
            RowActionMenuComponents={readOnly ? [] : [
                RespondToLetterButton,
                ...(appearance === "ps" ? [] : [SendLetterButton]),
                ExportOurLetterContractToPDFButton,
                SignOurLetterPdfButton,
                UploadSignedLetterButton,
            ]}
            isDeletable={!readOnly}
            repository={lettersRepository}
            selectedObjectRoute={"/letter/"}
        />
        </SendLetterProvider>
    );
}

function StatusCell({ letter, readOnly, appearance }: { appearance?: PsAppearance; letter: OurLetterContract | IncomingLetterContract; readOnly: boolean }) {
    const { handleEditObject } = useRowActions<OurLetterContract | IncomingLetterContract>();
    if (readOnly) return <LetterStatusBadge appearance={appearance} status={letter.status || ""} />;
    return (
        <PartialEditTrigger
            lazy
            modalProps={{
                initialData: letter,
                modalTitle: `Edycja statusu pisma ${letter.number}`,
                modalSubtitle: `Dotyczy: ${letter.description}`,
                repository: lettersRepository,
                ModalBodyComponent: LetterModalBodyStatus,
                onEdit: (editedFields) => {
                    handleEditObject({ ...letter, ...editedFields });
                },
                fieldsToUpdate: ["status"],
            }}
        >
            <LetterStatusBadge appearance={appearance} status={letter.status || ""} />
        </PartialEditTrigger>
    );
}
