; Simple Serial Calculator
; Enter two single-digit numbers to add
; Example: Type "3" then "5" to get "3 + 5 = 8"

.ORG $8000

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

NUM1 = $00
NUM2 = $01
RESULT = $02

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

CALC_LOOP:
  ; Print prompt
  LDX #0
PROMPT:
  LDA PROMPT_MSG,X
  BEQ GET_NUM1
  JSR SEND_CHAR
  INX
  JMP PROMPT

GET_NUM1:
  JSR GET_DIGIT
  STA NUM1
  ; Echo the digit as ASCII
  CLC
  ADC #"0"
  JSR SEND_CHAR

  ; Print " + "
  LDA #" "
  JSR SEND_CHAR
  LDA #"+"
  JSR SEND_CHAR
  LDA #" "
  JSR SEND_CHAR

GET_NUM2:
  JSR GET_DIGIT
  STA NUM2
  ; Echo the digit as ASCII
  CLC
  ADC #"0"
  JSR SEND_CHAR

  ; Print " = "
  LDA #" "
  JSR SEND_CHAR
  LDA #"="
  JSR SEND_CHAR
  LDA #" "
  JSR SEND_CHAR

  ; Calculate result
  LDA NUM1
  CLC
  ADC NUM2
  STA RESULT

  ; Print result (0-18 max)
  LDA RESULT
  CMP #10
  BCC SINGLE_DIGIT

  ; Two digits
  LDA #"1"
  JSR SEND_CHAR
  LDA RESULT
  SEC
  SBC #10

SINGLE_DIGIT:
  CLC
  ADC #"0"
  JSR SEND_CHAR

  ; Newline
  LDA #$0D
  JSR SEND_CHAR

  JMP CALC_LOOP

; Get digit 0-9, return value in A
GET_DIGIT:
WAIT_KEY:
  LDA ACIA_STAT
  AND #$08
  BEQ WAIT_KEY
  LDA ACIA_DATA

  ; Validate 0-9
  CMP #"0"
  BCC WAIT_KEY
  CMP #":"         ; "9" + 1
  BCS WAIT_KEY

  ; Convert ASCII to value
  SEC
  SBC #"0"
  RTS

SEND_CHAR:
  PHA
WAIT_TX:
  LDA ACIA_STAT
  AND #$10
  BEQ WAIT_TX
  PLA
  STA ACIA_DATA
  RTS

PROMPT_MSG:
  .BYTE $0D, $0A, "Enter two digits: ", 0
