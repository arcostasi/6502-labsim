; ACIA 6551 Serial Echo
; Type in the terminal and see characters echoed back
; ACIA Mapped to $5000-$5003

.ORG $8000

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

RESET:
  LDX #$FF
  TXS              ; Init Stack

  ; Initialize ACIA
  LDA #$00
  STA ACIA_STAT    ; Programmed reset
  LDA #$1F         ; 19200 baud, 8-N-1
  STA ACIA_CTRL
  LDA #$0B         ; No parity, DTR active
  STA ACIA_CMD

  ; Print prompt
  LDX #0
PRINT_PROMPT:
  LDA PROMPT,X
  BEQ MAIN_LOOP
  JSR SEND_CHAR
  INX
  JMP PRINT_PROMPT

MAIN_LOOP:
  ; Check for received character
  LDA ACIA_STAT
  AND #$08         ; Check RDRF (bit 3)
  BEQ MAIN_LOOP    ; No data, keep waiting

  ; Read and echo character
  LDA ACIA_DATA    ; Read received char
  JSR SEND_CHAR    ; Echo it back

  ; Check for CR (Enter)
  CMP #$0D
  BNE MAIN_LOOP

  ; Send LF after CR for newline
  LDA #$0A
  JSR SEND_CHAR
  JMP MAIN_LOOP

SEND_CHAR:
  PHA
WAIT_TX:
  LDA ACIA_STAT
  AND #$10         ; TDRE
  BEQ WAIT_TX
  PLA
  STA ACIA_DATA
  RTS

PROMPT:
  .BYTE "Echo Terminal Ready!", $0D, $0A
  .BYTE "Type something: ", 0
