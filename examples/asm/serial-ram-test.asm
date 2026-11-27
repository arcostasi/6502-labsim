; RAM Memory Test
; Tests first 256 bytes of RAM
; Results shown on serial terminal

.ORG $8000

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

TEST_ADDR = $00    ; Start of test area

RESET:
  LDX #$FF
  TXS

  ; Init ACIA
  LDA #$00
  STA ACIA_STAT
  LDA #$1F
  STA ACIA_CTRL
  LDA #$0B
  STA ACIA_CMD

  ; Print header
  LDX #0
PRINT_HDR:
  LDA HEADER,X
  BEQ START_TEST
  JSR SEND_CHAR
  INX
  JMP PRINT_HDR

START_TEST:
  ; Test pattern $AA
  LDA #$AA
  JSR TEST_PATTERN

  ; Test pattern $55
  LDA #$55
  JSR TEST_PATTERN

  ; Test pattern $FF
  LDA #$FF
  JSR TEST_PATTERN

  ; Test pattern $00
  LDA #$00
  JSR TEST_PATTERN

  ; Print success
  LDX #0
PRINT_OK:
  LDA SUCCESS,X
  BEQ DONE
  JSR SEND_CHAR
  INX
  JMP PRINT_OK

DONE:
  JMP DONE

; Test RAM with pattern in A
TEST_PATTERN:
  PHA              ; Save pattern

  ; Print "Testing $XX..."
  LDX #0
PRINT_TEST:
  LDA TESTING,X
  BEQ DO_WRITE
  JSR SEND_CHAR
  INX
  JMP PRINT_TEST

DO_WRITE:
  PLA
  PHA              ; Get pattern
  JSR PRINT_HEX    ; Print pattern value

  ; Write pattern to RAM
  PLA
  PHA
  LDX #$10         ; Start at $10 (skip ZP vars)
WRITE_LOOP:
  STA TEST_ADDR,X
  INX
  BNE WRITE_LOOP

  ; Verify pattern
  PLA
  LDX #$10
VERIFY_LOOP:
  CMP TEST_ADDR,X
  BNE FAIL
  INX
  BNE VERIFY_LOOP

  ; Print OK
  LDA #" "
  JSR SEND_CHAR
  LDA #"O"
  JSR SEND_CHAR
  LDA #"K"
  JSR SEND_CHAR
  LDA #$0D
  JSR SEND_CHAR
  RTS

FAIL:
  ; Print FAIL
  LDA #" "
  JSR SEND_CHAR
  LDA #"F"
  JSR SEND_CHAR
  LDA #"A"
  JSR SEND_CHAR
  LDA #"I"
  JSR SEND_CHAR
  LDA #"L"
  JSR SEND_CHAR
  JMP DONE

; Print A as hex
PRINT_HEX:
  PHA
  LSR
  LSR
  LSR
  LSR
  JSR PRINT_NIBBLE
  PLA
  AND #$0F
  JSR PRINT_NIBBLE
  RTS

PRINT_NIBBLE:
  CMP #$0A
  BCC IS_DIGIT
  CLC
  ADC #"A"-10
  JMP SEND_CHAR
IS_DIGIT:
  CLC
  ADC #"0"
  JMP SEND_CHAR

SEND_CHAR:
  PHA
WAIT_TX:
  LDA ACIA_STAT
  AND #$10
  BEQ WAIT_TX
  PLA
  STA ACIA_DATA
  RTS

HEADER:
  .BYTE "=== RAM Memory Test ===", $0D, $0A, 0

TESTING:
  .BYTE "Testing $", 0

SUCCESS:
  .BYTE $0D, $0A, "All tests PASSED!", $0D, $0A, 0
