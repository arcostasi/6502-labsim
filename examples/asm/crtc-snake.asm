; ---------------------------------------------------------------------------
; 6845 - Snake
;
; Click the 6845 screen, then steer with W A S D. Eat the * to grow; hitting
; a wall or your own tail ends the game. A homage to the snake game every
; 6502 programmer writes (like the one in Nick Morgan's "Easy 6502"),
; written for this lab's 80x25 text screen.
;
; The snake is a queue of video RAM addresses: the head is added at one end
; and the tail removed at the other (it stays when food was eaten). A wall
; or body part is detected simply by reading the screen where the head is
; going. Food is placed with an 8-bit pseudo-random generator (a Galois
; LFSR) that the waiting loop keeps stirring. Runs at 1 MHz.
; ---------------------------------------------------------------------------

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003
CRTC_ADDR = $4800
CRTC_DATA = $4801
VRAM      = $4000

WALL = "#"
BODY = "o"
HEAD = "@"
FOOD = "*"

QUEUE_LO = $0300     ; 256-entry ring of body addresses (low bytes)
QUEUE_HI = $0400     ; and high bytes
SCORE_DIGITS = $4010 ; VRAM + 16: score on the title row
START_POS = $43E6    ; VRAM + 12 * 80 + 38: middle of the board
OVER_AT   = $43DD    ; VRAM + 12 * 80 + 29: "GAME OVER" message

HEAD_I = $10         ; queue index of the head
TAIL_I = $11         ; queue index of the tail
POS    = $12         ; 2 bytes: head address
DIR    = $14         ; 2 bytes: added to POS every step (+1, -1, +80, -80)
NEWPOS = $16         ; 2 bytes
GROW   = $18         ; segments still to add
SEED   = $19
PTR    = $1A         ; 2 bytes
ROWNUM = $1C
COLNUM = $1D
SPEED  = $1E

.ORG $8000

RESET:
  LDX #$FF
  TXS
  CLD
  LDA #$00
  STA ACIA_STAT
  LDA #$1F
  STA ACIA_CTRL
  LDA #$0B
  STA ACIA_CMD
  LDA #10            ; no hardware cursor
  STA CRTC_ADDR
  LDA #%00100000
  STA CRTC_DATA
  LDA #$5A
  STA SEED

NEW_GAME:
  JSR DRAW_BOARD
  LDA #0             ; a 3-segment snake in the middle, heading right
  STA TAIL_I
  LDA #<START_POS
  STA POS
  LDA #>START_POS
  STA POS+1
  LDA #2
  STA HEAD_I
  JSR START_SNAKE
  LDA #1
  STA DIR
  LDA #0
  STA DIR+1
  STA GROW
  LDA #40
  STA SPEED
  JSR PLACE_FOOD

; ---- main loop ---------------------------------------------------------------
STEP:
  JSR WAIT_AND_READ_KEYS

  CLC                ; NEWPOS = POS + DIR
  LDA POS
  ADC DIR
  STA NEWPOS
  LDA POS+1
  ADC DIR+1
  STA NEWPOS+1

  LDY #0             ; what is there?
  LDA (NEWPOS),Y
  CMP #FOOD
  BEQ EAT
  CMP #" "
  BEQ MOVE
  JMP GAME_OVER      ; a wall or the snake itself

EAT:
  LDA #4             ; grow by four segments
  CLC
  ADC GROW
  STA GROW
  JSR ADD_POINT
  LDA SPEED          ; and get a little faster
  CMP #20
  BCC MOVE_AFTER_EAT
  DEC SPEED
  DEC SPEED
MOVE_AFTER_EAT:
  JSR PLACE_FOOD

MOVE:
  LDY #0             ; the old head becomes body
  LDA #BODY
  STA (POS),Y
  LDA NEWPOS         ; draw and queue the new head
  STA POS
  LDA NEWPOS+1
  STA POS+1
  LDA #HEAD
  STA (POS),Y
  INC HEAD_I
  LDX HEAD_I
  LDA POS
  STA QUEUE_LO,X
  LDA POS+1
  STA QUEUE_HI,X

  LDA GROW           ; growing: keep the tail where it is
  BEQ MOVE_TAIL
  DEC GROW
  JMP STEP
MOVE_TAIL:
  LDX TAIL_I         ; erase the tail end and drop it from the queue
  LDA QUEUE_LO,X
  STA PTR
  LDA QUEUE_HI,X
  STA PTR+1
  LDA #" "
  STA (PTR),Y
  INC TAIL_I
  JMP STEP

; ---- game over ---------------------------------------------------------------
GAME_OVER:
  LDX #0
OVER_TEXT:
  LDA GAME_OVER_TEXT,X
  BEQ WAIT_RESTART
  STA OVER_AT,X
  INX
  BNE OVER_TEXT
WAIT_RESTART:
  JSR RANDOM
  LDA ACIA_STAT
  AND #%00001000
  BEQ WAIT_RESTART
  LDA ACIA_DATA
  CMP #" "
  BNE WAIT_RESTART
  JMP NEW_GAME

; ---- helpers -----------------------------------------------------------------

; Wait one step (shorter as SPEED drops), steering with any keys pressed.
WAIT_AND_READ_KEYS:
  LDX SPEED
WAIT_OUTER:
  LDY #0
WAIT_INNER:
  LDA ACIA_STAT
  AND #%00001000     ; a key?
  BEQ NO_KEY
  LDA ACIA_DATA
  JSR STEER
NO_KEY:
  DEY
  BNE WAIT_INNER
  JSR RANDOM         ; stir the random numbers while waiting
  DEX
  BNE WAIT_OUTER
  RTS

; W A S D (either case) change direction, but never straight back.
STEER:
  AND #%11011111     ; upper case
  CMP #"D"
  BEQ GO_RIGHT
  CMP #"A"
  BEQ GO_LEFT
  CMP #"S"
  BEQ GO_DOWN
  CMP #"W"
  BEQ GO_UP
  RTS
GO_RIGHT:
  LDA DIR+1          ; moving left ($FFFF)? ignore
  BMI GO_RIGHT_CHECK
  JMP SET_RIGHT
GO_RIGHT_CHECK:
  LDA DIR
  CMP #$FF
  BEQ STEER_DONE
SET_RIGHT:
  LDA #1
  STA DIR
  LDA #0
  STA DIR+1
  RTS
GO_LEFT:
  LDA DIR            ; moving right (+1)? ignore
  CMP #1
  BEQ STEER_DONE
  LDA #$FF
  STA DIR
  STA DIR+1
  RTS
GO_DOWN:
  LDA DIR            ; moving up (-80 = $FFB0)? ignore
  CMP #$B0
  BEQ STEER_DONE
  LDA #80
  STA DIR
  LDA #0
  STA DIR+1
  RTS
GO_UP:
  LDA DIR            ; moving down (+80)? ignore
  CMP #80
  BEQ STEER_DONE
  LDA #$B0
  STA DIR
  LDA #$FF
  STA DIR+1
STEER_DONE:
  RTS

; The snake starts as three segments ending at POS (queue 0..2).
START_SNAKE:
  LDX #0
  SEC
  LDA POS
  SBC #2
  STA PTR
  LDA POS+1
  SBC #0
  STA PTR+1
SEGMENT:
  LDA PTR
  STA QUEUE_LO,X
  LDA PTR+1
  STA QUEUE_HI,X
  LDY #0
  LDA #BODY
  CPX #2
  BNE DRAW_SEGMENT
  LDA #HEAD
DRAW_SEGMENT:
  STA (PTR),Y
  INC PTR
  INX
  CPX #3
  BNE SEGMENT
  RTS

; Food at a random empty cell inside the walls (rows 2..23, columns 1..78).
PLACE_FOOD:
  JSR RANDOM
  AND #%00011111     ; 0..31
  CMP #22
  BCS PLACE_FOOD
  ADC #2             ; row 2..23
  STA ROWNUM
PICK_COLUMN:
  JSR RANDOM
  AND #%01111111     ; 0..127
  CMP #78
  BCS PICK_COLUMN
  ADC #1             ; column 1..78
  STA COLNUM
  LDA ROWNUM         ; PTR = row start + column
  ASL
  TAX
  CLC
  LDA ROW_ADDR,X
  ADC COLNUM
  STA PTR
  LDA ROW_ADDR+1,X
  ADC #0
  STA PTR+1
  LDY #0
  LDA (PTR),Y
  CMP #" "
  BNE PLACE_FOOD     ; occupied: try again
  LDA #FOOD
  STA (PTR),Y
  RTS

; 8-bit Galois LFSR: a different value 1..255 each call, period 255.
RANDOM:
  LDA SEED
  ASL
  BCC RANDOM_DONE
  EOR #$1D
RANDOM_DONE:
  STA SEED
  RTS

; Score + 1 on the title row (five ASCII digits).
ADD_POINT:
  LDX #4
ADD_DIGIT:
  INC SCORE_DIGITS,X
  LDA SCORE_DIGITS,X
  CMP #"9"+1
  BCC ADDED
  LDA #"0"
  STA SCORE_DIGITS,X
  DEX
  BPL ADD_DIGIT
ADDED:
  RTS

; Title on row 0, walls around rows 1..24, empty inside.
DRAW_BOARD:
  LDX #0             ; row 0: title
TOP_TEXT:
  LDA #" "
  STA VRAM,X
  INX
  CPX #80
  BNE TOP_TEXT
  LDX #0
TITLE:
  LDA TITLE_TEXT,X
  BEQ BOARD_ROWS
  STA VRAM+2,X
  INX
  BNE TITLE
BOARD_ROWS:
  LDA #1
  STA ROWNUM
BOARD_ROW:
  LDA ROWNUM
  ASL
  TAX
  LDA ROW_ADDR,X
  STA PTR
  LDA ROW_ADDR+1,X
  STA PTR+1
  LDY #0
BOARD_CELL:
  LDA #" "
  CPY #0             ; walls: first and last column,
  BEQ BOARD_WALL
  CPY #79
  BEQ BOARD_WALL
  LDX ROWNUM         ; first and last row
  CPX #1
  BEQ BOARD_WALL
  CPX #24
  BNE BOARD_PUT
BOARD_WALL:
  LDA #WALL
BOARD_PUT:
  STA (PTR),Y
  INY
  CPY #80
  BNE BOARD_CELL
  INC ROWNUM
  LDA ROWNUM
  CMP #25
  BNE BOARD_ROW
  RTS

ROW_ADDR:            ; start of each screen row in video RAM
  .WORD $4000, $4050, $40A0, $40F0, $4140, $4190, $41E0, $4230
  .WORD $4280, $42D0, $4320, $4370, $43C0, $4410, $4460, $44B0
  .WORD $4500, $4550, $45A0, $45F0, $4640, $4690, $46E0, $4730
  .WORD $4780

TITLE_TEXT:
  .ASCIIZ "SNAKE   SCORE 00000      W A S D to steer - click this screen first"
GAME_OVER_TEXT:
  .ASCIIZ " GAME OVER - press SPACE "
