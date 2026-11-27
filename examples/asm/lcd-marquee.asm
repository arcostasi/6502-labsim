; ---------------------------------------------------------------------------
; LCD - Marquee
;
; A message longer than the display scrolls across line 1, like a shop
; sign, while line 2 stays still. The 16 visible characters are a window
; that slides one position per step and wraps around the end of the text.
;
; Shows how to address any position with "set DDRAM address"
; (%1000_0000 + address; line 2 starts at $40) and the busy-flag wait.
; LCD wiring: Port B = D0-D7, Port A bit 0 = E, bit 1 = RW, bit 2 = RS.
; Runs at 1 MHz.
; ---------------------------------------------------------------------------

PORTB = $6000
PORTA = $6001
DDRB  = $6002
DDRA  = $6003

E  = %00000001
RW = %00000010
RS = %00000100

OFFSET = $00         ; where the window starts in MESSAGE

.ORG $8000

RESET:
  LDX #$FF
  TXS
  LDA #%11111111
  STA DDRB
  LDA #E+RW+RS
  STA DDRA

  LDA #%00111000     ; 8-bit bus, 2 lines, 5x8 font
  JSR LCD_INSTRUCTION
  LDA #%00001100     ; display on, cursor off
  JSR LCD_INSTRUCTION
  LDA #%00000110     ; move right after each character
  JSR LCD_INSTRUCTION
  LDA #%00000001     ; clear
  JSR LCD_INSTRUCTION

  LDA #%11000000     ; line 2, column 0
  JSR LCD_INSTRUCTION
  LDX #0
FOOTER:
  LDA FOOTER_TEXT,X
  BEQ START
  JSR PRINT_CHAR
  INX
  JMP FOOTER

START:
  LDA #0
  STA OFFSET

FRAME:
  LDA #%10000000     ; line 1, column 0
  JSR LCD_INSTRUCTION
  LDX OFFSET         ; X walks the message, Y counts 16 columns
  LDY #16
SHOW:
  LDA MESSAGE,X
  BNE SHOW_CHAR
  LDX #0             ; end of the text: continue from its start
  LDA MESSAGE,X
SHOW_CHAR:
  JSR PRINT_CHAR
  INX
  DEY
  BNE SHOW

  INC OFFSET         ; slide the window one character
  LDX OFFSET
  LDA MESSAGE,X
  BNE PAUSE
  LDA #0             ; wrapped all the way round
  STA OFFSET
PAUSE:
  JSR DELAY
  JMP FRAME

; About 0.2 s at 1 MHz.
DELAY:
  LDX #150
DELAY_OUTER:
  LDY #0
DELAY_INNER:
  DEY
  BNE DELAY_INNER
  DEX
  BNE DELAY_OUTER
  RTS

LCD_WAIT:
  PHA
  LDA #%00000000     ; Port B as input to read the busy flag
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
  LDA #%11111111
  STA DDRB
  PLA
  RTS

LCD_INSTRUCTION:
  JSR LCD_WAIT
  STA PORTB
  LDA #0
  STA PORTA
  LDA #E
  STA PORTA
  LDA #0
  STA PORTA
  RTS

PRINT_CHAR:
  JSR LCD_WAIT
  STA PORTB
  LDA #RS
  STA PORTA
  LDA #RS+E
  STA PORTA
  LDA #RS
  STA PORTA
  RTS

MESSAGE:
  .ASCIIZ "*** Welcome to the 6502 Laboratory: a breadboard computer with a 6522 VIA, a 6551 ACIA and a 6845 CRTC ... "
FOOTER_TEXT:
  .ASCIIZ "  6502 LAB SIM  "
