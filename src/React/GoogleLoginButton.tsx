import React from "react";
import { GoogleLogin } from "@react-oauth/google";
import { Button } from "../View/ui";
import MainSetup from "./MainSetupReact";

interface Props {
    onServerResponse: (response: any) => void;
}

export default function GoogleButton({ onServerResponse }: Props) {
    async function handleSuccess(credentialResponse: any) {
        const id_token = credentialResponse.credential;

        const response = await fetch(MainSetup.serverUrl + "login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ id_token }),
        });
        const responseData = await response.json();
        MainSetup.currentUser = responseData.userData;
        onServerResponse(responseData);
    }

    async function handleDevLogin() {
        console.warn("🔧 DEV MODE: Using mock authentication");
        const response = await fetch(MainSetup.serverUrl + "login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
                dev_mode: true,
                mock_user: "playwright_test_user",
            }),
        });
        const responseData = await response.json();
        MainSetup.currentUser = responseData.userData;
        onServerResponse(responseData);
    }

    if (MainSetup.isDevEnvironment) {
        return (
            <div className="tw-flex tw-flex-col tw-gap-ps-10">
                <GoogleLogin onSuccess={handleSuccess} onError={() => console.error("Login Failed")} />
                <Button variant="outline-secondary" onClick={handleDevLogin}>
                    🔧 DEV: Mock Login dla przeglądarek AI
                </Button>
            </div>
        );
    }

    return <GoogleLogin onSuccess={handleSuccess} onError={() => console.error("Login Failed")} />;
}
