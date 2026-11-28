; ---------------------------------------------------------------------------
; Atari 2600 - 6502 LAB DEMO
;
; A 4 KB cartridge written for this lab (MIT, like the rest of the project)
; and built by the lab's own assembler. SELECT steps through seven screens,
; RESET goes back to the title. Each one exercises a different part of the
; 2600; together they make a quick health check of the emulated TIA and RIOT.
;
;   0 TITLE     big playfield text (asymmetric playfield, rewritten mid-line)
;               with colour cycling, and a scrolling rainbow
;   1 TEST CARD all 128 colours; P0 / P1 (copies, reflection), M0, M1, ball,
;               playfield walls and score mode; the border turns red on a
;               P0-P1 collision. Joystick steers the white arrow.
;   2 SPRITES   two players bounce around; P0 changes size (NUSIZ), P1 faces
;               where it goes (REFP1); the sky flashes when they touch
;   3 RASTER    copper bars: a colour per scanline, two layers moving apart
;   4 SCROLLER  credits scrolling smoothly up the screen
;   5 SOUND     "Ode to Joy" with envelopes on two channels and VU meters;
;               fire mutes it (the only screen that makes sound by itself)
;   6 JOYSTICK  move the crosshair; hold fire for a tone that follows its
;               height; the console switches are read back as text
;
; Frames are NTSC: 3 VSYNC + 37 VBLANK + 192 visible + 30 overscan lines,
; timed with the RIOT timer (TIM64T). Every screen's kernel draws exactly
; 192 lines; the test suite checks each one.
;
; The text is made with tools/pf-text.mjs (node tools/pf-text.mjs NAME "TEXT"
; prints the bytes for a message of up to 10 characters).
; ---------------------------------------------------------------------------

; ---- TIA write registers ----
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
AUDC1  = $16
AUDF0  = $17
AUDF1  = $18
AUDV0  = $19
AUDV1  = $1A
GRP0   = $1B
GRP1   = $1C
ENAM0  = $1D
ENAM1  = $1E
ENABL  = $1F
HMP0   = $20
HMOVE  = $2A
HMCLR  = $2B
CXCLR  = $2C

; ---- TIA read registers ----
CXPPMM = $07
INPT4  = $0C

; ---- RIOT ----
SWCHA  = $0280
SWCHB  = $0282
INTIM  = $0284
TIM64T = $0296

; ---- RAM ($80-$FF; the stack uses the top few bytes) ----
FRAMECNT = $80        ; frames since power on
SCREEN   = $81        ; current screen, 0-6
SWPREV   = $82        ; SWCHB last frame (SELECT / RESET edges)
JPTR     = $83        ; 2 bytes: handler / kernel address for JMP (JPTR)
MSGPTR   = $85        ; 2 bytes: message for DRAWTEXT
TXTCOL   = $87        ; text colour
TXTBG    = $88        ; background colour from the line after the text
L0       = $89        ; playfield bytes of the text row being drawn:
L1       = $8A        ;   left PF0, PF1, PF2
L2       = $8B
R0       = $8C        ;   right PF0, PF1, PF2
R1       = $8D
R2       = $8E
TEMP     = $8F
TEMP2    = $90
POSX     = $91        ; test card: white arrow position and direction
DIR      = $92
BORDER   = $93        ; test card border colour
HIT      = $94        ; frames left to show a collision
S0X      = $95        ; sprites screen: positions (P0 x, y, P1 x, y)...
S0Y      = $96
S1X      = $97
S1Y      = $98
S0DX     = $99        ; ...and their steps (+1 / -1), 4 bytes after
S0DY     = $9A
S1DX     = $9B
S1DY     = $9C
G0       = $9D        ; player graphics prepared for the next line
G1       = $9E
SKYCOL   = $9F
PH1      = $A0        ; raster bars: phase of the background layer...
PH2      = $A1        ; ...and of the playfield layer
SCOFF    = $A2        ; scroller: pixel offset 0-26 and first message
SCIDX    = $A3
NOTEIDX  = $A4        ; sound: melody step, frames left in it,
NOTETIME = $A5
ENV0     = $A6        ;   envelopes of the two channels,
ENV1     = $A7
MUTE     = $A8        ;   $FF when muted,
FIREPREV = $A9        ;   fire button last frame,
VOL0     = $AA        ;   volumes actually sent to the TIA
VOL1     = $AB
JX       = $AC        ; joystick screen: crosshair position and colour
JY       = $AD
JCOL     = $AE

; ---- Layout and colours ----
NSCREENS  = 7
WHITE     = $0E
BLACK     = $00
RED       = $44
SKY       = $82
GROUND    = $C4
P1_X      = 60        ; test card object positions
M0_X      = 148
M1_X      = 140
BL_X      = 12
ARROW_ROW = 56        ; first palette row of the test card arrows
PLAY_LINES = 152      ; sprites screen: height of the sky
BOX_LINES = 92        ; joystick screen: inside of the box
NCREDITS  = 12

.ORG $F000

; ---- PosObject: put object X (0 P0, 1 P1, 2 M0, 3 M1, 4 BL) at column A --
; Divide by 15: coarse position with RESxx, the rest as fine motion in HMxx
; (applied by an HMOVE after the calls). First in the ROM, so the branch
; never crosses a page.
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

; ---- DRAWTEXT: one line of text, 27 scanlines -----------------------------
; MSGPTR points at 30 bytes (5 rows x left PF0 PF1 PF2, right PF0 PF1 PF2).
; A first line sets the colour (so the caller may use most of the line it
; calls from). Each row: a load line (playfield off, bytes copied to L0-R2),
; then 4 lines where the playfield is written twice: the left half before
; it is drawn, the right half after the left half has gone by (cycles 28,
; 38.7 and 49.3) and before its own pixels (49.3, 54.7 and 65.3). Then one
; blank line that sets the background to TXTBG. Needs CTRLPF = 0.
DRAWTEXT:
  STA WSYNC
  LDA TXTCOL
  STA COLUPF
  LDY #0
