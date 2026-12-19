/** Whether the bytes are an Ogg stream that holds audio of a known codec. */
export function holdsOggAudio(bytes: Buffer): boolean;
/** The codecs the rule knows, by name. */
export const CODECS: readonly string[];
