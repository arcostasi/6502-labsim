; ---------------------------------------------------------------------------
; Atari 2600 - TIA test card
;
; A 4 KB cartridge written for this lab (MIT, like the rest of the project)
; to check the emulated 2600 and its video system at a glance. It is built
; by the lab's own assembler and plugged into the cartridge slot.
;
; Top to bottom (NTSC: 3 VSYNC + 37 VBLANK + 192 visible + 30 overscan):
;   rows   0-7    border (background colour; turns red on a collision)
;   rows   8-135  all 128 colours, one per row (hue 0-15 x luminance 0-7)
;                 - P0, a white arrow, bounces left and right (HMOVE)
;                 - P1, a black arrow, reflected (REFP1), three close copies
;                 - M0 (8 px), M1 (1 px) and the ball (8 px) as vertical bars
;                 - playfield walls 4 px wide at both edges (reflected PF)
;   rows 136-183  eight grey steps; PF1 bars in score mode (left half in the
;                 P0 colour, right half in the P1 colour)
;   rows 184-191  border
;
; The vertical blank and overscan are timed with the RIOT timer (TIM64T).
;
; Controls (left joystick and console):
;   left / right   steer the white arrow
;   fire           play a tone while held (silent otherwise)
;   RESET          put the arrow back at the left
;
; The border flashes red whenever the white arrow touches a black one
; (P0-P1 collision latch, CXPPMM).
; ---------------------------------------------------------------------------

; TIA write registers
VSYNC  = $00
VBLANK = $01
WSYNC  = $02
NUSIZ0 = $04
NUSIZ1 = $05
COLUP0 = $06
COLUP1 = $07
COLUPF = $08
COLUBK = $09
CTRLPF = $0A
REFP0  = $0B
REFP1  = $0C
PF0    = $0D
PF1    = $0E
PF2    = $0F
RESP0  = $10
AUDC0  = $15
AUDF0  = $17
AUDV0  = $19
GRP0   = $1B
GRP1   = $1C
ENAM0  = $1D
ENAM1  = $1E
ENABL  = $1F
HMP0   = $20
HMOVE  = $2A
CXCLR  = $2C

; TIA read registers
CXPPMM = $07
INPT4  = $0C

; RIOT
SWCHA  = $0280
SWCHB  = $0282
INTIM  = $0284
TIM64T = $0296

; RAM
POSX   = $80          ; horizontal position of P0 (the white arrow)
DIR    = $81          ; its direction: $01 right, $FF left
BORDER = $82          ; border colour for the next frame
HIT    = $83          ; frames left to show the collision colour

; Layout and colours
SPRITE_ROW = 56       ; first palette row of the arrows
P1_X   = 60
M0_X   = 148
M1_X   = 140
BL_X   = 12
MIN_X  = 16
MAX_X  = 140
WHITE  = $0E
BLACK  = $00
RED    = $44

.ORG $F000

; ---- PosObject: put object X (0 P0, 1 P1, 2 M0, 3 M1, 4 BL) at column A --
; The classic divide-by-15 loop: coarse position with RESxx, the remainder
; as fine motion in HMxx (applied by the HMOVE after all the calls). It sits
; at the very start of the ROM so its branch never crosses a page.
POSOBJ:
  STA WSYNC
  SEC
DIVIDE:
  SBC #15
  BCS DIVIDE
  EOR #7
  ASL
  ASL
  ASL
  ASL
  STA HMP0,X
  STA RESP0,X
  RTS

; ---- Power on ------------------------------------------------------------
RESET:
  SEI
  CLD
  LDX #0
  TXA
CLEAR:                ; zero $00-$FF: the TIA registers and the RAM
  DEX
  TXS
  PHA
  BNE CLEAR           ; ends with SP = $FF

  LDA #MIN_X
  STA POSX
  LDA #1
  STA DIR
  LDA #WHITE
  STA BORDER

; ---- One frame -----------------------------------------------------------
FRAME:
  LDA #2
  STA VBLANK          ; beam off
  STA VSYNC
  STA WSYNC           ; 3 lines of vertical sync
  STA WSYNC
  STA WSYNC
  LDA #0
  STA VSYNC

  LDA #44             ; 37 lines of vertical blank (timer + the final WSYNC)
  STA TIM64T

  LDA POSX            ; position the five objects
  LDX #0
  JSR POSOBJ
  LDA #P1_X
  LDX #1
  JSR POSOBJ
  LDA #M0_X
  LDX #2
  JSR POSOBJ
  LDA #M1_X
  LDX #3
  JSR POSOBJ
  LDA #BL_X
  LDX #4
  JSR POSOBJ
  STA WSYNC
  STA HMOVE           ; apply the fine motion

  LDA #$30            ; M0 8 px wide, one P0
  STA NUSIZ0
  LDA #$03            ; M1 1 px wide, three close copies of P1
  STA NUSIZ1
  LDA #8              ; P1 mirrored
  STA REFP1
  LDA #WHITE
  STA COLUP0
  STA COLUPF
  LDA #BLACK
  STA COLUP1
  LDA #$31            ; reflected playfield, ball 8 px wide
  STA CTRLPF
  LDA #$10            ; a 4 px wall at each edge
  STA PF0
  LDA #0
  STA PF1
  STA PF2
  STA GRP0
  STA GRP1
  LDA #2              ; missiles and ball on for the whole picture
  STA ENAM0
  STA ENAM1
  STA ENABL
  LDA BORDER
  STA COLUBK

