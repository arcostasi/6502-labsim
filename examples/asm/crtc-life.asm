; ---------------------------------------------------------------------------
; 6845 - Conway's Game of Life
;
; The 1970 cellular automaton on the 80x25 text screen, seeded with Bill
; Gosper's glider gun, the first pattern known to grow forever: it fires a
; new glider every 30 generations.
;
; Rules, for each cell and its 8 neighbours: 3 neighbours -> born,
; 2 -> stays as it is, anything else -> dies.
;
; The screen in video RAM is the current generation; the next one is built
; in RAM ($0800, same layout) and copied over in one go. Live cells are "O"
; ($4F) and dead ones " " ($20): bit 0 alone tells them apart, so counting
; neighbours is just adding (cell AND 1). Rows 1 and 24 and columns 0 and 79
; stay empty as a border. About 4-5 generations a second at 1 MHz.
; ---------------------------------------------------------------------------

CRTC_ADDR = $4800
CRTC_DATA = $4801
VRAM      = $4000
NEXT      = $0800    ; next generation, same 80-column layout
ALIVE     = "O"
DEAD      = " "

ROW1_VRAM = $4050    ; VRAM + 1 * 80
ROW2_VRAM = $40A0    ; VRAM + 2 * 80
ROW3_VRAM = $40F0    ; VRAM + 3 * 80
ROW2_NEXT = $08A0    ; NEXT + 2 * 80
GUN_AT    = $08F2    ; NEXT + 3 * 80 + 2: where the gun is drawn
GEN_DIGITS = $0849   ; NEXT + 73: the generation counter on row 0

P0  = $10            ; 2 bytes: row above
P1  = $12            ; 2 bytes: this row
P2  = $14            ; 2 bytes: row below
PN  = $16            ; 2 bytes: this row in the next generation
ROW = $18
SUM = $19
SRC = $1A            ; 2 bytes
DST = $1C            ; 2 bytes

.ORG $8000

RESET:
  LDX #$FF
  TXS
  CLD
  LDA #10            ; R10 = %0010_0000: no cursor
  STA CRTC_ADDR
  LDA #%00100000
  STA CRTC_DATA

; Empty next-generation buffer with the title on row 0.
  LDA #<NEXT
  STA DST
  LDA #>NEXT
  STA DST+1
  LDX #8
  LDY #0
  LDA #DEAD
CLEAR:
  STA (DST),Y
  INY
  BNE CLEAR
  INC DST+1
  DEX
  BNE CLEAR

  LDX #0
TITLE:
  LDA TITLE_TEXT,X
  BEQ TITLE_DONE
  STA NEXT+2,X
  INX
  BNE TITLE
TITLE_DONE:
  LDX #0
GEN_LABEL:
  LDA GEN_TEXT,X
  BEQ LOAD_GUN
  STA NEXT+62,X
  INX
  BNE GEN_LABEL

; Draw the glider gun: rows of "." and "O", an empty row ends it.
LOAD_GUN:
  LDA #<GUN
  STA SRC
  LDA #>GUN
  STA SRC+1
  LDA #<GUN_AT
  STA PN
  LDA #>GUN_AT
  STA PN+1
LOAD_ROW:
  LDY #0
  LDA (SRC),Y
  BEQ SHOW
LOAD_CELL:
  LDA (SRC),Y
  BEQ LOAD_NEXT_ROW
  CMP #"O"
  BEQ PUT_CELL
  LDA #DEAD
PUT_CELL:
  STA (PN),Y
  INY
  BNE LOAD_CELL
LOAD_NEXT_ROW:
  INY                ; SRC = past this row's terminating 0
  TYA
  CLC
  ADC SRC
  STA SRC
  LDA SRC+1
  ADC #0
  STA SRC+1
  CLC                ; PN = next screen row
  LDA PN
  ADC #80
  STA PN
  LDA PN+1
  ADC #0
  STA PN+1
  JMP LOAD_ROW

SHOW:
  JSR COPY_TO_SCREEN