TEXT_ROW:
  STA WSYNC           ; load line: cycles 0-71
  LDA #0
  STA PF0
  STA PF1
  STA PF2
  LDX #4
  LDA (MSGPTR),Y
  STA L0
  INY
  LDA (MSGPTR),Y
  STA L1
  INY
  LDA (MSGPTR),Y
  STA L2
  INY
  LDA (MSGPTR),Y
  STA R0
  INY
  LDA (MSGPTR),Y
  STA R1
  INY
  LDA (MSGPTR),Y
  STA R2
TEXT_LINE:
  STA WSYNC
  LDA L0              ; left half
  STA PF0             ;  6
  LDA L1
  STA PF1             ; 12
  LDA L2
  STA PF2             ; 18
  NOP
  NOP
  NOP
  NOP
  NOP
  LDA R0              ; right half
  STA PF0             ; 34 (after 28, before 49.3)
  NOP
  NOP
  LDA R1
  STA PF1             ; 44 (after 38.7, before 54.7)
  NOP
  NOP
  LDA R2
  STA PF2             ; 54 (after 49.3, before 65.3)
  DEX
  BNE TEXT_LINE
  INY
  CPY #30
  BNE TEXT_ROW
  STA WSYNC           ; blank line after the text
  LDA #0
  STA PF0
  STA PF1
  STA PF2
  LDA TXTBG
  STA COLUBK
  RTS

; ---- SKIP: X blank lines (X >= 1) -------------------------------------------
SKIP:
  STA WSYNC
  DEX
  BNE SKIP
  RTS

; ---- Power on ---------------------------------------------------------------
RESET:
  SEI
  CLD
  LDX #0
  TXA
CLEAR:                ; zero the TIA registers and the RAM
  DEX
  TXS
  PHA
  BNE CLEAR

  LDA #16
  STA POSX
  LDA #1
  STA DIR
  STA S0DX
  STA S0DY
  STA S1DY
  LDA #$FF
  STA S1DX
  LDA #WHITE
  STA BORDER
  STA JCOL
  LDA #20
  STA S0X
  LDA #30
  STA S0Y
  LDA #100
  STA S1X
  LDA #90
  STA S1Y
  LDA #76
  STA JX
  LDA #38
  STA JY
  LDA SWCHB
  STA SWPREV
  JSR SCREEN_START

; ---- One frame --------------------------------------------------------------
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
  INC FRAMECNT
  LDA #0
  STA TXTBG
  LDA SCREEN          ; this screen's VBLANK work
  ASL
  TAX
  LDA VBLANKS,X
  STA JPTR
  LDA VBLANKS+1,X
  STA JPTR+1
  JMP (JPTR)
VBL_DONE:
  LDA SCREEN          ; then its kernel
  ASL
  TAX
  LDA KERNELS,X
  STA JPTR
  LDA KERNELS+1,X
  STA JPTR+1
WAIT_VBLANK:
  LDA INTIM
  BNE WAIT_VBLANK
  STA WSYNC
  STA VBLANK          ; A = 0: beam on. Kernels draw 191 more lines.
  JMP (JPTR)

; ---- Overscan: 30 lines ------------------------------------------------------
OVERSCAN:
  STA WSYNC
  LDA #2
  STA VBLANK
  LDA #36             ; 30 lines of overscan (timer + the final WSYNC)
  STA TIM64T
  LDA #0
  STA PF0
  STA PF1
  STA PF2
  STA GRP0
  STA GRP1
  STA ENAM0
  STA ENAM1
  STA ENABL
  STA COLUBK

  ; Console switches: a press is a bit that was 1 last frame and is 0 now.
  LDA SWCHB
  TAX
  EOR #$FF
  AND SWPREV
  STX SWPREV
  STA TEMP
  AND #%00000010      ; SELECT: next screen
  BEQ NO_SELECT
  LDX SCREEN
  INX
  CPX #NSCREENS
  BCC SET_SCREEN
  LDX #0
SET_SCREEN:
  STX SCREEN
  JSR SCREEN_START
NO_SELECT:
  LDA TEMP
  LSR                 ; RESET: back to the title
  BCC NO_RESET
  LDA #0
  STA SCREEN
  JSR SCREEN_START
NO_RESET:
  LDA SCREEN          ; this screen's overscan work
  ASL
  TAX
  LDA OVERSCANS,X
  STA JPTR
  LDA OVERSCANS+1,X
  STA JPTR+1
  JMP (JPTR)
OS_DONE:
WAIT_OVERSCAN:
  LDA INTIM
  BNE WAIT_OVERSCAN
  STA WSYNC
  JMP FRAME

; ---- Entering a screen: silence and a clean TIA -------------------------------
SCREEN_START:
  LDA #0
  STA AUDV0
  STA AUDV1
  STA VOL0
  STA VOL1
  STA ENV0
  STA ENV1
  STA NUSIZ0
  STA NUSIZ1
  STA REFP0
  STA REFP1
  STA CTRLPF
  STA NOTEIDX
  STA NOTETIME
  STA MUTE
  STA SCOFF
  STA SCIDX
  STA HIT
  STA CXCLR
  STA HMCLR
  RTS

; Point MSGPTR at the message whose number is in A (see MESSAGES).
SET_MESSAGE:
  ASL
  TAX
  LDA MESSAGES,X
  STA MSGPTR
  LDA MESSAGES+1,X
  STA MSGPTR+1
  RTS

; Text colour that cycles through the hues, one every 16 frames.
CYCLE_COLOR:
  LDA FRAMECNT
  AND #$F0
  ORA #$0A
  STA TXTCOL
  RTS

; ===========================================================================
; 0 - TITLE
; ===========================================================================
VB_TITLE:
NO_VBLANK_WORK:
  JMP VBL_DONE

K_TITLE:
  LDX #12
  JSR SKIP
  LDA #M_TITLE1
  JSR SET_MESSAGE
  JSR CYCLE_COLOR
  JSR DRAWTEXT        ; "6502 LAB"
  LDX #4
  JSR SKIP
  LDA #M_TITLE2
  JSR SET_MESSAGE
  LDA #WHITE
  STA TXTCOL
  JSR DRAWTEXT        ; "ATARI 2600"
  LDX #8
  JSR SKIP

  LDY #0              ; 48 lines of scrolling rainbow
