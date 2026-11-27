; Ben Eater "Hello World"
; 6522 VIA Mapped to $6000
; Port B ($6000) = Data
; Port A ($6001) = Control (E=Bit0, RW=Bit1, RS=Bit2)

.ORG $8000

RESET:
  LDX #$FF
  TXS         ; Init Stack

  LDA #$FF
  STA $6002   ; Set DDRB (Data) to output
  STA $6003   ; Set DDRA (Control) to output

  ; Init LCD (Function Set: 8-bit, 2-line, 5x8)
  LDA #%00111000
  JSR LCD_INST

  ; Display On/Off Control (Display On, Cursor On, Blink Off)
  LDA #%00001110
  JSR LCD_INST

  ; Entry Mode Set (Increment, No Shift)
  LDA #%00000110
  JSR LCD_INST

  ; Clear Display
  LDA #%00000001
  JSR LCD_INST

  ; Print Characters
  LDA #"H"
  JSR LCD_CHAR
  LDA #"E"
  JSR LCD_CHAR
  LDA #"L"
  JSR LCD_CHAR
  LDA #"L"
  JSR LCD_CHAR
  LDA #"O"
  JSR LCD_CHAR
  LDA #" "
  JSR LCD_CHAR
  LDA #"W"
  JSR LCD_CHAR
  LDA #"O"
  JSR LCD_CHAR
  LDA #"R"
  JSR LCD_CHAR
  LDA #"L"
  JSR LCD_CHAR
  LDA #"D"
  JSR LCD_CHAR

LOOP:
  JMP LOOP

LCD_INST:
  JSR CHECK_BUSY
  STA $6000  ; Put instruction on Port B
  LDA #0     ; RS=0, RW=0, E=0
  STA $6001
  LDA #1     ; E=1 (Enable High)
  STA $6001
  LDA #0     ; E=0 (Enable Low - Latch)
  STA $6001
  RTS

LCD_CHAR:
  JSR CHECK_BUSY
  STA $6000  ; Put char on Port B
  LDA #%00000100 ; RS=1, RW=0, E=0
  STA $6001
  LDA #%00000101 ; E=1
  STA $6001
  LDA #%00000100 ; E=0
  STA $6001
  RTS

CHECK_BUSY:
  ; Simplified: Just return.
  ; Real HW would check Busy Flag, but for sim we assume instant.
  RTS
