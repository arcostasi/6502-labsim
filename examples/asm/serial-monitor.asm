; ---------------------------------------------------------------------------
; Serial - Memory monitor (Wozmon-style)
;
; A tiny machine-language monitor, in the spirit of Steve Wozniak's Wozmon
; for the Apple-1 (which Ben Eater runs on his breadboard 6502 over serial).
; Written from scratch for this lab. Type commands in the ACIA terminal:
;
;   8000                  show one byte
;   8000.801F             dump a range, 8 bytes per row
;   0300: A9 41 8D 00 50  store bytes from an address
;   0300 R                run the code there (its RTS returns here)
;
; Try:  0300: A9 41 8D 00 50 60   then   0300 R   (prints "A")
;
; Variables live in zero page, the input line at $0200.
; ---------------------------------------------------------------------------

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

ADDR = $30           ; 2 bytes: current address
LAST = $32           ; 2 bytes: end of a range
VAL  = $34           ; 2 bytes: last hex number parsed
MODE = $36           ; 0 = examine, "." = range, ":" = store
DIGS = $37           ; digits in the number being parsed
BUF  = $0200         ; input line (up to 63 characters)

.ORG $8000

RESET:
  LDX #$FF
  TXS
  CLD
  LDA #$00           ; programmed reset
  STA ACIA_STAT
  LDA #$1F           ; 19200 baud, 8 data bits, 1 stop bit
  STA ACIA_CTRL
  LDA #$0B           ; no parity, no interrupts, DTR on
  STA ACIA_CMD

  LDX #0
BANNER:
  LDA BANNER_TEXT,X
  BEQ PROMPT
  JSR PUTC
  INX
  BNE BANNER

; ---- read a line -----------------------------------------------------------
PROMPT:
  JSR CRLF
  LDA #">"
  JSR PUTC
  LDA #" "
  JSR PUTC
  LDY #0
READ:
  JSR GETC
  CMP #$0D           ; RETURN ends the line
  BEQ LINE_DONE
  CMP #$20           ; ignore other control characters
  BCC READ
  CMP #"a"           ; fold lower case to upper case
  BCC STORE_CHAR
  CMP #"z"+1
  BCS STORE_CHAR
  AND #%11011111
STORE_CHAR:
  JSR PUTC           ; echo
  STA BUF,Y
  INY
  CPY #63
  BCC READ
LINE_DONE:
  LDA #0
  STA BUF,Y

; ---- parse it: numbers, "." , ":" and "R" ----------------------------------
  LDY #0
  STY MODE
NEXT_ITEM:
  JSR SKIP_SPACES
  LDA BUF,Y
  BEQ PROMPT         ; end of line
  CMP #"."
  BEQ SET_MODE
  CMP #":"
  BEQ SET_MODE
  CMP #"R"
  BEQ RUN
  JSR PARSE_HEX
  BCC ERROR          ; not a command, not a number

  LDA MODE
  CMP #":"
  BEQ STORE_BYTE
  CMP #"."
  BEQ SHOW_RANGE

  ; A plain number opens an address. It is shown right away unless a ".",
  ; ":" or "R" follows (those use the address themselves).
  LDA VAL
  STA ADDR
  STA LAST
  LDA VAL+1
  STA ADDR+1
  STA LAST+1
  JSR SKIP_SPACES
  LDA BUF,Y
  CMP #"."
  BEQ NEXT_ITEM
  CMP #":"
  BEQ NEXT_ITEM
  CMP #"R"
  BEQ NEXT_ITEM
  JSR DUMP
  JMP NEXT_ITEM

SET_MODE:
  STA MODE
  INY
  JMP NEXT_ITEM

STORE_BYTE:
  LDA VAL
  LDX #0
  STA (ADDR,X)
  INC ADDR
  BNE NEXT_ITEM
  INC ADDR+1
  JMP NEXT_ITEM

SHOW_RANGE:
  LDA VAL
  STA LAST
  LDA VAL+1
  STA LAST+1
  JSR DUMP
  LDA #0
  STA MODE
  JMP NEXT_ITEM

RUN:
  JSR CRLF
  JSR GO             ; the program's RTS comes back here
  JMP PROMPT
