import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import MainSetup from "../React/MainSetupReact";
import { FeedPage, FeedRow, fetchAccess, mailRoles } from "./feed";

type Access = "loading" | "error" | "denied" | number;
/** Pierwsza strona listy dla danych kryteriów. */
export type KeptPage = { key: string; rows: FeedRow[]; page: FeedPage };
const MailAccess = createContext<{
    revision: number; access: Access; draftCount?: number;
    refresh: () => void;
    beginRead: () => { report: (count?: number, total?: number) => void; stale: () => boolean };
    refreshFailed: boolean;
    /** Ostatnio widziane listy: pokazują się od razu, a świeże dane przychodzą w tle. Pusty wpis = lista właśnie się czyta. Żyje tyle co zalogowana osoba. */
    kept?: Map<string, KeptPage | undefined>;
}>({ revision: 0, access: "denied", refresh: () => {}, beginRead: () => ({ report: () => {}, stale: () => false }), refreshFailed: false });

export const useMailAccess = () => useContext(MailAccess);

export function useHasMailAccess() {
    return typeof useMailAccess().access === "number";
}

export function CaseMailLink({ caseId }: { caseId: number }) {
    return useHasMailAccess() ? <a href={`#/correspondence?caseId=${caseId}`} className="tw-ml-2 tw-text-ps-sm"
        title="Poczta przypisana do tej sprawy">Korespondencja</a> : null;
}

export function MailAccessProvider({ children }: React.PropsWithChildren) {
    const allowed = MainSetup.isRoleAllowed(mailRoles);
    const [access, setAccess] = useState<Access>("loading");
    const [draftCount, setDraftCount] = useState<number>();
    const [revision, setRevision] = useState(0);
    const [refreshFailed, setRefreshFailed] = useState(false);
    const [kept] = useState(() => new Map<string, KeptPage | undefined>());
    const generation = useRef(0);
    const accepted = useRef(0);
    const refresh = useCallback(() => {
        accepted.current = ++generation.current;
        setRevision(n => n + 1);
    }, []);
    const beginRead = useCallback(() => {
        const started = ++generation.current;
        const stale = () => started < accepted.current;
        return {
            stale,
            report(count?: number, total?: number) {
                if (stale()) return;
                accepted.current = started;
                setDraftCount(total);
                setAccess(count ?? "denied");
            },
        };
    }, []);

    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        const { report, stale } = beginRead();
        const started = generation.current;
        setAccess(previous => previous === "error" ? "loading" : previous);
        fetchAccess(controller.signal).then(page => {
            if (!controller.signal.aborted) {
                setRefreshFailed(false);
                report(page.myDraftCount, page.draftCount);
            }
        }).catch(error => {
            if (controller.signal.aborted || stale()) return;
            accepted.current = started;
            const transient = error.status >= 500 || !error.status;
            setRefreshFailed(transient);
            setAccess(previous => transient && typeof previous === "number" ? previous : "error");
        });
        return () => controller.abort();
    }, [allowed, revision, beginRead]);

    return <MailAccess.Provider value={{ revision, draftCount, access: allowed ? access : "denied", refresh, beginRead, refreshFailed, kept }}>
        {children}
    </MailAccess.Provider>;
}