RAINBOW:
  STA WSYNC
  TYA
  CLC
  ADC FRAMECNT
  ASL
  STA COLUBK
  INY
  CPY #48
  BNE RAINBOW
  STA WSYNC
  LDA #0
  STA COLUBK

  LDX #8
  JSR SKIP
  LDA #M_SELECT
  JSR SET_MESSAGE
  LDA #WHITE          ; blinks
  STA TXTCOL
  LDA FRAMECNT
  AND #$20
  BNE TITLE_LIT
  LDA #$04
  STA TXTCOL
TITLE_LIT:
  JSR DRAWTEXT        ; "SELECT >"
  LDX #29
  JSR SKIP
  JMP OVERSCAN

OS_TITLE:
NO_OVERSCAN_WORK:
  JMP OS_DONE

; ===========================================================================
; 1 - TEST CARD
; ===========================================================================
VB_CARD:
  LDA POSX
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
  STA HMOVE
  LDA #$30            ; M0 8 px wide, one P0
  STA NUSIZ0
  LDA #$03            ; M1 1 px wide, three close copies of P1
  STA NUSIZ1
  LDA #8              ; P1 mirrored
  STA REFP1
  LDA #WHITE
  STA COLUP0
  LDA #BLACK
  STA COLUP1
  LDA #0
  STA CTRLPF
  JMP VBL_DONE

K_CARD:
  LDA #M_CARD
  JSR SET_MESSAGE
  LDA #WHITE
  STA TXTCOL
  JSR DRAWTEXT        ; "TEST CARD"
  LDX #2
  JSR SKIP

  LDY #4              ; top border; walls, missiles and ball on
CARD_TOP:
  STA WSYNC
  LDA BORDER
  STA COLUBK
  LDA #$31            ; reflected playfield, ball 8 px
  STA CTRLPF
  LDA #$10            ; a 4 px wall at each edge
  STA PF0
  LDA #WHITE
  STA COLUPF
  LDA #2
  STA ENAM0
  STA ENAM1
  STA ENABL
  DEY
  BNE CARD_TOP

  LDY #0              ; 128 rows, one colour each, with the arrows
  LDA #0
CARD_PALETTE:
  STA WSYNC
  STA GRP0
  STA GRP1
  TYA
  ASL
  STA COLUBK
  INY
  TYA
  SEC
  SBC #ARROW_ROW
  CMP #16
  BCC CARD_ARROW
  LDA #0
  BEQ CARD_NEXT
CARD_ARROW:
  TAX
  LDA ARROW,X
CARD_NEXT:
  CPY #128
  BNE CARD_PALETTE

  LDX #0              ; 8 grey steps x 3 lines, playfield in score mode
CARD_GREY:
  LDY #3
CARD_GREY_LINE:
  STA WSYNC
  TXA
  ASL
  STA COLUBK
  LDA #0
  STA GRP0
  STA GRP1
  LDA #$33            ; reflected + score mode, ball 8 px
  STA CTRLPF
  LDA #%01010101
  STA PF1
  DEY
  BNE CARD_GREY_LINE
  INX
  CPX #8
  BNE CARD_GREY

  LDY #4              ; bottom border
CARD_BOTTOM:
  STA WSYNC
  LDA BORDER
  STA COLUBK
  LDA #0
  STA PF1
  LDA #$31
  STA CTRLPF
  DEY
  BNE CARD_BOTTOM

  STA WSYNC           ; everything off
  LDA #0
  STA COLUBK
  STA PF0
  STA CTRLPF
  STA ENAM0
  STA ENAM1
  STA ENABL
  LDX #1
  JSR SKIP
  JMP OVERSCAN

OS_CARD:
  BIT CXPPMM          ; P0 touched P1: red border for 8 frames
  BPL CARD_NO_HIT
  LDA #8
  STA HIT
CARD_NO_HIT:
  STA CXCLR
  LDA #WHITE
  LDX HIT
  BEQ CARD_BORDER
  DEC HIT
  LDA #RED
CARD_BORDER:
  STA BORDER
  LDA SWCHA           ; joystick right / left steer the arrow
  BMI CARD_NOT_RIGHT
  LDA #1
  STA DIR
CARD_NOT_RIGHT:
  LDA SWCHA
  AND #%01000000
  BNE CARD_NOT_LEFT
  LDA #$FF
  STA DIR
CARD_NOT_LEFT:
  LDA POSX            ; one pixel a frame, bouncing at 16 and 140
  CLC
  ADC DIR
  STA POSX
  CMP #140
  BCC CARD_BELOW_MAX
  LDA #$FF
  STA DIR
CARD_BELOW_MAX:
  LDA POSX
  CMP #16
  BCS CARD_ABOVE_MIN
  LDA #1
  STA DIR
CARD_ABOVE_MIN:
  JMP OS_DONE

; ===========================================================================
; 2 - SPRITES
; ===========================================================================
VB_SPRITES:
  LDA S0X
  LDX #0
  JSR POSOBJ
  LDA S1X
  LDX #1
  JSR POSOBJ
  STA WSYNC
  STA HMOVE
  LDA FRAMECNT        ; P0 size changes every 64 frames
  LSR
  LSR
  LSR
  LSR
  LSR
  LSR
  TAX
  LDA SIZES,X
  STA NUSIZ0
  LDA S1DX            ; P1 faces the way it moves ($FF -> bit 3 set)
  AND #%00001000
  STA REFP1
  LDA FRAMECNT
  AND #$F0
  ORA #$0C
  STA COLUP0
  LDA #$1E
  STA COLUP1
  LDA #0
  STA G0
  STA G1
  LDA SKYCOL
  STA TXTBG
  JMP VBL_DONE

K_SPRITES:
  LDA #M_SPRITES
  JSR SET_MESSAGE
  JSR CYCLE_COLOR
  JSR DRAWTEXT        ; "SPRITES", then the sky colour
  LDY #0
SPRITE_LINE:
  STA WSYNC
  LDA G0              ; graphics prepared on the line before
  STA GRP0
  LDA G1
  STA GRP1
  INY
  TYA                 ; P0 row on the next line
  SEC
  SBC S0Y
  TAX
  LDA #0
  CPX #16
  BCS SPRITE_NO0
  LDA SHAPE0,X