; ---- one generation ----------------------------------------------------------
GENERATION:
  LDA #<ROW1_VRAM
  STA P0
  LDA #>ROW1_VRAM
  STA P0+1
  LDA #<ROW2_VRAM
  STA P1
  LDA #>ROW2_VRAM
  STA P1+1
  LDA #<ROW3_VRAM
  STA P2
  LDA #>ROW3_VRAM
  STA P2+1
  LDA #<ROW2_NEXT
  STA PN
  LDA #>ROW2_NEXT
  STA PN+1
  LDA #22            ; rows 2..23
  STA ROW

ROW_LOOP:
  LDY #1             ; columns 1..78
CELL:
  CLC                ; (the sums never carry)
  DEY                ; left column: above, here, below
  LDA (P0),Y
  AND #1
  STA SUM
  LDA (P1),Y
  AND #1
  ADC SUM
  STA SUM
  LDA (P2),Y
  AND #1
  ADC SUM
  STA SUM
  INY                ; this column: above and below
  LDA (P0),Y
  AND #1
  ADC SUM
  STA SUM
  LDA (P2),Y
  AND #1
  ADC SUM
  STA SUM
  INY                ; right column: above, here, below
  LDA (P0),Y
  AND #1
  ADC SUM
  STA SUM
  LDA (P1),Y
  AND #1
  ADC SUM
  STA SUM
  LDA (P2),Y
  AND #1
  ADC SUM
  DEY                ; back to this cell; A = live neighbours
  CMP #3
  BEQ BORN
  CMP #2
  BNE DIES
  LDA (P1),Y         ; two neighbours: unchanged
  JMP STORE
BORN:
  LDA #ALIVE
  JMP STORE
DIES:
  LDA #DEAD
STORE:
  STA (PN),Y
  INY
  CPY #79
  BCC CELL

  LDA P1             ; slide the three rows down one line
  STA P0
  LDA P1+1
  STA P0+1
  LDA P2
  STA P1
  LDA P2+1
  STA P1+1
  CLC
  LDA P2
  ADC #80
  STA P2
  LDA P2+1
  ADC #0
  STA P2+1
  CLC
  LDA PN
  ADC #80
  STA PN
  LDA PN+1
  ADC #0
  STA PN+1
  DEC ROW
  BEQ GENERATION_DONE
  JMP ROW_LOOP

GENERATION_DONE:
  LDX #4             ; count the generation in ASCII digits
COUNT_UP:
  INC GEN_DIGITS,X
  LDA GEN_DIGITS,X
  CMP #"9"+1
  BCC COUNTED
  LDA #"0"
  STA GEN_DIGITS,X
  DEX
  BPL COUNT_UP
COUNTED:
  JSR COPY_TO_SCREEN
  JMP GENERATION

; Copy the 2 KB next-generation buffer into video RAM.
COPY_TO_SCREEN:
  LDA #<NEXT
  STA SRC
  LDA #>NEXT
  STA SRC+1
  LDA #<VRAM
  STA DST
  LDA #>VRAM
  STA DST+1
  LDX #8
  LDY #0
COPY:
  LDA (SRC),Y
  STA (DST),Y
  INY
  BNE COPY
  INC SRC+1
  INC DST+1
  DEX
  BNE COPY
  RTS

TITLE_TEXT:
  .ASCIIZ "CONWAY'S GAME OF LIFE  -  GOSPER GLIDER GUN"
GEN_TEXT:
  .ASCIIZ "GENERATION 00000"

GUN:
  .ASCIIZ "........................O..........."
  .ASCIIZ "......................O.O..........."
  .ASCIIZ "............OO......OO............OO"
  .ASCIIZ "...........O...O....OO............OO"
  .ASCIIZ "OO........O.....O...OO.............."
  .ASCIIZ "OO........O...O.OO....O.O..........."
  .ASCIIZ "..........O.....O.......O..........."
  .ASCIIZ "...........O...O...................."
  .ASCIIZ "............OO......................"
  .BYTE 0
