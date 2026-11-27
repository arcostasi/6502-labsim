; Fibonacci Sequence on Serial Terminal
; Displays: 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233...

.ORG $8000

; ACIA Registers
ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

; Zero page variables
FIB_A = $00
FIB_B = $01
FIB_C = $02
TEMP  = $03
HUNDREDS_FLAG = $04

RESET:
  LDX #$FF
  TXS

  ; Init ACIA
  LDA #$00
  STA ACIA_STAT    ; Programmed reset
  LDA #$1F         ; 19200 baud, 8-N-1
  STA ACIA_CTRL
  LDA #$0B         ; No parity, RTS low, TX/RX int off
  STA ACIA_CMD

  ; Print header
  LDX #0
PRINT_HEADER:
  LDA HEADER_MSG,X
  BEQ START_FIB
  JSR SEND_CHAR
  INX
  JMP PRINT_HEADER

START_FIB:
  ; Init Fibonacci: A=0, B=1
  LDA #0
  STA FIB_A
  LDA #1
  STA FIB_B

FIB_LOOP:
  ; Display B (current fib number)
  LDA FIB_B
  JSR PRINT_NUM

  ; C = A + B: a carry means the next number no longer fits in a byte
  LDA FIB_A
  CLC
  ADC FIB_B
  STA FIB_C
  BCS OVERFLOW

  ; Print comma and space
  LDA #","
  JSR SEND_CHAR
  LDA #" "
  JSR SEND_CHAR

  ; Shift: A = B, B = C
  LDA FIB_B
  STA FIB_A
  LDA FIB_C
  STA FIB_B

  ; Small delay for visual effect
  LDY #$20
DELAY_OUTER:
  LDX #$FF
DELAY_INNER:
  DEX
  BNE DELAY_INNER
  DEY
  BNE DELAY_OUTER

  JMP FIB_LOOP

OVERFLOW:
  ; Print newline and done message
  LDA #$0D
  JSR SEND_CHAR
  LDX #0
PRINT_DONE:
  LDA DONE_MSG,X
  BEQ HALT
  JSR SEND_CHAR
  INX
  JMP PRINT_DONE

HALT:
  JMP HALT

; Print number in A as decimal (0-255)
PRINT_NUM:
  STA TEMP
  LDA #0
  STA HUNDREDS_FLAG
  LDX #0           ; Hundreds
  LDY #0           ; Tens

  ; Count hundreds
HUNDREDS:
  LDA TEMP
  CMP #100
  BCC DO_TENS
  SEC
  SBC #100
  STA TEMP
  INX
  JMP HUNDREDS

DO_TENS:
  LDA TEMP
  CMP #10
  BCC DO_ONES
  SEC
  SBC #10
  STA TEMP
  INY
  JMP DO_TENS

DO_ONES:
  ; Print hundreds if non-zero
  CPX #0
  BEQ SKIP_HUNDREDS
  TXA
  CLC
  ADC #"0"
  JSR SEND_CHAR
  LDA #1
  STA HUNDREDS_FLAG

SKIP_HUNDREDS:
  ; Print tens if hundreds printed or tens non-zero
  LDA HUNDREDS_FLAG
  BNE PRINT_TENS
  CPY #0
  BEQ SKIP_TENS
PRINT_TENS:
  TYA
  CLC
  ADC #"0"
  JSR SEND_CHAR

SKIP_TENS:
  ; Always print ones
  LDA TEMP
  CLC
  ADC #"0"
  JSR SEND_CHAR
  RTS

; Send character in A via serial
SEND_CHAR:
  PHA
WAIT_TX:
  LDA ACIA_STAT
  AND #$10         ; Check TDRE (bit 4)
  BEQ WAIT_TX
  PLA
  STA ACIA_DATA
  RTS

HEADER_MSG:
  .BYTE "Fibonacci Sequence:", $0D, $0A, 0

DONE_MSG:
  .BYTE "Overflow! Sequence complete.", 0