SPRITE_NO0:
  STA G0
  TYA                 ; P1 row on the next line
  SEC
  SBC S1Y
  TAX
  LDA #0
  CPX #16
  BCS SPRITE_NO1
  LDA SHAPE1,X
SPRITE_NO1:
  STA G1
  CPY #PLAY_LINES
  BNE SPRITE_LINE

  LDY #8              ; the ground
SPRITE_GROUND:
  STA WSYNC
  LDA #0
  STA GRP0
  STA GRP1
  LDA #GROUND
  STA COLUBK
  DEY
  BNE SPRITE_GROUND
  STA WSYNC
  LDA #0
  STA COLUBK
  LDX #3
  JSR SKIP
  JMP OVERSCAN

OS_SPRITES:
  LDX #3              ; move x and y of both players
SPRITE_MOVE:
  LDA S0X,X
  CLC
  ADC S0DX,X
  STA S0X,X
  BEQ SPRITE_PLUS     ; reached 0: go the other way
  CMP MAXPOS,X
  BCC SPRITE_MOVED
  LDA #$FF
  STA S0DX,X
  BNE SPRITE_MOVED
SPRITE_PLUS:
  LDA #1
  STA S0DX,X
SPRITE_MOVED:
  DEX
  BPL SPRITE_MOVE
  BIT CXPPMM          ; the players touched: the sky flashes
  BPL SPRITE_NO_HIT
  LDA #8
  STA HIT
SPRITE_NO_HIT:
  STA CXCLR
  LDA #SKY
  LDX HIT
  BEQ SPRITE_SKY
  DEC HIT
  LDA #$64
SPRITE_SKY:
  STA SKYCOL
  JMP OS_DONE

; ===========================================================================
; 3 - RASTER BARS
; ===========================================================================
VB_RASTER:
  LDA FRAMECNT        ; background layer swings on a sine...
  AND #63
  TAX
  LDA SINE,X
  STA PH1
  LDA FRAMECNT        ; ...the playfield layer scrolls the other way
  ASL
  EOR #$FF
  STA PH2
  JMP VBL_DONE

K_RASTER:
  LDA #M_RASTER
  JSR SET_MESSAGE
  JSR CYCLE_COLOR
  JSR DRAWTEXT        ; "RASTER"
  LDA #0
  STA COLUPF
  LDA #1              ; a 64 px playfield band in the middle
  STA CTRLPF
  LDA #$FF
  STA PF2
  LDY #0
RASTER_LINE:
  STA WSYNC
  TYA
  CLC
  ADC PH1
  TAX
  LDA BARS,X
  STA COLUBK          ; 16
  TYA
  CLC
  ADC PH2
  TAX
  LDA BARS,X
  STA COLUPF          ; 32: the band starts at cycle 38.7
  INY
  CPY #160
  BNE RASTER_LINE
  STA WSYNC
  LDA #0
  STA COLUBK
  STA PF2
  STA CTRLPF
  LDX #3
  JSR SKIP
  JMP OVERSCAN

; ===========================================================================
; 4 - SCROLLER
; ===========================================================================
K_SCROLL:
  LDA #M_SCROLL
  JSR SET_MESSAGE
  LDA #WHITE
  STA TXTCOL
  JSR DRAWTEXT        ; "SCROLLER"
  LDX #4
  JSR SKIP
  ; A window of 4 messages (28 lines each) that moves up one line at a time:
  ; SCOFF lines fewer above it, SCOFF more below, 141 lines in all.
  LDA #28
  SEC
  SBC SCOFF
  TAX
  JSR SKIP
  LDA SCIDX
  STA TEMP
  LDA #4
  STA TEMP2
SCROLL_MESSAGE:
  STA WSYNC           ; a line to pick the message
  LDA TEMP
  CLC
  ADC #M_CREDITS
  JSR SET_MESSAGE
  LDX TEMP
  LDA CREDCOL,X
  STA TXTCOL
  JSR DRAWTEXT
  LDX TEMP            ; next message, wrapping
  INX
  CPX #NCREDITS
  BCC SCROLL_WRAPPED
  LDX #0
SCROLL_WRAPPED:
  STX TEMP
  DEC TEMP2
  BNE SCROLL_MESSAGE
  LDX SCOFF
  INX
  JSR SKIP
  LDX #19
  JSR SKIP
  JMP OVERSCAN

OS_SCROLL:
  LDA FRAMECNT        ; one line every other frame
  AND #1
  BNE SCROLL_STILL
  INC SCOFF
  LDA SCOFF
  CMP #28
  BCC SCROLL_STILL
  LDA #0
  STA SCOFF
  LDX SCIDX
  INX
  CPX #NCREDITS
  BCC SCROLL_NEXT
  LDX #0
SCROLL_NEXT:
  STX SCIDX
SCROLL_STILL:
  JMP OS_DONE

; ===========================================================================
; 5 - SOUND
; ===========================================================================
K_SOUND:
  LDA #M_SOUND
  JSR SET_MESSAGE
  LDA #$1C
  STA TXTCOL
  JSR DRAWTEXT        ; "SOUND"
  LDX #6
  JSR SKIP
  LDA #M_PLAYING
  LDX #$C8            ; green
  BIT MUTE
  BPL SOUND_STATE
  LDA #M_MUTED
  LDX #$46            ; red
SOUND_STATE:
  STX TXTCOL
  JSR SET_MESSAGE
  JSR DRAWTEXT        ; "PLAYING" / "MUTED"
  LDX #8
  JSR SKIP

  STA WSYNC           ; VU meter, channel 0 (24 lines)
  LDA #1
  STA CTRLPF
  LDX VOL0
  LDA VU_PF1,X
  STA PF1
  LDA VU_PF2,X
  STA PF2
  LDA #$C8
  STA COLUPF
  LDX #23
  JSR SKIP
  STA WSYNC
  LDA #0
  STA PF1
  STA PF2
  LDX #6
  JSR SKIP

  STA WSYNC           ; VU meter, channel 1 (24 lines)
  LDX VOL1
  LDA VU_PF1,X
  STA PF1
  LDA VU_PF2,X
  STA PF2
  LDA #$1C
  STA COLUPF
  LDX #23
  JSR SKIP
  STA WSYNC
  LDA #0
  STA PF1
  STA PF2
  STA CTRLPF

  LDX #8
  JSR SKIP
  LDA #M_FIREMUTE
  JSR SET_MESSAGE
  LDA #$06
  STA TXTCOL
  JSR DRAWTEXT        ; "FIRE=MUTE"
  LDX #32
  JSR SKIP
  JMP OVERSCAN

