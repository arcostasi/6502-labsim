; Stack Operations Demo
; Shows how the 6502 stack works
; Output via serial terminal

.ORG $8000

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

RESET:
  LDX #$FF
  TXS              ; Init stack at $01FF

  ; Init ACIA
  LDA #$00
  STA ACIA_STAT
  LDA #$1F
  STA ACIA_CTRL
  LDA #$0B
  STA ACIA_CMD

  ; Print header
  LDX #0
HDR:
  LDA HEADER,X
  BEQ DEMO
  JSR SEND_CHAR
  INX
  JMP HDR

DEMO:
  ; Show initial SP
  JSR PRINT_SP

  ; Push some values
  LDA #$AA
  PHA
  JSR PRINT_PUSH
  JSR PRINT_SP

  LDA #$BB
  PHA
  JSR PRINT_PUSH
  JSR PRINT_SP

  LDA #$CC
  PHA
  JSR PRINT_PUSH
  JSR PRINT_SP

  ; Pop values back
  JSR NEWLINE
  PLA
  JSR PRINT_POP
  JSR PRINT_SP

  PLA
  JSR PRINT_POP
  JSR PRINT_SP

  PLA
  JSR PRINT_POP
  JSR PRINT_SP

DONE:
  JMP DONE

PRINT_SP:
  LDX #0
SP_MSG:
  LDA SP_STR,X
  BEQ SP_VAL
  JSR SEND_CHAR
  INX
  JMP SP_MSG
SP_VAL:
  TSX              ; Get SP into X...
  INX              ; ...skipping the 2-byte return address that
  INX              ; JSR PRINT_SP pushed, to show the caller's SP
  TXA
  JSR PRINT_HEX
  JSR NEWLINE
  RTS

PRINT_PUSH:
  PHA
  LDX #0
PUSH_MSG:
  LDA PUSHED,X
  BEQ PUSH_VAL
  JSR SEND_CHAR
  INX
  JMP PUSH_MSG
PUSH_VAL:
  PLA              ; Balance the PHA above, or RTS would return to garbage
  JSR PRINT_HEX
  RTS

PRINT_POP:
  PHA
  LDX #0
POP_MSG:
  LDA POPPED,X
  BEQ POP_VAL
  JSR SEND_CHAR
  INX
  JMP POP_MSG
POP_VAL:
  PLA
  JSR PRINT_HEX
  RTS

NEWLINE:
  LDA #$0D
  JSR SEND_CHAR
  RTS

PRINT_HEX:
  PHA
  LSR
  LSR
  LSR
  LSR
  JSR NIBBLE
  PLA
  AND #$0F
  JSR NIBBLE
  RTS

NIBBLE:
  CMP #$0A
  BCC DIGIT
  CLC
  ADC #"A"-10
  JMP SEND_CHAR
DIGIT:
  CLC
  ADC #"0"
  JMP SEND_CHAR

SEND_CHAR:
  PHA
WAIT:
  LDA ACIA_STAT
  AND #$10
  BEQ WAIT
  PLA
  STA ACIA_DATA
  RTS

HEADER:
  .BYTE "=== Stack Demo ===", $0D, $0A, 0
SP_STR:
  .BYTE "SP = $", 0
PUSHED:
  .BYTE "PUSH $", 0
POPPED:
  .BYTE "POP  $", 0
