; Knight Rider LED Effect
; Single LED bounces back and forth
; Runs at 1 MHz: about eight steps a second

.ORG $8000

VIA_PORTB = $6000
VIA_DDRB  = $6002

RESET:
  LDX #$FF
  TXS

  ; Set Port B as output
  LDA #$FF
  STA VIA_DDRB

  ; Start with leftmost LED
  LDA #$80

SCAN_RIGHT:
  STA VIA_PORTB
  JSR DELAY
  LSR              ; Shift right
  CMP #$01
  BNE SCAN_RIGHT

SCAN_LEFT:
  STA VIA_PORTB
  JSR DELAY
  ASL              ; Shift left
  CMP #$80
  BNE SCAN_LEFT

  JMP SCAN_RIGHT

DELAY:
  PHA
  LDX #$80
DELAY1:
  LDY #$FF
DELAY2:
  DEY
  BNE DELAY2
  DEX
  BNE DELAY1
  PLA
  RTS
