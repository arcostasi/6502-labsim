const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const SYSTEM_PROMPT = `
  You are an expert 6502 Assembly programmer.
  The user is simulating a Ben Eater style 6502 breadboard computer.

  Hardware Configuration:
  - RAM: $0000 - $3FFF
  - VIA (6522): Base Address $6000
    - Port B ($6000): Data Bus for LCD
    - Port A ($6001): Control Signals for LCD (Bit 0: E, Bit 1: RW, Bit 2: RS)
  - ROM: $8000 - $FFFF

  Task: Write 6502 Assembly code for the user's request.

  Constraints:
  - Use standard mnemonics (LDA, STA, etc.).
  - Use .ORG $8000 for the code start.
  - Add comments explaining lines.
  - If using the LCD, remember to toggle the E bit (Bit 0 of Port A) to send data.
  - Initialize the Stack Pointer if needed (LDX #$FF, TXS).
  - Ensure you define the Reset Vector at the end if you output a full program, BUT mostly prefer just the snippet starting at $8000.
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
