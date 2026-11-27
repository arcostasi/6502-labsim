; LED Blink on VIA Port B
; All 8 LEDs blink together
; Runs at 1 MHz: the delay loop gives about two blinks a second

.ORG $8000

VIA_PORTB = $6000
VIA_DDRB  = $6002

RESET:
  LDX #$FF
  TXS

  ; Set Port B as output
  LDA #$FF
  STA VIA_DDRB

BLINK_LOOP:
  ; LEDs ON
  LDA #$FF
  STA VIA_PORTB
  JSR DELAY

  ; LEDs OFF
  LDA #$00
  STA VIA_PORTB
  JSR DELAY

  JMP BLINK_LOOP

DELAY:
  LDX #$FF
DELAY1:
  LDY #$FF
DELAY2:
  DEY
  BNE DELAY2
  DEX
  BNE DELAY1
  RTS
