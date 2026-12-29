import React from "react";
import { Nav } from "../View/ui";
import { Link, useLocation } from "react-router-dom";
import { useMailAccess } from "./MailAccess";

export function LettersMenu() {
    const { pathname } = useLocation();
    const { access } = useMailAccess();
    return <Nav.Link as={Link} to="/letters" className="tw-whitespace-nowrap" active={pathname === "/letters" || pathname.startsWith("/correspondence")}>
        Pisma{typeof access === "number" && access > 0 && <span className="ui-badge ui-tone-light tw-border-ps tw-border-solid tw-border-ps-border tw-ml-1">
            <span className="tw-sr-only">Twoje szkice oczekujące na wysłanie: </span>{access}
        </span>}
    </Nav.Link>;
}