OS_SOUND:
  LDA INPT4           ; fire pressed this frame (bit 7: 1 -> 0): mute / unmute
  TAX
  EOR #$FF
  AND FIREPREV
  STX FIREPREV
  BPL SOUND_NO_TOGGLE
  LDA MUTE
  EOR #$FF
  STA MUTE
SOUND_NO_TOGGLE:
  DEC NOTETIME        ; 8 frames per step
  BPL SOUND_DECAY
  LDA #7
  STA NOTETIME
  LDX NOTEIDX
  LDA MELODY,X        ; 0 = hold
  BEQ SOUND_NO_NOTE
  STA AUDF0
  LDA #12             ; pure tone, low register
  STA AUDC0
  LDA #9
  STA ENV0
SOUND_NO_NOTE:
  TXA                 ; a soft tick every other step
  AND #1
  BNE SOUND_NO_TICK
  LDA #8              ; noise
  STA AUDC1
  LDA #2
  STA AUDF1
  LDA #4
  STA ENV1
SOUND_NO_TICK:
  INX
  CPX #32
  BCC SOUND_STEP
  LDX #0
SOUND_STEP:
  STX NOTEIDX
SOUND_DECAY:
  LDA ENV1            ; the tick dies fast...
  BEQ SOUND_TICK_OFF
  DEC ENV1
SOUND_TICK_OFF:
  LDA FRAMECNT        ; ...the note slower
  AND #1
  BNE SOUND_OUT
  LDA ENV0
  BEQ SOUND_OUT
  DEC ENV0
SOUND_OUT:
  LDA #0
  LDX #0
  BIT MUTE
  BMI SOUND_SET
  LDA ENV0
  LDX ENV1
SOUND_SET:
  STA VOL0
  STA AUDV0
  STX VOL1
  STX AUDV1
  JMP OS_DONE

; ===========================================================================
; 6 - JOYSTICK
; ===========================================================================
VB_JOY:
  LDA JX
  LDX #0
  JSR POSOBJ
  STA WSYNC
  STA HMOVE
  LDA JCOL
  STA COLUP0
  LDA #0
  STA G0
  LDA #M_DIFF_B       ; left difficulty switch (SWCHB bit 6: 1 = A)
  BIT SWCHB
  BVC JOY_DIFF
  LDA #M_DIFF_A
JOY_DIFF:
  STA TEMP
  LDA SWCHB           ; TV type switch (bit 3: 1 = colour)
  AND #%00001000
  BEQ JOY_BW
  LDA #M_TV_COLOR
  BNE JOY_TV
JOY_BW:
  LDA #M_TV_BW
JOY_TV:
  STA TEMP2
  JMP VBL_DONE

K_JOY:
  LDA #M_JOY
  JSR SET_MESSAGE
  LDA #$9C
  STA TXTCOL
  JSR DRAWTEXT        ; "JOYSTICK"
  LDX #4
  JSR SKIP

  LDY #2              ; top of the box
JOY_TOP:
  STA WSYNC
  LDA #1
  STA CTRLPF
  LDA #$F0
  STA PF0
  LDA #$FF
  STA PF1
  STA PF2
  LDA #$08
  STA COLUPF
  DEY
  BNE JOY_TOP

  LDY #0              ; inside: side walls and the crosshair
JOY_LINE:
  STA WSYNC
  LDA G0
  STA GRP0
  LDA #$10
  STA PF0
  LDA #0
  STA PF1
  STA PF2
  INY
  TYA
  SEC
  SBC JY
  TAX
  LDA #0
  CPX #16
  BCS JOY_NO_ROW
  LDA CROSS,X
JOY_NO_ROW:
  STA G0
  CPY #BOX_LINES
  BNE JOY_LINE

  LDY #2              ; bottom of the box
JOY_BOTTOM:
  STA WSYNC
  LDA #0
  STA GRP0
  LDA #$F0
  STA PF0
  LDA #$FF
  STA PF1
  STA PF2
  DEY
  BNE JOY_BOTTOM
  STA WSYNC
  LDA #0
  STA PF0
  STA PF1
  STA PF2
  STA CTRLPF

  LDX #4
  JSR SKIP
  LDA TEMP            ; "L DIFF: A" / "L DIFF: B"
  JSR SET_MESSAGE
  LDA #$2C
  STA TXTCOL
  JSR DRAWTEXT
  LDA TEMP2           ; "TV: COLOR" / "TV: B/W" (same colour)
  JSR SET_MESSAGE
  JSR DRAWTEXT
  LDX #5
  JSR SKIP
  JMP OVERSCAN

OS_JOY:
  LDA SWCHA           ; bits 7-4: right, left, down, up (0 = pressed)
  STA TEMP
  ASL TEMP            ; right
  BCS JOY_NOT_RIGHT
  LDA JX
  CMP #144
  BCS JOY_NOT_RIGHT
  INC JX
JOY_NOT_RIGHT:
  ASL TEMP            ; left
  BCS JOY_NOT_LEFT
  LDA JX
  CMP #5
  BCC JOY_NOT_LEFT
  DEC JX
JOY_NOT_LEFT:
  ASL TEMP            ; down
  BCS JOY_NOT_DOWN
  LDA JY
  CMP #BOX_LINES-17
  BCS JOY_NOT_DOWN
  INC JY
JOY_NOT_DOWN:
  ASL TEMP            ; up
  BCS JOY_NOT_UP
  LDA JY
  BEQ JOY_NOT_UP
  DEC JY
JOY_NOT_UP:
  LDA #WHITE          ; fire: rainbow crosshair and a tone that follows it
  LDX #0
  BIT INPT4
  BMI JOY_FIRE_OFF
  LDA #12
  STA AUDC0
  LDA JY
  LSR
  LSR
  LSR
  CLC
  ADC #8
  STA AUDF0
  LDX #5
  LDA FRAMECNT
  ASL
  ASL
  ORA #$0A
