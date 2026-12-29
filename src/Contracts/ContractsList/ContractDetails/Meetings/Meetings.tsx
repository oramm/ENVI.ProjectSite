import React, { useEffect, useMemo, useRef, useState } from "react";
import { Card, Row, Col } from "../../../../View/ui";
import { MeetingData } from "../../../../../Typings/bussinesTypes";
import { SpinnerBootstrap } from "../../../../View/Resultsets/CommonComponents";
import FilterableTable from "../../../../View/Resultsets/FilterableTable/FilterableTable";
import { useContractDetails } from "../ContractDetailsContext";
import { meetingsRepository } from "../../ContractsController";
import { MeetingAddNewModalButton, MeetingEditModalButton } from "./Modals/MeetingModalButtons";
import MeetingAgendaPanel from "./MeetingAgendaPanel";
import { MeetingsFilterBody } from "./MeetingsFilterBody";

export default function Meetings() {
    const { contract } = useContractDetails();
    const [meetings, setMeetings] = useState<MeetingData[] | undefined>(undefined);
    const [selectedMeeting, setSelectedMeeting] = useState<MeetingData | undefined>(undefined);
    const fixedCriteria = useMemo(() => ({ contractId: contract?.id }), [contract?.id]);

    useEffect(() => {
        let isMounted = true;

        async function fetchMeetings() {
            if (!contract?.id) return;
            try {
                await meetingsRepository.loadItemsFromServerPOST([{ contractId: contract.id }], undefined, { current: () => isMounted });
                if (!isMounted) return;
                setMeetings([...meetingsRepository.items]);
            } catch (error) {
                if (!isMounted) return;
                console.error("Meetings: unable to load meetings", error);
                setMeetings([]);
            }
        }

        fetchMeetings();
        return () => {
            isMounted = false;
        };
    }, [contract?.id]);

    // Ołówek i menu w wierszu też wybierają wiersz, ale nie zwijają otwartej agendy.
    const clickedAction = useRef(false);
    function handleRowClick(meeting: MeetingData) {
        if (selectedMeeting?.id !== meeting.id) setSelectedMeeting(meeting);
        else if (!clickedAction.current) setSelectedMeeting(undefined);
    }

    if (!contract) {
        return (
            <div>
                Ładuję dane... <SpinnerBootstrap />
            </div>
        );
    }

    return (
        <Card className="tw-shadow-ps-surface tw-border-0">
            <Card.Body className="tw-p-4 xl:tw-p-6">
                {meetings ? (
                    <Row className="ui-g-3 tw-items-stretch">
                        <Col lg={4} className="tw-flex">
                            <Card className="tw-w-full tw-h-full tw-shadow-ps-surface tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface">
                                <Card.Body className="tw-p-0" onClickCapture={(e) => { clickedAction.current = !!(e.target as Element).closest('[role="group"]'); }}>
                                    <FilterableTable<MeetingData>
                                        id="meetings"
                                        title="Spotkania" embedded
                                        initialObjects={meetings}
                                        repository={meetingsRepository}
                                        fixedCriteria={fixedCriteria}
                                        autoSearchOnReset={true}
                                        AddNewButtonComponents={[MeetingAddNewModalButton]}
                                        EditButtonComponent={MeetingEditModalButton}
                                        FilterBodyComponent={MeetingsFilterBody}
                                        isDeletable={true}
                                        showTableHeader={false}
                                        tableStructure={[
                                            { header: "Nazwa", objectAttributeToShow: "name" },
                                            { header: "Data", objectAttributeToShow: "date" },
                                        ]}
                                        onRowClick={handleRowClick}
                                        externalUpdate={meetings.length}
                                    />
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col lg={8} className="tw-flex">
                            {selectedMeeting ? (
                                <div className="tw-w-full">
                                    <MeetingAgendaPanel meeting={selectedMeeting} />
                                </div>
                            ) : (
                                <Card className="tw-w-full tw-shadow-ps-surface tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface-subtle">
                                    <Card.Body
                                        className="tw-flex tw-flex-col tw-justify-center tw-items-center tw-text-center tw-text-ps-text-secondary tw-px-6 tw-min-h-[420px]"
                                    >
                                        <div className="tw-uppercase tw-text-ps-sm tw-font-ps-semibold letter-spacing-1 tw-mb-2">
                                            Szczegóły spotkania
                                        </div>
                                        <h5 className="tw-font-ps-normal tw-mb-2">Wybierz spotkanie z listy po lewej</h5>
                                        <p className="tw-mb-0">
                                            Po wybraniu zobaczysz agendę, statusy punktów i powiązaną notatkę.
                                        </p>
                                    </Card.Body>
                                </Card>
                            )}
                        </Col>
                    </Row>
                ) : (
                    <>
                        Ładowanie spotkań... <SpinnerBootstrap />
                    </>
                )}
            </Card.Body>
        </Card>
    );
}
