import React, { useEffect, useState } from "react";
import { NavDropdown } from "react-bootstrap";
import { Link, useLocation } from "react-router-dom";
import MainSetup from "../React/MainSetupReact";
import { draftCountEvent, fetchFeed, mailRoles } from "./feed";

export function LettersMenu() {
    const { pathname, search } = useLocation();
    const allowed = MainSetup.isRoleAllowed(mailRoles);
    const [count, setCount] = useState<number | null>();
    const inFeed = pathname === "/correspondence" && (!search || /^\?folder=(MAIL|DRAFTS|ATTENTION)$/.test(search));
    useEffect(() => {
        if (!allowed) { setCount(undefined); return; }
        const controller = new AbortController();
        const update = (event: Event) => {
            controller.abort();
            setCount((event as CustomEvent<number | undefined>).detail ?? null);
        };
        window.addEventListener(draftCountEvent, update);
        if (!inFeed) fetchFeed({}, controller.signal).then(page => {
            if (!controller.signal.aborted) setCount(page.myDraftCount ?? null);
        }).catch(() => { if (!controller.signal.aborted) setCount(undefined); });
        return () => { controller.abort(); window.removeEventListener(draftCountEvent, update); };
    }, [allowed, pathname, inFeed]);
    const badge = allowed && !!count && <span className="badge rounded-pill bg-primary ms-1">
        <span className="visually-hidden">Twoje szkice oczekujące na wysłanie: </span>{count}
    </span>;
    return <NavDropdown id="letters-menu" title={<>Pisma{badge}</>} className="text-nowrap">
        <NavDropdown.Item as={Link} to="/letters" active={pathname === "/letters"}>Rejestr pism</NavDropdown.Item>
        {allowed && count !== null && <NavDropdown.Item as={Link} to="/correspondence" active={pathname.startsWith("/correspondence")}>
            Korespondencja{badge}
        </NavDropdown.Item>}
    </NavDropdown>;
}