JOY_FIRE_OFF:
  STA JCOL
  STX AUDV0
  JMP OS_DONE

; ---- Handler tables (one entry per screen) -----------------------------------
VBLANKS:
  .WORD VB_TITLE, VB_CARD, VB_SPRITES, VB_RASTER, NO_VBLANK_WORK, NO_VBLANK_WORK, VB_JOY
KERNELS:
  .WORD K_TITLE, K_CARD, K_SPRITES, K_RASTER, K_SCROLL, K_SOUND, K_JOY
OVERSCANS:
  .WORD OS_TITLE, OS_CARD, OS_SPRITES, NO_OVERSCAN_WORK, OS_SCROLL, OS_SOUND, OS_JOY

; ---- Message numbers (for SET_MESSAGE) -------------------------------------
M_TITLE1    = 0
M_TITLE2    = 1
M_SELECT    = 2
M_CARD      = 3
M_SPRITES   = 4
M_RASTER    = 5
M_SCROLL    = 6
M_SOUND     = 7
M_PLAYING   = 8
M_MUTED     = 9
M_FIREMUTE  = 10
M_JOY       = 11
M_DIFF_A    = 12
M_DIFF_B    = 13
M_TV_COLOR  = 14
M_TV_BW     = 15
M_CREDITS   = 16        ; then the 12 credits, in order

; ---- Small tables -----------------------------------------------------------
MESSAGES:             ; address of every message, by number
  .WORD TXT_TITLE1
  .WORD TXT_TITLE2
  .WORD TXT_SELECT
  .WORD TXT_CARD
  .WORD TXT_SPRITES
  .WORD TXT_RASTER
  .WORD TXT_SCROLL
  .WORD TXT_SOUND
  .WORD TXT_PLAYING
  .WORD TXT_MUTED
  .WORD TXT_FIREMUTE
  .WORD TXT_JOY
  .WORD TXT_DIFF_A
  .WORD TXT_DIFF_B
  .WORD TXT_TV_COLOR
  .WORD TXT_TV_BW
  .WORD TXT_CREDIT0
  .WORD TXT_CREDIT1
  .WORD TXT_CREDIT2
  .WORD TXT_CREDIT3
  .WORD TXT_CREDIT4
  .WORD TXT_CREDIT5
  .WORD TXT_CREDIT6
  .WORD TXT_CREDIT7
  .WORD TXT_CREDIT8
  .WORD TXT_CREDIT9
  .WORD TXT_CREDIT10
  .WORD TXT_CREDIT11

CREDCOL:              ; colour of each credit line
  .BYTE $0E, $1C, $2C, $3C, $4C, $5C, $6C, $7C, $8C, $9C, $AC, $CC

SIZES:                ; NUSIZ0 cycle on the sprites screen: x1, x2, x4, x2
  .BYTE $00, $05, $07, $05

MAXPOS:               ; sprites screen limits: P0 x (room for x4), P0 y, P1 x, P1 y
  .BYTE 127, PLAY_LINES-17, 152, PLAY_LINES-17

; VU meter width for volume 0-15, growing out from the middle of a reflected
; playfield: PF2 fills from bit 7 (the centre), then PF1 from bit 0.
VU_PF1:
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $01, $03, $07, $0F, $1F, $3F, $7F
VU_PF2:
  .BYTE $00, $80, $C0, $E0, $F0, $F8, $FC, $FE, $FF, $FF, $FF, $FF, $FF, $FF, $FF, $FF

; "Ode to Joy" (public domain): AUDF values for AUDC 12 (pure tone, low
; register): C=19 D=17 E=15 F=14 G=12; 0 holds the previous note.
MELODY:
  .BYTE 15, 15, 14, 12, 12, 14, 15, 17, 19, 19, 17, 15, 15, 0, 17, 0
  .BYTE 15, 15, 14, 12, 12, 14, 15, 17, 19, 19, 17, 15, 17, 0, 19, 0

; Sine for the raster bars: 64 + 63 sin(2 pi i / 64)
SINE:
  .BYTE $40, $46, $4C, $52, $58, $5E, $63, $68, $6D, $71, $74, $78, $7A, $7C, $7E, $7F
  .BYTE $7F, $7F, $7E, $7C, $7A, $78, $74, $71, $6D, $68, $63, $5E, $58, $52, $4C, $46
  .BYTE $40, $3A, $34, $2E, $28, $22, $1D, $18, $13, $0F, $0C, $08, $06, $04, $02, $01
  .BYTE $01, $01, $02, $04, $06, $08, $0C, $0F, $13, $18, $1D, $22, $28, $2E, $34, $3A

; 8 x 16 shapes, each row twice
ARROW:                ; test card arrow, pointing right
  .BYTE %00010000, %00010000
  .BYTE %00011000, %00011000
  .BYTE %11111100, %11111100
  .BYTE %11111110, %11111110
  .BYTE %11111110, %11111110
  .BYTE %11111100, %11111100
  .BYTE %00011000, %00011000
  .BYTE %00010000, %00010000
SHAPE0:               ; smiley (P0 on the sprites screen)
  .BYTE %00111100, %00111100
  .BYTE %01111110, %01111110
  .BYTE %11011011, %11011011
  .BYTE %11111111, %11111111
  .BYTE %10111101, %10111101
  .BYTE %11000011, %11000011
  .BYTE %01111110, %01111110
  .BYTE %00111100, %00111100
SHAPE1:               ; ship pointing right (P1; mirrored when it flies left)
  .BYTE %11000000, %11000000
  .BYTE %11110000, %11110000
  .BYTE %01111100, %01111100
  .BYTE %01111111, %01111111
  .BYTE %01111111, %01111111
  .BYTE %01111100, %01111100
  .BYTE %11110000, %11110000
  .BYTE %11000000, %11000000
CROSS:                ; joystick crosshair
  .BYTE %00011000, %00011000
  .BYTE %00011000, %00011000
  .BYTE %00011000, %00011000
  .BYTE %11100111, %11100111
  .BYTE %11100111, %11100111
  .BYTE %00011000, %00011000
  .BYTE %00011000, %00011000
  .BYTE %00011000, %00011000
