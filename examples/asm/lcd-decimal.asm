; ---------------------------------------------------------------------------
; LCD - Binary to decimal
;
; Inspired by Ben Eater's "binary to decimal" video: the 6502 has no divide
; instruction, so a 16-bit number is divided by 10 one bit at a time
; (shift, then subtract when the remainder reaches 10). Each division gives
; the next decimal digit, from the right. A counter shows it live:
;
;   line 1  Count: 1234      (decimal, built digit by digit)
;   line 2  0000010011010010 (the same 16 bits in binary)
;
; LCD wiring in this lab: Port B = D0-D7, Port A bit 0 = E, bit 1 = RW,
; bit 2 = RS. LCD_WAIT polls the busy flag like the real circuit does.
; Runs at 1 MHz.
; ---------------------------------------------------------------------------

PORTB = $6000
PORTA = $6001
DDRB  = $6002
DDRA  = $6003

E  = %00000001
RW = %00000010
RS = %00000100

COUNT = $00          ; 2 bytes: the number on display
VALUE = $02          ; 2 bytes: dividend, becomes the quotient
MOD10 = $04          ; 2 bytes: remainder
TEMP  = $06
BITS  = $07

.ORG $8000

RESET:
  LDX #$FF
  TXS
  LDA #%11111111     ; Port B: all outputs (LCD data)
  STA DDRB
  LDA #E+RW+RS       ; Port A: the three LCD control lines
  STA DDRA

  LDA #%00111000     ; function set: 8-bit bus, 2 lines, 5x8 font
  JSR LCD_INSTRUCTION
  LDA #%00001100     ; display on, cursor off, blink off
  JSR LCD_INSTRUCTION
  LDA #%00000110     ; entry mode: move right, no display shift
  JSR LCD_INSTRUCTION
  LDA #%00000001     ; clear display
  JSR LCD_INSTRUCTION

  LDA #0
  STA COUNT
  STA COUNT+1

LOOP:
  LDA #%10000000     ; DDRAM address $00: start of line 1
  JSR LCD_INSTRUCTION
  LDX #0
LABEL_LOOP:
  LDA LABEL_TEXT,X
  BEQ LABEL_DONE
  JSR PRINT_CHAR
  INX
  JMP LABEL_LOOP
LABEL_DONE:
  JSR PRINT_DECIMAL
  LDA #" "           ; wipe what a longer number left behind
  JSR PRINT_CHAR
  LDA #" "           ; (PRINT_CHAR does not keep A)
  JSR PRINT_CHAR

  LDA #%11000000     ; DDRAM address $40: start of line 2
  JSR LCD_INSTRUCTION
  LDA COUNT+1
  JSR PRINT_BITS
  LDA COUNT
  JSR PRINT_BITS

  INC COUNT          ; next number (16-bit increment)
  BNE WAIT
  INC COUNT+1
WAIT:
  JSR DELAY
  JMP LOOP

; Print COUNT in decimal. Digits come out right to left, so they are pushed
; on the stack and printed as they are pulled back off.
PRINT_DECIMAL:
  LDA COUNT
  STA VALUE
  LDA COUNT+1
  STA VALUE+1
  LDY #0             ; digits on the stack
DIVIDE:
  LDA #0
  STA MOD10
  STA MOD10+1
  CLC
  LDX #16
DIV_LOOP:
  ROL VALUE          ; shift the next dividend bit into the remainder;
  ROL VALUE+1        ; the carry shifted in is the last quotient bit
  ROL MOD10
  ROL MOD10+1
  SEC                ; remainder - 10
  LDA MOD10
  SBC #10
  STA TEMP
  LDA MOD10+1
  SBC #0
  BCC DIV_NEXT       ; remainder < 10: keep it (quotient bit 0)
  STA MOD10+1        ; else keep the difference (quotient bit 1)
  LDA TEMP
  STA MOD10
DIV_NEXT:
  DEX
  BNE DIV_LOOP
  ROL VALUE          ; shift in the final quotient bit
  ROL VALUE+1
  LDA MOD10          ; the remainder is the next digit
  CLC
  ADC #"0"
  PHA
  INY
  LDA VALUE          ; continue while the quotient is not zero
  ORA VALUE+1
  BNE DIVIDE
DIGITS:
  PLA
  JSR PRINT_CHAR
  DEY
  BNE DIGITS
  RTS

; Print the 8 bits of A as "0"/"1", most significant first.
PRINT_BITS:
  STA BITS
  LDX #8
BIT_LOOP:
  ASL BITS           ; next bit into the carry
  LDA #"0"
  ADC #0             ; "0" + carry
  JSR PRINT_CHAR
  DEX
  BNE BIT_LOOP
  RTS

; About 0.1 s at 1 MHz.
DELAY:
  LDX #75
DELAY_OUTER:
  LDY #0
DELAY_INNER:
  DEY
  BNE DELAY_INNER
  DEX
  BNE DELAY_OUTER
  RTS

; Wait until the LCD is ready: read the busy flag (D7) with RW=1.
LCD_WAIT:
  PHA
  LDA #%00000000     ; Port B as input
  STA DDRB
LCD_BUSY:
  LDA #RW
  STA PORTA
  LDA #RW+E
  STA PORTA
  LDA PORTB
  AND #%10000000
  BNE LCD_BUSY
  LDA #RW
  STA PORTA
  LDA #%11111111     ; Port B back to output
  STA DDRB
  PLA
  RTS

LCD_INSTRUCTION:
  JSR LCD_WAIT
  STA PORTB
  LDA #0             ; RS=0 (instruction), RW=0 (write)
  STA PORTA
  LDA #E             ; pulse E: the LCD latches on the falling edge
  STA PORTA
  LDA #0
  STA PORTA
  RTS

PRINT_CHAR:
  JSR LCD_WAIT
  STA PORTB
  LDA #RS            ; RS=1 (data), RW=0 (write)
  STA PORTA
  LDA #RS+E
  STA PORTA
  LDA #RS
  STA PORTA
  RTS

LABEL_TEXT:
  .ASCIIZ "Count: "
