; VIA timer interrupts: a binary seconds counter on the Port B LEDs
;
; Timer 1 of the 6522 runs free and raises an IRQ 20 times a second
; (every 50,000 cycles at 1 MHz). The main program does nothing at all:
; the interrupt handler counts the ticks and, every 20 of them, adds one
; to the number shown on Port B.
;
; Try the push buttons on the VIA panel:
;   CA1 - IRQ  clears the count (a falling edge on CA1 raises an IRQ)
;   NMI        pauses / resumes counting (non-maskable interrupt)
;
; Runs at 1 MHz.

.ORG $8000

PORTB = $6000
PORTA = $6001
DDRB  = $6002
T1CL  = $6004
T1CH  = $6005
ACR   = $600B
PCR   = $600C
IFR   = $600D
IER   = $600E

TICKS_PER_SECOND = 20
PERIOD = 50000            ; cycles between timer interrupts

TICKS  = $00              ; timer ticks since the last count
COUNT  = $01              ; value shown on the LEDs
PAUSED = $02              ; non-zero while the NMI button has paused us

RESET:
  SEI                     ; no interrupts while we set things up
  LDX #$FF
  TXS
  CLD

  LDA #$FF
  STA DDRB                ; Port B: all outputs
  LDA #0
  STA PORTB
  STA TICKS
  STA COUNT
  STA PAUSED

  LDA #%01000000          ; ACR: timer 1 free-running
  STA ACR
  LDA #0                  ; PCR: CA1 interrupts on a falling edge
  STA PCR

  ; A free-running T1 interrupts every latch + 2 cycles.
  LDA #<PERIOD-2
  STA T1CL
  LDA #>PERIOD-2
  STA T1CH                ; writing the high byte starts the timer

  LDA #%11000010          ; IER: set (bit 7) T1 (bit 6) and CA1 (bit 1)
  STA IER
  CLI                     ; let interrupts in

MAIN:
  JMP MAIN                ; all the work happens in the handlers

; ---- IRQ: timer tick or CA1 button ------------------------------------------
IRQ:
  PHA
  LDA IFR
  AND #%01000000          ; timer 1?
  BEQ CHECK_CA1
  LDA T1CL                ; reading T1C-L clears the T1 flag
  LDA PAUSED
  BNE CHECK_CA1
  INC TICKS
  LDA TICKS
  CMP #TICKS_PER_SECOND
  BNE CHECK_CA1
  LDA #0
  STA TICKS
  INC COUNT
  LDA COUNT
  STA PORTB

CHECK_CA1:
  LDA IFR
  AND #%00000010          ; CA1 (button)?
  BEQ IRQ_DONE
  LDA PORTA               ; reading Port A clears the CA1 flag
  LDA #0
  STA COUNT
  STA TICKS
  STA PORTB

IRQ_DONE:
  PLA
  RTI

; ---- NMI: pause / resume ------------------------------------------------------
NMI:
  PHA
  LDA PAUSED
  EOR #$FF
  STA PAUSED
  PLA
  RTI

; ---- Vectors --------------------------------------------------------------------
.ORG $FFFA
  .WORD NMI
  .WORD RESET
  .WORD IRQ
