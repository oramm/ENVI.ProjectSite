import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import { fetchFeed, mailRoles } from "./feed";

type Access = "loading" | "error" | "denied" | number;
const MailAccess = createContext<{
    access: Access;
    refresh: () => void;
    report: (count?: number) => void;
}>({ access: "denied", refresh: () => {}, report: () => {} });

export const useMailAccess = () => useContext(MailAccess);

export function useHasMailAccess() {
    return typeof useMailAccess().access === "number";
}

export function CaseMailLink({ caseId }: { caseId: number }) {
    return useHasMailAccess() ? <a href={`#/correspondence?caseId=${caseId}`} className="ms-2 small"
        title="Poczta przypisana do tej sprawy">Korespondencja</a> : null;
}

export function MailAccessProvider({ children }: React.PropsWithChildren) {
    const allowed = MainSetup.isRoleAllowed(mailRoles);
    const [access, setAccess] = useState<Access>("loading");
    const [revision, setRevision] = useState(0);
    const refresh = useCallback(() => setRevision(n => n + 1), []);
    const report = useCallback((count?: number) => setAccess(count ?? "denied"), []);

    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        setAccess(previous => previous === "error" ? "loading" : previous);
        fetchFeed({ filter: "DRAFTS" }, controller.signal).then(page => {
            if (!controller.signal.aborted) report(page.myDraftCount);
        }).catch(() => {
            if (!controller.signal.aborted) setAccess("error");
        });
        return () => controller.abort();
    }, [allowed, revision, report]);

    return <MailAccess.Provider value={{ access: allowed ? access : "denied", refresh, report }}>
        {children}
    </MailAccess.Provider>;
}