CODE_END:

; ---- Raster bars: one page, so LDA BARS,X always takes 4 cycles --------------
; 8 bars every 32 lines; each 14 lines of luminance 2-14-2 in its own hue.
.ORG $FA00
BARS:
  .BYTE $42, $44, $46, $48, $4A, $4C, $4E, $4E, $4C, $4A, $48, $46, $44, $42, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $22, $24, $26, $28, $2A, $2C, $2E, $2E, $2C, $2A, $28, $26, $24, $22, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $C2, $C4, $C6, $C8, $CA, $CC, $CE, $CE, $CC, $CA, $C8, $C6, $C4, $C2, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $82, $84, $86, $88, $8A, $8C, $8E, $8E, $8C, $8A, $88, $86, $84, $82, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $62, $64, $66, $68, $6A, $6C, $6E, $6E, $6C, $6A, $68, $66, $64, $62, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $D2, $D4, $D6, $D8, $DA, $DC, $DE, $DE, $DC, $DA, $D8, $D6, $D4, $D2, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $A2, $A4, $A6, $A8, $AA, $AC, $AE, $AE, $AC, $AA, $A8, $A6, $A4, $A2, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00
  .BYTE $32, $34, $36, $38, $3A, $3C, $3E, $3E, $3C, $3A, $38, $36, $34, $32, $00, $00
  .BYTE $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00, $00

