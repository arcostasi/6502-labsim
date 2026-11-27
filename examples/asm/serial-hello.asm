; ACIA 6551 Serial "Hello World"
; ACIA Mapped to $5000-$5003
; $5000 = Data (TX/RX)
; $5001 = Status (R) / Reset (W)
; $5002 = Command
; $5003 = Control

.ORG $8000

; ACIA Registers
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
  LDA #$1F         ; 19200 baud, 8-N-1, internal clock
  STA ACIA_CTRL
  LDA #$0B         ; No parity, echo off, TX int off, RX int off, DTR active
  STA ACIA_CMD

  ; Print welcome message
  LDX #0
PRINT_LOOP:
  LDA MESSAGE,X
  BEQ DONE         ; If null terminator, done
  JSR SEND_CHAR
  INX
  JMP PRINT_LOOP

DONE:
  ; Send newline
  LDA #$0D         ; CR
  JSR SEND_CHAR

LOOP:
  JMP LOOP

; Send character in A via serial
SEND_CHAR:
  PHA
WAIT_TX:
  LDA ACIA_STAT
  AND #$10         ; Check TDRE (bit 4)
  BEQ WAIT_TX      ; Wait until TX empty
  PLA
  STA ACIA_DATA    ; Send character
  RTS

MESSAGE:
  .BYTE "Hello from 6502 Serial!", 0
