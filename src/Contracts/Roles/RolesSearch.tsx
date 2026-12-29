import React, { useEffect } from "react";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { ContractRoleData, ProjectRoleData } from "../../../Typings/bussinesTypes";
import { RolesFilterBody } from "./RoleFilterBody";
import { isProjectRole, rolesRepository } from "./RolesController";
import {
    ContractRoleAddNewModalButton,
    ProjectRoleAddNewModalButton,
    RoleEditModalButton,
} from "./Modals/RoleModalButtons";
import ToolsDate from "../../React/Tools/ToolsDate";

export default function RolesSearch({ title }: { title: string }) {
    useEffect(() => {
        document.title = title;
    }, [title]);

    function renderRow(role: ContractRoleData | ProjectRoleData) {
        return (
            <>
                <h6>
                    {role.groupName}: <strong>{role.name}</strong> | {role._person?._nameSurnameEmail} |{" "}
                    {isProjectRole(role) && "rola projektowa"}
                    {role.fidmanPhoneConsent && (
                        <span
                            className="tw-ml-1"
                            style={{
                                padding: "2px 8px",
                                borderRadius: 10,
                                background: "#cfe2ff",
                                color: "#052c65",
                                fontSize: 12,
                                fontWeight: 400,
                                whiteSpace: "nowrap",
                            }}
                        >
                            telefon widoczny w FIDmanie
                        </span>
                    )}
                </h6>
                <div className="tw-text-ps-text-secondary">{role.description}</div>
                {renderContractData(role)} {renderProjectData(role)}
            </>
        );
    }
    function renderProjectData(role: ProjectRoleData) {
        if (!role._project?.ourId) return <div className="tw-text-ps-danger tw-mb-2">⚠️ Brak danych projektu</div>;
        const { name, ourId, alias } = role._project;

        return (
            <div className="tw-mb-2">
                <div>
                    Projekt: {ourId} {alias}{" "}
                </div>
                <div className="tw-text-ps-text-secondary">{name}</div>
            </div>
        );
    }

    function renderContractData(role: ContractRoleData) {
        if (!role._contract?.id) return <div className="tw-text-ps-danger tw-mb-2">⚠️ Brak danych kontraktu</div>;

        const { name, alias, startDate, endDate, _type, _contractRangesNames } = role._contract;

        return (
            <div className="tw-mb-2">
                <div>
                    Typ umowy: <strong>{_type.name}</strong>, {alias}, zakresy:{" "}
                    {_contractRangesNames?.length ? (
                        <span className="tw-text-ps-success-fg">{_contractRangesNames.join(", ")}</span>
                    ) : (
                        <span className="tw-text-ps-danger">⚠️ nie podano zakresów</span>
                    )}
                </div>
                <div className="tw-text-ps-text-secondary">{name}</div>
                <div>
                    Realizacja od <strong>{ToolsDate.dateISOToDMY(startDate!)}</strong> do{" "}
                    <strong>{ToolsDate.dateISOToDMY(endDate!)}</strong>
                </div>
            </div>
        );
    }
    return (
        <FilterableTable<ContractRoleData | ProjectRoleData>
            id="roles"
            title={title}
            FilterBodyComponent={RolesFilterBody}
            tableStructure={[{ header: "Nazwa", renderTdBody: renderRow }]}
            AddNewButtonComponents={[ProjectRoleAddNewModalButton, ContractRoleAddNewModalButton]}
            EditButtonComponent={RoleEditModalButton}
            isDeletable={true}
            repository={rolesRepository}
            selectedObjectRoute={"/role/"}
        />
    );
}