WAIT_VBLANK:
  LDA INTIM
  BNE WAIT_VBLANK
  STA WSYNC
  STA VBLANK          ; A = 0: beam on, row 0

; ---- Rows 0-7: top border --------------------------------------------------
  LDX #7
TOP_BORDER:
  STA WSYNC
  DEX
  BNE TOP_BORDER

; ---- Rows 8-135: the 128 colours, with the arrows -------------------------
; Each row starts by storing the graphics prepared on the row before, so the
; arrows change exactly at the left edge.
  LDY #0              ; palette row 0-127
  LDA #0              ; arrow graphics for row 0
PALETTE:
  STA WSYNC
  STA GRP0
  STA GRP1
  TYA
  ASL                 ; colour = row x 2 (hue in bits 7-4, luminance 3-1)
  STA COLUBK
  INY                 ; graphics for the next row
  TYA
  SEC
  SBC #SPRITE_ROW
  CMP #16
  BCC ARROW_ROW
  LDA #0
  BEQ NEXT_ROW
ARROW_ROW:
  TAX
  LDA ARROW,X
NEXT_ROW:
  CPY #128
  BNE PALETTE

  LDA #0
  STA GRP0
  STA GRP1

; ---- Rows 136-183: grey steps, playfield in score mode --------------------
  LDX #0              ; step 0-7, 6 rows each
GREY_STEP:
  LDY #6
GREY_ROW:
  STA WSYNC
  TXA
  ASL                 ; grey luminance 0, 2, ... 14
  STA COLUBK
  LDA #$33            ; reflected + score mode, ball 8 px
  STA CTRLPF
  LDA #%01010101
  STA PF1
  DEY
  BNE GREY_ROW
  INX
  CPX #8
  BNE GREY_STEP

; ---- Rows 184-191: bottom border -------------------------------------------
  LDY #8
BOTTOM_BORDER:
  STA WSYNC
  LDA BORDER
  STA COLUBK
  LDA #0
  STA PF1
  LDA #$31
  STA CTRLPF
  DEY
  BNE BOTTOM_BORDER

; ---- Overscan: 30 lines, timed by the RIOT ---------------------------------
  STA WSYNC
  LDA #2
  STA VBLANK
  LDA #36             ; 30 lines of overscan (timer + the final WSYNC)
  STA TIM64T
  LDA #0
  STA ENAM0
  STA ENAM1
  STA ENABL
  STA COLUBK

  ; Collision: P0 touched P1 during the frame -> red border for 8 frames.
  BIT CXPPMM
  BPL NO_HIT
  LDA #8
  STA HIT
NO_HIT:
  STA CXCLR
  LDA #WHITE
  LDX HIT
  BEQ SET_BORDER
  DEC HIT
  LDA #RED
SET_BORDER:
  STA BORDER

  ; Joystick: right / left choose the direction (bits are 0 when pressed).
  LDA SWCHA
  BMI NOT_RIGHT
  LDA #1
  STA DIR
NOT_RIGHT:
  LDA SWCHA
  AND #%01000000
  BNE NOT_LEFT
  LDA #$FF
  STA DIR
NOT_LEFT:

  ; Console RESET (SWCHB bit 0 low): back to the start.
  LDA SWCHB
  LSR
  BCS NO_RESET
  LDA #MIN_X
  STA POSX
  LDA #1
  STA DIR
NO_RESET:

  ; Move one pixel and bounce at the ends.
  LDA POSX
  CLC
  ADC DIR
  STA POSX
  CMP #MAX_X
  BCC BELOW_MAX
  LDA #$FF
  STA DIR
BELOW_MAX:
  LDA POSX
  CMP #MIN_X
  BCS ABOVE_MIN
  LDA #1
  STA DIR
ABOVE_MIN:

  ; Fire button (INPT4 bit 7 low): a 654 Hz pure tone while it is held.
  LDX #0
  BIT INPT4
  BMI SET_VOLUME
  LDA #4              ; pure tone
  STA AUDC0
  LDA #23             ; 31400 Hz / 2 / (23 + 1)
  STA AUDF0
  LDX #6
SET_VOLUME:
  STX AUDV0

WAIT_OVERSCAN:
  LDA INTIM
  BNE WAIT_OVERSCAN
  STA WSYNC
  JMP FRAME

; ---- Arrow: 8 x 16 (each row twice), pointing right; P1 shows it mirrored ---
ARROW:
  .BYTE %00010000
  .BYTE %00010000
  .BYTE %00011000
  .BYTE %00011000
  .BYTE %11111100
  .BYTE %11111100
  .BYTE %11111110
  .BYTE %11111110
  .BYTE %11111110
  .BYTE %11111110
  .BYTE %11111100
  .BYTE %11111100
  .BYTE %00011000
  .BYTE %00011000
  .BYTE %00010000
  .BYTE %00010000

; ---- Vectors ------------------------------------------------------------------
.ORG $FFFC
  .WORD RESET         ; reset
  .WORD RESET         ; IRQ/BRK (unused)
