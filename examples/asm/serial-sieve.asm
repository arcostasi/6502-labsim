; ---------------------------------------------------------------------------
; Serial - Sieve of Eratosthenes
;
; The prime sieve that BYTE magazine used in 1981 to compare computers and
; languages. One byte per number in RAM ($0400-$07FF) starts as "maybe
; prime"; for each prime p up to 31, every multiple from p*p on is crossed
; out. What is left is printed as a table: the 172 primes below 1024.
;
; Also shows 16-bit pointers with (zp),Y and a 16-bit binary-to-decimal
; routine (repeated division by 10). Runs at 1 MHz.
; ---------------------------------------------------------------------------

ACIA_DATA = $5000
ACIA_STAT = $5001
ACIA_CMD  = $5002
ACIA_CTRL = $5003

FLAGS = $0400        ; FLAGS + n = 1 while n may be prime (n < 1024)
LIMIT_PAGES = 4      ; 4 pages = 1024 numbers

PTR   = $10          ; 2 bytes: pointer into FLAGS
P     = $12          ; the prime being sieved (2..31)
J     = $13          ; 2 bytes: the multiple being crossed out
N     = $15          ; 2 bytes: the number being printed
FOUND = $17          ; 2 bytes: how many primes
VALUE = $19          ; 2 bytes: number to print
MOD10 = $1B          ; 2 bytes
TEMP  = $1D
COL   = $1E          ; numbers printed on this row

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

  LDX #0
TITLE:
  LDA TITLE_TEXT,X
  BEQ FILL
  JSR PUTC
  INX
  BNE TITLE

; Every number starts as a candidate.
FILL:
  LDA #<FLAGS
  STA PTR
  LDA #>FLAGS
  STA PTR+1
  LDX #LIMIT_PAGES
  LDY #0
  LDA #1
FILL_LOOP:
  STA (PTR),Y
  INY
  BNE FILL_LOOP
  INC PTR+1
  DEX
  BNE FILL_LOOP

; Cross out the multiples of each prime p, starting at p*p.
  LDA #2
  STA P
SIEVE:
  LDX P
  LDA FLAGS,X        ; p itself crossed out? then it is not a prime
  BEQ NEXT_P
  LDA #0             ; J = p * p, by adding p to itself p times
  STA J
  STA J+1
  LDX P
SQUARE:
  CLC
  LDA J
  ADC P
  STA J
  LDA J+1
  ADC #0
  STA J+1
  DEX
  BNE SQUARE
CROSS:
  CLC                ; PTR = FLAGS + J
  LDA J
  ADC #<FLAGS
  STA PTR
  LDA J+1
  ADC #>FLAGS
  STA PTR+1
  LDY #0
  TYA
  STA (PTR),Y        ; not a prime
  CLC                ; J = J + p
  LDA J
  ADC P
  STA J
  LDA J+1
  ADC #0
  STA J+1
  CMP #LIMIT_PAGES   ; still below 1024?
  BCC CROSS
NEXT_P:
  INC P
  LDA P
  CMP #32            ; 32 * 32 = 1024: nothing left to cross out
  BCC SIEVE

; Print what survived, ten numbers per row.
  LDA #2
  STA N
  LDA #0
  STA N+1
  STA FOUND
  STA FOUND+1
  STA COL
SCAN:
  CLC
  LDA N
  ADC #<FLAGS
  STA PTR
  LDA N+1
  ADC #>FLAGS
  STA PTR+1
  LDY #0
  LDA (PTR),Y
  BEQ SCAN_NEXT
  LDA N
  STA VALUE
  LDA N+1
  STA VALUE+1
  LDA #6             ; right-aligned in 6 columns
  JSR PUT_DECIMAL
  INC FOUND
  BNE COUNTED
  INC FOUND+1
COUNTED:
  INC COL
  LDA COL
  CMP #10
  BNE SCAN_NEXT
  JSR CRLF
  LDA #0
  STA COL
SCAN_NEXT:
  INC N
  BNE SCAN_TEST
  INC N+1
SCAN_TEST:
  LDA N+1
  CMP #LIMIT_PAGES
  BCC SCAN

  JSR CRLF
  JSR CRLF
  LDA FOUND
  STA VALUE
  LDA FOUND+1
  STA VALUE+1
  LDA #0             ; no padding
  JSR PUT_DECIMAL
  LDX #0
SUMMARY:
  LDA SUMMARY_TEXT,X
  BEQ DONE
  JSR PUTC
  INX
  BNE SUMMARY
DONE:
  JMP DONE

; Print VALUE in decimal, right-aligned in A columns (0 = no padding).
PUT_DECIMAL:
  STA TEMP           ; width
  LDY #0             ; digits pushed
DIVIDE:
  LDA #0
  STA MOD10
  STA MOD10+1
  CLC
  LDX #16
DIV_LOOP:
  ROL VALUE
  ROL VALUE+1
  ROL MOD10
  ROL MOD10+1
  SEC
  LDA MOD10
  SBC #10
  PHA
  LDA MOD10+1
  SBC #0
  BCC DIV_SKIP
  STA MOD10+1
  PLA
  STA MOD10
  JMP DIV_NEXT
DIV_SKIP:
  PLA
DIV_NEXT:
  DEX
  BNE DIV_LOOP
  ROL VALUE
  ROL VALUE+1
  LDA MOD10
  CLC
  ADC #"0"
  PHA
  INY
  LDA VALUE
  ORA VALUE+1
  BNE DIVIDE
PAD:
  CPY TEMP           ; a space for each column the digits leave free
  BCS DIGITS
  LDA #" "
  JSR PUTC
  DEC TEMP
  JMP PAD
DIGITS:
  PLA
  JSR PUTC
  DEY
  BNE DIGITS
  RTS

CRLF:
  LDA #$0D
  JSR PUTC
  LDA #$0A
PUTC:
  PHA
PUTC_WAIT:
  LDA ACIA_STAT
  AND #%00010000
  BEQ PUTC_WAIT
  PLA
  STA ACIA_DATA
  RTS

TITLE_TEXT:
  .BYTE "Sieve of Eratosthenes - the BYTE benchmark (1981)", $0D, $0A
  .BYTE "Primes below 1024:", $0D, $0A, 0
SUMMARY_TEXT:
  .ASCIIZ " primes found."
