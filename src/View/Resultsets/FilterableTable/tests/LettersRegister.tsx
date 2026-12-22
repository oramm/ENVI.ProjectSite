import React from "react";
import type { IncomingLetterContract, OurLetterContract } from "../../../../../Typings/bussinesTypes";
import { lettersRepository } from "../../../../Letters/LettersList/LettersController";
import { LetterRowContent, LetterRowMarkers } from "../../../../Letters/LettersList/LetterRowContent";
import { LetterModalBodyStatus } from "../../../../Letters/LettersList/Modals/LetterModalBodiesPartial";
import {
    ExportOurLetterContractToPDFButton, IncomingLetterAddNewModalButton, LetterEditModalButton, OurLetterAddNewModalButton,
} from "../../../../Letters/LettersList/Modals/LetterModalButtons";
import { prepareLetterSignatures } from "../../../../Letters/Signing/letterSignaturesStore";
import MainSetup from "../../../../React/MainSetupReact";
import { PartialEditTrigger } from "../../../Modals/GeneralModalButtons";
import { LetterStatusBadge } from "../../CommonComponents";
import FilterableTable from "../FilterableTable";
import { useRowActions } from "../FilterableTableContext";

type Letter = OurLetterContract | IncomingLetterContract;

/**
 * Rejestr na wspólnej tabeli z długą listą i edycją statusu w wierszu. Ekran „Pisma” ma już własną listę
 * (Correspondence/FeedScreen), a te zachowania tabeli nadal trzeba pilnować.
 */
export function LettersRegister({ title }: { title: string }) {
    const readOnly = MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);
    return <FilterableTable<Letter>
        id="contractsLetters"
        incrementalRows={{ prepare: prepareLetterSignatures }}
        title={title}
        FilterBodyComponent={() => null}
        tableStructure={[
            { selectionIcon: true, renderThBody: () => <></>, renderTdBody: letter => <LetterRowMarkers letter={letter} />, colLg: 1 },
            { header: "Pismo", colLg: 7, renderTdBody: letter => <LetterRowContent letter={letter} context="contract"
                renderStatus={() => <StatusCell letter={letter} readOnly={readOnly} />} /> },
        ]}
        AddNewButtonComponents={readOnly ? [] : [OurLetterAddNewModalButton, IncomingLetterAddNewModalButton]}
        EditButtonComponent={readOnly ? undefined : LetterEditModalButton}
        RowActionMenuComponents={readOnly ? [] : [ExportOurLetterContractToPDFButton]}
        isDeletable={!readOnly}
        repository={lettersRepository}
    />;
}

function StatusCell({ letter, readOnly }: { letter: Letter; readOnly: boolean }) {
    const { handleEditObject } = useRowActions<Letter>();
    const badge = <LetterStatusBadge status={letter.status || ""} />;
    return readOnly ? badge : <PartialEditTrigger lazy modalProps={{
        initialData: letter, modalTitle: `Edycja statusu pisma ${letter.number}`, modalSubtitle: "", repository: lettersRepository,
        ModalBodyComponent: LetterModalBodyStatus, onEdit: fields => handleEditObject({ ...letter, ...fields }), fieldsToUpdate: ["status"],
    }}>{badge}</PartialEditTrigger>;
}
