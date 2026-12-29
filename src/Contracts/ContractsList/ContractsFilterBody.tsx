import React from "react";
import {
    ContractRangeSelector,
    ContractTypeSelector,
    ProjectSelector,
} from "../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { Col, Form, Row } from "../../View/ui";
import { useFormContext } from "../../View/Modals/FormContext";
import { contractRangesRepository, projectsRepository } from "./ContractsController";
import { ContractStatusSelector } from "../../View/Modals/CommonFormComponents/StatusSelectors";
import { DateRangeInput } from "../../View/Modals/CommonFormComponents/GenericComponents";
import MainSetup from "../../React/MainSetupReact";

export function ContractsFilterBody() {
    const { register } = useFormContext();

    return (
        <Row xl={12} md={3} xs={1}>
            <Form.Group as={Col} xl={2}>
                <Form.Label>Szukana fraza</Form.Label>
                <Form.Control type="text" placeholder="Wpisz tekst" {...register("searchText")} />
            </Form.Group>
            <Form.Group as={Col} xl={5}>
                <ProjectSelector showValidationInfo={false} />
            </Form.Group>
            <Form.Group as={Col} xl={5}>
                <ContractTypeSelector name="_contractType" showValidationInfo={false} />
            </Form.Group>

            <DateRangeInput
                as={Col}
                sm={12}
                md={6}
                lg={4}
                label="Rozpoczęcie"
                fromName="startDateFrom"
                toName="startDateTo"
                showValidationInfo={false}
                defaultFromValue={MainSetup.ContractsFilterInitState.START_DATE_FROM}
                defaultToValue={MainSetup.ContractsFilterInitState.START_DATE_TO}
            />
            <DateRangeInput
                as={Col}
                sm={12}
                md={6}
                lg={4}
                label="Zakończenie"
                fromName="endDateFrom"
                toName="endDateTo"
                showValidationInfo={false}
                defaultFromValue={MainSetup.ContractsFilterInitState.END_DATE_FROM}
            />

            <Form.Group as={Col} xl={2}>
                <ContractStatusSelector showValidationInfo={false} multiple={true} />
            </Form.Group>
            <Form.Group as={Col} xl={2}>
                <ContractRangeSelector repository={contractRangesRepository} showValidationInfo={false} />
            </Form.Group>
            {/* Integracja z FIDmanem. Pole zbudowane 1:1 jak „Dokumentacja zatwierdzona"
                w rejestrze pism (Letters/LettersList/LetterFilterBody.tsx) — pusta wartość
                domyślna nie zawęża niczego. „Do zintegrowania" to NIE dopełnienie zbioru
                „Zintegrowane": obejmuje wyłącznie typy, które sync realnie wysyła, więc umowy
                IK, PT czy Dostawy nie wpadają do żadnej z dwóch opcji. Warunek po stronie API:
                ContractRepository.makeFidmanIntegrationCondition(). */}
            <Form.Group as={Col} xs={12} md={6} xl={4}>
                <Form.Label>Integracja z FIDmanem</Form.Label>
                <Form.Select {...register("fidmanIntegrationFilter")}>
                    <option value="">-- wszystkie --</option>
                    <option value="INTEGRATED">Zintegrowane</option>
                    <option value="NOT_INTEGRATED">Do zintegrowania (Żółty, Czerwony)</option>
                </Form.Select>
            </Form.Group>
            {/* Wynik cyklicznej kontroli folderów na Dysku. Pole wyboru, a nie lista rozwijana:
                sensowna opcja jest dokładnie jedna, więc select byłby listą z jedną pozycją.
                Zaznaczenie pokazuje wyłącznie umowy SPRAWDZONE, w których pliku nie znaleziono —
                umowy bez sprawy „umowa" (starsza struktura folderów) nie są sprawdzane i nie
                wpadają tu, bo nie ma im czego zarzucić.
                Warunek po stronie API: ContractRepository.makeContractDocumentCondition(). */}
            <Form.Group as={Col} xl={3} className="tw-flex tw-items-end tw-mb-2">
                <Form.Check
                    type="checkbox"
                    id="contracts-only-missing-document"
                    className="tw-whitespace-nowrap"
                    label="Tylko z brakującą umową na dysku"
                    {...register("onlyMissingContractDocument")}
                />
            </Form.Group>
            {/* RZL-5 — kanon plakietki typu kontraktu (40_wiki/firma/technologie/
                plakietka-typu-kontraktu-akcent, sekcja „Uzupełnienie po stronie listy"):
                akcent na plakietce mówi „czy TA umowa jest nietypowa", ten filtr — „pokaż
                WSZYSTKIE nietypowe". Warunek po stronie API: ContractRepository.
                makeAtypicalSettlementCondition(). */}
            <Form.Group as={Col} xl={4} className="tw-flex tw-items-end tw-mb-2">
                <Form.Check
                    type="checkbox"
                    id="contracts-only-atypical-settlement"
                    className="tw-whitespace-nowrap"
                    label="Tylko nietypowe rozliczenie"
                    {...register("onlyAtypicalSettlement")}
                />
            </Form.Group>
        </Row>
    );
}
