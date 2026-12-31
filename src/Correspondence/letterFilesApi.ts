import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";

export type LetterFile = {
    gdFileId: string; name: string; mimeType: string; size: number | null; folderPath: string | null;
    /** Dokument pisma, a nie załącznik z jego folderu. */
    isDocument: boolean;
    /** Serwer umie pokazać plik; Dokument i Arkusz Google jako PDF. */
    preview: boolean;
    signature: { isLetter: boolean; signerName: string; signedAt: string } | null;
};
type Note = { author: string; content: string; createdAt: string | null };
export type LetterComment = Note & { quoted: string | null; replies: Note[] };

const read = <T>(path: string, signal: AbortSignal): Promise<T> =>
    ToolsFetch.fetchJsonWithSafeError(MainSetup.serverUrl + path, { credentials: "include", cache: "no-store", signal });

export const fetchLetterFiles = (letterId: number, signal: AbortSignal) => read<{ files: LetterFile[]; checkedAt: string }>(`letter/${letterId}/files`, signal);
export const fetchLetterComments = (letterId: number, signal: AbortSignal) => read<{ comments: LetterComment[] }>(`letter/${letterId}/comments`, signal);
export const letterFileUrl = (letterId: number, gdFileId: string) => `${MainSetup.serverUrl}letter/${letterId}/files/${encodeURIComponent(gdFileId)}/content`;
