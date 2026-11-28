; ===========================================================================
; blank.asm - your own 6502 program
;
; Title:   (name your program)
; Author:  (your name)
; Date:    (today)
; About:   (what it does, what you want to learn)
;
; A starting point for experiments: the lab's addresses are below as
; constants, the CPU is set up, and MAIN is waiting for your code.
; Press RUN (or STEP to go one instruction at a time) and watch the
; address and data buses at the top of the board.
;
; Memory map of the lab
;   $0000-$00FF  zero page  - fast variables, pointers for (zp),Y
;   $0100-$01FF  stack      - used by JSR/RTS, PHA/PLA
;   $0200-$3FFF  RAM
;   $4000-$47FF  6845 video RAM (80 x 25 characters, row r at $4000 + 80*r)
;   $4800-$4801  6845 CRTC registers (select / data)
;   $5000-$5003  6551 ACIA serial port (terminal and keyboard)
;   $6000-$600F  6522 VIA (LCD and LEDs)
;   $8000-$FFFF  EEPROM: this program (starts at $8000 after reset)
;
; Assembler cheat sheet
;   NAME = $10          constant          LABEL:      a place in the code
;   #$FF  #%1010  #10   immediate values  #"A"        a character
;   <ADDR  >ADDR        low / high byte   ADDR+1      address arithmetic
;   .BYTE 1, "text", 0  bytes             .WORD ADDR  16-bit values
;   .ASCIIZ "text"      string + 0        .RES 2      reserve RAM (after .ORG)
; ===========================================================================

; ---- hardware ------------------------------------------------------------
VIA_PORTB = $6000    ; LEDs and LCD data
VIA_PORTA = $6001    ; LCD control: bit 0 = E, bit 1 = RW, bit 2 = RS
VIA_DDRB  = $6002    ; 1 = output
VIA_DDRA  = $6003

ACIA_DATA = $5000    ; write = send, read = received key
ACIA_STAT = $5001    ; bit 4 = ready to send, bit 3 = key received
ACIA_CMD  = $5002
ACIA_CTRL = $5003

CRTC_ADDR = $4800
CRTC_DATA = $4801
VRAM      = $4000

; ---- variables (zero page) -----------------------------------------------
COUNT = $00

; ---- program -------------------------------------------------------------
.ORG $8000

RESET:
  LDX #$FF           ; stack pointer to the top of page $01
  TXS
  CLD                ; binary arithmetic (not BCD)

  LDA #%11111111     ; Port B as outputs: the 8 LEDs
  STA VIA_DDRB
  LDA #0
  STA COUNT

MAIN:
  ; Your code here. As a start, COUNT is shown on the LEDs.
  LDA COUNT
  STA VIA_PORTB
  INC COUNT

  JMP MAIN           ; and again, forever
