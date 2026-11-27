; Binary Counter on VIA Port B
; Watch the LEDs count in binary!
; Runs at 1 MHz: the delay loop gives about three counts a second

.ORG $8000

VIA_PORTB = $6000
VIA_DDRB  = $6002

RESET:
  LDX #$FF
  TXS              ; Init Stack

  ; Set Port B as output
  LDA #$FF
  STA VIA_DDRB

  ; Start counter at 0
  LDA #0

COUNT_LOOP:
  STA VIA_PORTB    ; Output to LEDs

  ; Delay loop
  LDX #$FF
DELAY1:
  LDY #$FF
DELAY2:
  DEY
  BNE DELAY2
  DEX
  BNE DELAY1

  ; Increment and continue
  CLC
  ADC #1
  JMP COUNT_LOOP
