const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const SYSTEM_PROMPT = `
  You are an expert 6502 Assembly programmer.
  The user is simulating a Ben Eater style 6502 breadboard computer.

  Hardware Configuration:
  - RAM: $0000 - $3FFF
  - MC6845 CRTC: video RAM $4000 - $47FF (80x25 characters, row r at $4000 + 80*r),
    registers at $4800 (select) / $4801 (data)
  - ACIA (6551): $5000 data, $5001 status (bit 4 = transmit empty, bit 3 = byte received),
    $5002 command, $5003 control. Keys typed on the terminal or the 6845 screen arrive here.
  - VIA (6522): Base Address $6000
    - Port B ($6000): LCD data bus, also drives 8 LEDs (DDRB at $6002)
    - Port A ($6001): LCD control (Bit 0: E, Bit 1: RW, Bit 2: RS; DDRA at $6003)
    - The LCD busy flag can be read on Port B bit 7 with RW = 1 and E = 1.
  - ROM: $8000 - $FFFF (reset vector defaults to $8000)

  Task: Write 6502 Assembly code for the user's request.

  Assembler syntax:
  - Standard mnemonics; labels with or without a colon; constants as NAME = value.
  - Numbers: $hex, %binary, decimal, "c" for a character. Expressions may use + and -,
    and <expr / >expr for the low / high byte. Accumulator shifts may be written ASL or ASL A.
  - Directives: .ORG, .BYTE (numbers and "strings"), .WORD, .ASCII, .ASCIIZ, .RES n (reserve RAM).
  - Code and data must be in ROM ($8000+); put variables in zero page or RAM via constants or .RES.

  Constraints:
  - Use .ORG $8000 for the code start.
  - Add comments explaining lines.
  - If using the LCD, remember to pulse the E bit (Bit 0 of Port A) to send data.
  - Initialize the Stack Pointer (LDX #$FF, TXS).
  - Return ONLY the assembly code, no markdown backticks.
`;

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

export const generateAssemblyCode = async (prompt: string): Promise<string> => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    return "; Error: API Key not found in environment.";
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3-pro-preview';

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: `Write code to: ${prompt}` }] }],
        }),
      }
    );

    if (!response.ok) {
      console.error(`Gemini API error: ${response.status} ${response.statusText}`);
      return "; Error generating code with Gemini.";
    }

    const data: GeminiResponse = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    return text?.trim() || "; No code generated";
  } catch (error) {
    console.error(error);
    return "; Error generating code with Gemini.";
  }
};
