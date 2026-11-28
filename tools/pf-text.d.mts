/** 5 font rows x [left PF0, PF1, PF2, right PF0, PF1, PF2] for a message of up to 10 characters. */
export function textBytes(text: string): number[][];
/** Assembly source (label + .BYTE rows) for one message. */
export function textAsm(name: string, text: string): string;
