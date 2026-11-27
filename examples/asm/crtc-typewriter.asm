; ---------------------------------------------------------------------------
; 6845 - Typewriter with hardware scrolling
;
; Click the 6845 screen and type: each key arrives through the 6551 ACIA and
; is written into video RAM ($4000-$47FF) at the cursor. The blinking block
; is the 6845's own hardware cursor, moved with registers R14/R15.
;
; When the text reaches the bottom, nothing is copied: the program raises
; the 6845's display start address (R12/R13) by one row (80 characters),
; the trick real terminals and home computers used to scroll for free.
; Video RAM is 2 KB, so the start address simply wraps around it.
;
; RETURN starts a new line, BACKSPACE deletes. Runs at 1 MHz.
; ---------------------------------------------------------------------------

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003
CRTC_ADDR = $4800    ; selects a 6845 register
CRTC_DATA = $4801    ; reads/writes the selected register
VRAM      = $4000    ; 2 KB of video RAM
COLS      = 80
ROWS      = 25

; 6845 addresses run 0..$3FFF; video RAM decodes the low 11 bits ($7FF).
START = $10          ; 2 bytes: display start address (top-left character)
LINE  = $12          ; 2 bytes: address of the start of the current line
COL   = $14          ; cursor column on that line
PTR   = $15          ; 2 bytes: CPU pointer into video RAM
TEMP  = $17          ; 2 bytes
INDEX = $19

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

  JSR CLEAR_SCREEN
  LDA #0
  STA START
  STA START+1
  STA LINE
  STA LINE+1
  STA COL
  JSR SET_START

  LDA #10            ; R10: cursor start line 0, blinking (mode 2)
  STA CRTC_ADDR
  LDA #%01000000
  STA CRTC_DATA
  LDA #11            ; R11: cursor end line 7 (a full block)
  STA CRTC_ADDR
  LDA #7
  STA CRTC_DATA

  LDA #0             ; (an index in RAM: TYPE_CHAR uses X and Y)
  STA INDEX
BANNER:
  LDX INDEX
  LDA BANNER_TEXT,X
  BEQ READY
  JSR TYPE_CHAR
  INC INDEX
  JMP BANNER
READY:
  JSR SET_CURSOR

KEY_LOOP:
  LDA ACIA_STAT
  AND #%00001000     ; RDRF: a key is waiting
  BEQ KEY_LOOP
  LDA ACIA_DATA
  JSR TYPE_CHAR
  JSR SET_CURSOR
  JMP KEY_LOOP

; Put the character in A on screen (RETURN and BACKSPACE are handled).
TYPE_CHAR:
  CMP #$0D
  BEQ NEW_LINE
  CMP #$08
  BEQ BACKSPACE
  CMP #$7F
  BEQ BACKSPACE
  CMP #$20
  BCC TYPE_DONE      ; other control characters are ignored
  PHA
  JSR CURSOR_PTR
  PLA
  LDY #0
  STA (PTR),Y
  INC COL
  LDA COL
  CMP #COLS
  BCS NEW_LINE       ; line full: wrap
TYPE_DONE:
  RTS

BACKSPACE:
  LDA COL
  BEQ TYPE_DONE
  DEC COL
  JSR CURSOR_PTR
  LDA #" "
  LDY #0
  STA (PTR),Y
  RTS

; Move to the next line; scroll when it would fall off the bottom.
NEW_LINE:
  LDA #0
  STA COL
  CLC                ; LINE = LINE + 80
  LDA LINE
  ADC #COLS
  STA LINE
  LDA LINE+1
  ADC #0
  AND #%00111111     ; 14-bit 6845 address
  STA LINE+1
  SEC                ; rows below the top = (LINE - START) / 80
  LDA LINE
  SBC START
  STA TEMP
  LDA LINE+1
  SBC START+1
  AND #%00111111
  STA TEMP+1
  LDA TEMP           ; on screen while LINE - START < 25 * 80 = 2000 = $07D0
  CMP #$D0
  LDA TEMP+1
  SBC #$07
  BCC CLEAR_LINE
  CLC                ; scroll: START = START + 80
  LDA START
  ADC #COLS
  STA START
  LDA START+1
  ADC #0
  AND #%00111111
  STA START+1
  JSR SET_START
CLEAR_LINE:
  JSR CURSOR_PTR     ; blank the new line (it may hold old text)
  LDY #0
  LDX #COLS
CLEAR_LOOP:
  LDA #" "
  STA (PTR),Y
  JSR NEXT_PTR
  DEX
  BNE CLEAR_LOOP
  RTS

; PTR = CPU address of the cursor: VRAM + ((LINE + COL) and $7FF).
CURSOR_PTR:
  CLC
  LDA LINE
  ADC COL
  STA PTR
  LDA LINE+1
  ADC #0
  AND #%00000111
  ORA #>VRAM
  STA PTR+1
  RTS

; PTR = next video RAM address, wrapping at the end of the 2 KB.
NEXT_PTR:
  INC PTR
  BNE NEXT_DONE
  INC PTR+1
  LDA PTR+1
  AND #%00000111
  ORA #>VRAM
  STA PTR+1
NEXT_DONE:
  RTS

; R12/R13 = START: the address shown at the top-left corner.
SET_START:
  LDA #12
  STA CRTC_ADDR
  LDA START+1
  STA CRTC_DATA
  LDA #13
  STA CRTC_ADDR
  LDA START
  STA CRTC_DATA
  RTS

; R14/R15 = LINE + COL: where the hardware cursor blinks.
SET_CURSOR:
  CLC
  LDA LINE
  ADC COL
  STA TEMP
  LDA LINE+1
  ADC #0
  AND #%00111111
  STA TEMP+1
  LDA #14
  STA CRTC_ADDR
  LDA TEMP+1
  STA CRTC_DATA
  LDA #15
  STA CRTC_ADDR
  LDA TEMP
  STA CRTC_DATA
  RTS

CLEAR_SCREEN:
  LDA #<VRAM
  STA PTR
  LDA #>VRAM
  STA PTR+1
  LDX #8             ; 8 pages = 2 KB
  LDY #0
  LDA #" "
CLEAR_PAGE:
  STA (PTR),Y
  INY
  BNE CLEAR_PAGE
  INC PTR+1
  DEX
  BNE CLEAR_PAGE
  RTS

BANNER_TEXT:
  .BYTE "6845 TYPEWRITER - click this screen and type.", $0D
  .BYTE "RETURN = new line, BACKSPACE = delete. Fill the screen to see", $0D
  .BYTE "the 6845 scroll by moving its start address (R12/R13).", $0D, $0D, 0