; ---- Text: made with tools/pf-text.mjs; 8 per page so (MSGPTR),Y never
; crosses a page (an extra cycle would upset DRAWTEXT's timing) --------------

.ORG $FB00
TXT_TITLE1:    ; "6502 LAB"
  .BYTE $00, $6E, $37, $00, $84, $03
  .BYTE $00, $88, $45, $00, $8A, $05
  .BYTE $00, $EC, $25, $00, $8E, $03
  .BYTE $00, $A2, $15, $00, $8A, $05
  .BYTE $00, $EC, $77, $00, $EA, $03
TXT_TITLE2:    ; "ATARI 2600"
  .BYTE $20, $E4, $73, $00, $C6, $77
  .BYTE $50, $4A, $25, $00, $28, $55
  .BYTE $70, $4E, $23, $00, $4E, $55
  .BYTE $50, $4A, $25, $00, $8A, $55
  .BYTE $50, $4A, $75, $00, $EE, $77
TXT_SELECT:    ; "SELECT >"
  .BYTE $00, $6E, $71, $60, $E0, $01
  .BYTE $00, $88, $11, $10, $40, $02
  .BYTE $00, $4C, $31, $10, $40, $04
  .BYTE $00, $28, $11, $10, $40, $02
  .BYTE $00, $CE, $77, $60, $40, $01
TXT_CARD:      ; "TEST CARD"
  .BYTE $70, $E6, $07, $60, $4C, $03
  .BYTE $20, $88, $02, $10, $AA, $05
  .BYTE $20, $C4, $02, $10, $EC, $05
  .BYTE $20, $82, $02, $10, $AA, $05
  .BYTE $20, $EC, $02, $60, $AA, $03
TXT_SPRITES:   ; "SPRITES"
  .BYTE $00, $6C, $73, $70, $E6, $00
  .BYTE $00, $8A, $25, $20, $88, $00
  .BYTE $00, $4C, $23, $20, $C4, $00
  .BYTE $00, $28, $25, $20, $82, $00
  .BYTE $00, $C8, $75, $20, $EC, $00
TXT_RASTER:    ; "RASTER"
  .BYTE $00, $0C, $62, $70, $EC, $00
  .BYTE $00, $0A, $15, $20, $8A, $00
  .BYTE $00, $0C, $27, $20, $CC, $00
  .BYTE $00, $0A, $45, $20, $8A, $00
  .BYTE $00, $0A, $35, $20, $EA, $00
TXT_SCROLL:    ; "SCROLLER"
  .BYTE $00, $66, $23, $10, $8E, $03
  .BYTE $00, $88, $55, $10, $88, $05
  .BYTE $00, $48, $53, $10, $8C, $03
  .BYTE $00, $28, $55, $10, $88, $05
  .BYTE $00, $C6, $25, $70, $EE, $05
TXT_SOUND:     ; "SOUND"
  .BYTE $00, $06, $52, $30, $C0, $00
  .BYTE $00, $08, $55, $50, $A0, $00
  .BYTE $00, $04, $55, $50, $A0, $00
  .BYTE $00, $02, $55, $50, $A0, $00
  .BYTE $00, $0C, $72, $50, $C0, $00

.ORG $FC00
TXT_PLAYING:   ; "PLAYING"
  .BYTE $00, $C8, $52, $70, $C6, $00
  .BYTE $00, $A8, $55, $20, $A8, $00
  .BYTE $00, $C8, $27, $20, $AA, $00
  .BYTE $00, $88, $25, $20, $AA, $00
  .BYTE $00, $8E, $25, $70, $A6, $00
TXT_MUTED:     ; "MUTED"
  .BYTE $00, $0A, $75, $70, $C0, $00
  .BYTE $00, $0E, $25, $10, $A0, $00
  .BYTE $00, $0E, $25, $30, $A0, $00
  .BYTE $00, $0A, $25, $10, $A0, $00
  .BYTE $00, $0A, $27, $70, $C0, $00
TXT_FIREMUTE:  ; "FIRE=MUTE"
  .BYTE $70, $EC, $07, $50, $AE, $07
  .BYTE $10, $4A, $71, $70, $A4, $01
  .BYTE $30, $4C, $03, $70, $A4, $03
  .BYTE $10, $4A, $71, $50, $A4, $01
  .BYTE $10, $EA, $07, $50, $E4, $07
TXT_JOY:       ; "JOYSTICK"
  .BYTE $00, $24, $65, $70, $E6, $05
  .BYTE $00, $2A, $15, $20, $48, $05
  .BYTE $00, $2A, $22, $20, $48, $03
  .BYTE $00, $AA, $42, $20, $48, $05
  .BYTE $00, $44, $32, $20, $E6, $05
TXT_DIFF_A:    ; "L DIFF: A"
  .BYTE $10, $0C, $77, $70, $00, $02
  .BYTE $10, $0A, $12, $10, $40, $05
  .BYTE $10, $0A, $32, $30, $00, $07
  .BYTE $10, $0A, $12, $10, $40, $05
  .BYTE $70, $0C, $17, $10, $00, $05
TXT_DIFF_B:    ; "L DIFF: B"
  .BYTE $10, $0C, $77, $70, $00, $03
  .BYTE $10, $0A, $12, $10, $40, $05
  .BYTE $10, $0A, $32, $30, $00, $03
  .BYTE $10, $0A, $12, $10, $40, $05
  .BYTE $70, $0C, $17, $10, $00, $03
TXT_TV_COLOR:  ; "TV: COLOR"
  .BYTE $70, $A0, $60, $20, $84, $03
  .BYTE $20, $A4, $10, $50, $8A, $05
  .BYTE $20, $A0, $10, $50, $8A, $03
  .BYTE $20, $A4, $10, $50, $8A, $05
  .BYTE $20, $40, $60, $20, $E4, $05
TXT_TV_BW:     ; "TV: B/W"
  .BYTE $00, $EA, $00, $30, $2A, $00
  .BYTE $00, $4A, $02, $50, $2A, $00
  .BYTE $00, $4A, $00, $30, $4E, $00
  .BYTE $00, $4A, $02, $50, $8E, $00
  .BYTE $00, $44, $00, $30, $8A, $00

.ORG $FD00
TXT_CREDIT0:   ; "WELCOME TO"
  .BYTE $50, $E8, $26, $50, $E0, $27
  .BYTE $50, $88, $51, $70, $80, $52
  .BYTE $70, $C8, $51, $70, $C0, $52
  .BYTE $70, $88, $51, $50, $80, $52
  .BYTE $50, $EE, $26, $50, $E0, $22
TXT_CREDIT1:   ; "6502 LAB"
  .BYTE $00, $6E, $37, $00, $84, $03
  .BYTE $00, $88, $45, $00, $8A, $05
  .BYTE $00, $EC, $25, $00, $8E, $03
  .BYTE $00, $A2, $15, $00, $8A, $05
  .BYTE $00, $EC, $77, $00, $EA, $03
TXT_CREDIT2:   ; "A CYCLE"
  .BYTE $00, $40, $56, $60, $8E, $00
  .BYTE $00, $A0, $51, $10, $88, $00
  .BYTE $00, $E0, $21, $10, $8C, $00
  .BYTE $00, $A0, $21, $10, $88, $00
  .BYTE $00, $A0, $26, $60, $EE, $00
TXT_CREDIT3:   ; "EXACT 6502"
  .BYTE $70, $A4, $76, $00, $6E, $37
  .BYTE $10, $AA, $21, $00, $88, $45
  .BYTE $30, $4E, $21, $00, $EC, $25
  .BYTE $10, $AA, $21, $00, $A2, $15
  .BYTE $70, $AA, $26, $00, $EC, $77
TXT_CREDIT4:   ; "WITH TIA"
  .BYTE $00, $AE, $57, $00, $EE, $02
  .BYTE $00, $A4, $52, $00, $44, $05
  .BYTE $00, $E4, $72, $00, $44, $07
  .BYTE $00, $E4, $52, $00, $44, $05
  .BYTE $00, $AE, $52, $00, $4E, $05
TXT_CREDIT5:   ; "AND RIOT"
  .BYTE $00, $4C, $03, $30, $E4, $07
  .BYTE $00, $AA, $05, $50, $4A, $02
  .BYTE $00, $EA, $05, $30, $4A, $02
  .BYTE $00, $AA, $05, $50, $4A, $02
  .BYTE $00, $AA, $03, $50, $E4, $02
TXT_CREDIT6:   ; "THIS CART"
  .BYTE $70, $AE, $06, $60, $4C, $07
  .BYTE $20, $A4, $01, $10, $AA, $02
  .BYTE $20, $E4, $02, $10, $EC, $02
  .BYTE $20, $A4, $04, $10, $AA, $02
  .BYTE $20, $AE, $03, $60, $AA, $02
TXT_CREDIT7:   ; "WAS BUILT"
  .BYTE $50, $46, $30, $50, $E8, $07
  .BYTE $50, $A8, $50, $50, $48, $02
  .BYTE $70, $E4, $30, $50, $48, $02
  .BYTE $70, $A2, $50, $50, $48, $02
  .BYTE $50, $AC, $30, $70, $EE, $02

.ORG $FE00
TXT_CREDIT8:   ; "BY THE LAB"
  .BYTE $30, $A0, $57, $70, $08, $32
  .BYTE $50, $A0, $52, $10, $08, $55
  .BYTE $30, $40, $72, $30, $08, $37
  .BYTE $50, $40, $52, $10, $08, $55
  .BYTE $30, $40, $52, $70, $0E, $35
TXT_CREDIT9:   ; "ASSEMBLER"
  .BYTE $20, $66, $57, $30, $8E, $03
  .BYTE $50, $88, $71, $50, $88, $05
  .BYTE $70, $44, $73, $30, $8C, $03
  .BYTE $50, $22, $51, $50, $88, $05
  .BYTE $50, $CC, $57, $30, $EE, $05
TXT_CREDIT10:  ; "HAVE FUN!"
  .BYTE $50, $4A, $07, $70, $AC, $02
  .BYTE $50, $AA, $01, $10, $AA, $02
  .BYTE $70, $EA, $03, $30, $AA, $02
  .BYTE $50, $AA, $01, $10, $AA, $00
  .BYTE $50, $A4, $07, $10, $EA, $02
TXT_CREDIT11:  ; "* * * * *"
  .BYTE $00, $00, $00, $00, $00, $00
  .BYTE $50, $0A, $50, $00, $A0, $05
  .BYTE $20, $04, $20, $00, $40, $02
  .BYTE $50, $0A, $50, $00, $A0, $05
  .BYTE $00, $00, $00, $00, $00, $00

; ---- Vectors --------------------------------------------------------------------
.ORG $FFFC
  .WORD RESET         ; reset
  .WORD RESET         ; IRQ/BRK (unused)
