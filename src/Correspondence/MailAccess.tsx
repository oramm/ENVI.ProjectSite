import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import { fetchAccess, mailRoles } from "./feed";

type Access = "loading" | "error" | "denied" | number;
const MailAccess = createContext<{
    access: Access;
    refresh: () => void;
    beginRead: () => (count?: number) => void;
    refreshFailed: boolean;
}>({ access: "denied", refresh: () => {}, beginRead: () => () => {}, refreshFailed: false });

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
    const [refreshFailed, setRefreshFailed] = useState(false);
    const generation = useRef(0);
    const refresh = useCallback(() => {
        generation.current++;
        setRevision(n => n + 1);
    }, []);
    const beginRead = useCallback(() => {
        const started = generation.current;
        return (count?: number) => {
            if (started !== generation.current) return;
            setAccess(count ?? "denied");
            setRefreshFailed(false);
        };
    }, []);

    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        const started = generation.current;
        const report = beginRead();
        setAccess(previous => previous === "error" ? "loading" : previous);
        fetchAccess(controller.signal).then(page => {
            if (!controller.signal.aborted) report(page.myDraftCount);
        }).catch(error => {
            if (controller.signal.aborted || started !== generation.current) return;
            const transient = error.status >= 500 || !error.status;
            setRefreshFailed(transient);
            setAccess(previous => transient && typeof previous === "number" ? previous : "error");
        });
        return () => controller.abort();
    }, [allowed, revision, beginRead]);

    return <MailAccess.Provider value={{ access: allowed ? access : "denied", refresh, beginRead, refreshFailed }}>
        {children}
    </MailAccess.Provider>;
}
