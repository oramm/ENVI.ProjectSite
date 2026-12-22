import React from "react";
import { Nav } from "react-bootstrap";
import { Link, useLocation } from "react-router-dom";
import { useMailAccess } from "./MailAccess";

export function LettersMenu() {
    const { pathname } = useLocation();
    const { access } = useMailAccess();
    return <Nav.Link as={Link} to="/letters" className="text-nowrap" active={pathname === "/letters" || pathname.startsWith("/correspondence")}>
        Pisma{typeof access === "number" && access > 0 && <span className="badge rounded-pill bg-light text-dark border ms-1">
            <span className="visually-hidden">Twoje szkice oczekujące na wysłanie: </span>{access}
        </span>}
    </Nav.Link>;
}