GO:
  JMP (ADDR)

ERROR:
  LDA #" "
  JSR PUTC
  LDA #"?"
  JSR PUTC
  JMP PROMPT

; ---- helpers ---------------------------------------------------------------

SKIP_SPACES:
  LDA BUF,Y
  CMP #" "
  BNE SKIP_DONE
  INY
  BNE SKIP_SPACES
SKIP_DONE:
  RTS

; Parse hex digits at BUF,Y into VAL. Carry set if there was at least one.
PARSE_HEX:
  LDA #0
  STA VAL
  STA VAL+1
  STA DIGS
HEX_LOOP:
  LDA BUF,Y
  JSR HEX_VALUE
  BCC HEX_END
  ASL VAL            ; VAL = VAL * 16 + digit
  ROL VAL+1
  ASL VAL
  ROL VAL+1
  ASL VAL
  ROL VAL+1
  ASL VAL
  ROL VAL+1
  ORA VAL
  STA VAL
  INC DIGS
  INY
  BNE HEX_LOOP
HEX_END:
  LDA DIGS
  CMP #1             ; carry = at least one digit
  RTS

; A = "0".."9" or "A".."F" -> 0..15 with carry set; otherwise carry clear.
HEX_VALUE:
  CMP #"0"
  BCC NOT_HEX
  CMP #"9"+1
  BCC DECIMAL_DIGIT
  CMP #"A"
  BCC NOT_HEX
  CMP #"F"+1
  BCS NOT_HEX
  SEC
  SBC #"A"-10
  SEC
  RTS
DECIMAL_DIGIT:
  SEC
  SBC #"0"
  SEC
  RTS
NOT_HEX:
  CLC
  RTS

; Show ADDR..LAST as rows of "AAAA: BB BB ..." (8 bytes per row).
DUMP:
  JSR CRLF
  LDA ADDR+1
  JSR PUT_HEX
  LDA ADDR
  JSR PUT_HEX
  LDA #":"
  JSR PUTC
DUMP_BYTE:
  LDA #" "
  JSR PUTC
  LDX #0
  LDA (ADDR,X)
  JSR PUT_HEX
  LDA ADDR           ; stop once ADDR reaches LAST (16-bit compare)
  CMP LAST
  LDA ADDR+1
  SBC LAST+1
  BCS DUMP_DONE
  INC ADDR
  BNE DUMP_ROW
  INC ADDR+1
DUMP_ROW:
  LDA ADDR           ; a new row every 8 bytes
  AND #%00000111
  BNE DUMP_BYTE
  JMP DUMP
DUMP_DONE:
  RTS

; Print A as two hex digits.
PUT_HEX:
  PHA
  LSR
  LSR
  LSR
  LSR
  JSR PUT_NIBBLE
  PLA
  AND #%00001111
PUT_NIBBLE:
  CMP #10
  BCC NIBBLE_DIGIT
  ADC #"A"-10-1      ; carry is set here, so add one less
  JMP PUTC
NIBBLE_DIGIT:
  ADC #"0"           ; carry is clear here
  JMP PUTC

CRLF:
  LDA #$0D
  JSR PUTC
  LDA #$0A
  JMP PUTC

; Send A (kept) once the transmitter is empty.
PUTC:
  PHA
PUTC_WAIT:
  LDA ACIA_STAT
  AND #%00010000     ; TDRE
  BEQ PUTC_WAIT
  PLA
  STA ACIA_DATA
  RTS

; Wait for a key and return it in A.
GETC:
  LDA ACIA_STAT
  AND #%00001000     ; RDRF
  BEQ GETC
  LDA ACIA_DATA
  RTS

BANNER_TEXT:
  .BYTE $0D, $0A, "6502 LAB MONITOR (Wozmon-style)", $0D, $0A
  .BYTE "  8000          show a byte", $0D, $0A
  .BYTE "  8000.801F     dump a range", $0D, $0A
  .BYTE "  0300: A9 41   store bytes", $0D, $0A
  .BYTE "  0300 R        run (RTS returns here)", $0D, $0A
  .BYTE "Try: 0300: A9 41 8D 00 50 60  then  0300 R", $0D, $0A, 0
