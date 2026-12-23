// NMOS 6502 (the 6510's CPU core) — deterministic, DOM-free, no timing.
//
// Scope: the 151 official opcodes plus the stable undocumented set that
// C64 players actually use (LAX/SAX/DCP/ISB/SLO/RLA/SRE/RRA and the
// immediate variants ANC/ALR/ARR/AXS/USBC/LAS, plus the NOP and JAM
// families). The unstable stores (SHA/SHX/SHY/SHS/XAA/LXA) follow the
// common emulator convention ($EE magic, A&X&hi) — real chips vary and
// no C64 player relies on them.
//
// Verified by: Klaus Dormann's 6502 functional test ROM (official opcodes,
// success = PC reaches $3469), hand-written opcode/interrupt tests, and the
// PSID register-stream cross-check on real tunes (music/psid.ts).
//
// Cycle counts are approximate (base + page-cross penalties): they feed
// pacing/debug output only, never correctness.

export interface CpuIo {
  /** Return true when the write was handled (I/O); false falls through to mem. */
  write?(addr: number, value: number): boolean;
  /** Return a byte, or undefined to fall through to mem. */
  read?(addr: number): number | undefined;
}

// Status register bits (6502 order: C Z I D B U V N).
export const ST_C = 0x01;
export const ST_Z = 0x02;
export const ST_I = 0x04;
export const ST_D = 0x08;
export const ST_B = 0x10;
export const ST_U = 0x20;
export const ST_V = 0x40;
export const ST_N = 0x80;

// Addressing modes.
const M_IMP = 0;
const M_IMM = 1;
const M_ZP = 2;
const M_ZPX = 3;
const M_ZPY = 4;
const M_ABS = 5;
const M_ABSX = 6;
const M_ABSY = 7;
const M_INDX = 8; // (zp,X)
const M_INDY = 9; // (zp),Y
const M_IND = 10; // ($xxxx)
const M_REL = 11;
const M_ACC = 12;

// Operation kinds.
const K_NOP = 0;
const K_JAM = 1;
const K_LDA = 2;
const K_LDX = 3;
const K_LDY = 4;
const K_STA = 5;
const K_STX = 6;
const K_STY = 7;
const K_SAX = 8;
const K_TAX = 9;
const K_TAY = 10;
const K_TSX = 11;
const K_TXA = 12;
const K_TYA = 13;
const K_TXS = 14;
const K_INX = 15;
const K_DEX = 16;
const K_INY = 17;
const K_DEY = 18;
const K_ADC = 19;
const K_SBC = 20;
const K_CMP = 21;
const K_CPX = 22;
const K_CPY = 23;
const K_AND = 24;
const K_ORA = 25;
const K_EOR = 26;
const K_INC = 27;
const K_DEC = 28;
const K_ASL = 29;
const K_LSR = 30;
const K_ROL = 31;
const K_ROR = 32;
const K_BIT = 33;
const K_JMP = 34;
const K_JSR = 35;
const K_RTS = 36;
const K_RTI = 37;
const K_BRK = 38;
const K_BPL = 39;
const K_BMI = 40;
const K_BVC = 41;
const K_BVS = 42;
const K_BCC = 43;
const K_BCS = 44;
const K_BNE = 45;
const K_BEQ = 46;
const K_PHP = 47;
const K_PLP = 48;
const K_PHA = 49;
const K_PLA = 50;
const K_CLC = 51;
const K_SEC = 52;
const K_CLI = 53;
const K_SEI = 54;
const K_CLV = 55;
const K_CLD = 56;
const K_SED = 57;
const K_SLO = 58;
const K_RLA = 59;
const K_SRE = 60;
const K_RRA = 61;
const K_DCP = 62;
const K_ISB = 63;
const K_LAX = 64;
const K_ANC = 65;
const K_ALR = 66;
const K_ARR = 67;
const K_AXS = 68;
const K_USBC = 69;
const K_LAS = 70;
const K_XAA = 71;
const K_LXA = 72;
const K_SHXHI = 73; // store A&X&hi / Y&hi / X&hi (unstable convention)

// Decode tables, row-major (row = high nibble of the opcode).
// MODES: 0=IMP 1=IMM 2=ZP 3=ZPX 4=ZPY 5=ABS 6=ABSX 7=ABSY 8=INDX 9=INDY a=IND b=REL c=ACC
const MODES = Uint8Array.from([
  // 0x
  0, 8, 0, 8, 2, 2, 2, 2, 0, 1, 12, 1, 5, 5, 5, 5,
  // 1x
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
  // 2x
  5, 8, 0, 8, 2, 2, 2, 2, 0, 1, 12, 1, 5, 5, 5, 5,
  // 3x
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
  // 4x
  0, 8, 0, 8, 2, 2, 2, 2, 0, 1, 12, 1, 5, 5, 5, 5,
  // 5x
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
  // 6x
  0, 8, 0, 8, 2, 2, 2, 2, 0, 1, 12, 1, 10, 5, 5, 5,
  // 7x
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
  // 8x
  1, 8, 1, 8, 2, 2, 2, 2, 0, 1, 0, 1, 5, 5, 5, 5,
  // 9x
  11, 9, 0, 9, 3, 3, 4, 4, 0, 7, 0, 7, 6, 6, 6, 6,
  // Ax
  1, 8, 1, 8, 2, 2, 2, 2, 0, 1, 0, 1, 5, 5, 5, 5,
  // Bx
  11, 9, 0, 9, 3, 3, 4, 4, 0, 7, 0, 7, 6, 6, 7, 6,
  // Cx
  1, 8, 1, 8, 2, 2, 2, 2, 0, 1, 0, 1, 5, 5, 5, 5,
  // Dx
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
  // Ex
  1, 8, 1, 8, 2, 2, 2, 2, 0, 1, 0, 1, 5, 5, 5, 5,
  // Fx
  11, 9, 0, 9, 3, 3, 3, 3, 0, 7, 1, 7, 6, 6, 6, 6,
]);

// KINDS: see the K_* constants above.
const KINDS = Uint8Array.from([
  // 0x: brk, ora(ix), jam, slo(ix), nop zp, ora zp, asl zp, slo zp, php, ora#, asl a, anc#, nop abs, ora abs, asl abs, slo abs
  38, 25, 1, 58, 0, 25, 29, 58, 47, 25, 29, 65, 0, 25, 29, 58,
  // 1x: bpl, ora(iy), jam, slo(iy), nop zx, ora zx, asl zx, slo zx, clc, ora ay, nop#imm, slo ay, nop ax, ora ax, asl ax, slo ax
  39, 25, 1, 58, 0, 25, 29, 58, 51, 25, 0, 58, 0, 25, 29, 58,
  // 2x: jsr, and(ix), jam, rla(ix), bit zp, and zp, rol zp, rla zp, plp, and#, rol a, anc#, bit abs, and abs, rol abs, rla abs
  35, 24, 1, 59, 33, 24, 31, 59, 48, 24, 31, 65, 33, 24, 31, 59,
  // 3x: bmi, and(iy), jam, rla(iy), nop zx, and zx, rol zx, rla zx, sec, and ay, nop#imm, rla ay, nop ax, and ax, rol ax, rla ax
  40, 24, 1, 59, 0, 24, 31, 59, 52, 24, 0, 59, 0, 24, 31, 59,
  // 4x: rti, eor(ix), jam, sre(ix), nop zp, eor zp, lsr zp, sre zp, pha, eor#, lsr a, alr#, jmp abs, eor abs, lsr abs, sre abs
  37, 26, 1, 60, 0, 26, 30, 60, 49, 26, 30, 66, 34, 26, 30, 60,
  // 5x: bvc, eor(iy), jam, sre(iy), nop zx, eor zx, lsr zx, sre zx, cli, eor ay, nop#imm, sre ay, nop ax, eor ax, lsr ax, sre ax
  41, 26, 1, 60, 0, 26, 30, 60, 53, 26, 0, 60, 0, 26, 30, 60,
  // 6x: rts, adc(ix), jam, rra(ix), nop zp, adc zp, ror zp, rra zp, pla, adc#, ror a, arr#, jmp (ind), adc abs, ror abs, rra abs
  36, 19, 1, 61, 0, 19, 32, 61, 50, 19, 32, 67, 34, 19, 32, 61,
  // 7x: bvs, adc(iy), jam, rra(iy), nop zx, adc zx, ror zx, rra zx, sei, adc ay, nop#imm, rra ay, nop ax, adc ax, ror ax, rra ax
  42, 19, 1, 61, 0, 19, 32, 61, 54, 19, 0, 61, 0, 19, 32, 61,
  // 8x: nop#imm, sta(ix), nop#imm, sax(ix), sty zp, sta zp, stx zp, sax zp, dey, nop#imm, txa, xaa#, sty abs, sta abs, stx abs, sax abs
  0, 5, 0, 8, 7, 5, 6, 8, 18, 0, 12, 71, 7, 5, 6, 8,
  // 9x: bcc, sta(iy), jam, sha(iy), sty zx, sta zx, stx zy, sax zy, tya, sta ay, txs, shs ay, shy ay, sta ax, shx ax, shs ay
  43, 5, 1, 73, 7, 5, 6, 8, 13, 5, 14, 73, 73, 5, 73, 73,
  // Ax: ldy#, lda(ix), ldx#, lax(ix), ldy zp, lda zp, ldx zp, lax zp, tay, lda#, tax, lxa#, ldy abs, lda abs, ldx abs, lax abs
  4, 2, 3, 64, 4, 2, 3, 64, 10, 2, 9, 72, 4, 2, 3, 64,
  // Bx: bcs, lda(iy), jam, lax(iy), ldy zx, lda zx, ldx zy, lax zy, clv, lda ay, tsx, las ay, ldy ax, lda ax, ldx ay, lax ax
  44, 2, 1, 64, 4, 2, 3, 64, 55, 2, 11, 70, 4, 2, 3, 64,
  // Cx: cpy#, cmp(ix), nop#imm, dcp(ix), cpy zp, cmp zp, dec zp, dcp zp, iny, cmp#, dex, axs#, cpy abs, cmp abs, dec abs, dcp abs
  23, 21, 0, 62, 23, 21, 28, 62, 17, 21, 16, 68, 23, 21, 28, 62,
  // Dx: bne, cmp(iy), jam, dcp(iy), nop zx, cmp zx, dec zx, dcp zx, cld, cmp ay, nop#imm, dcp ay, nop ax, cmp ax, dec ax, dcp ax
  45, 21, 1, 62, 0, 21, 28, 62, 56, 21, 0, 62, 0, 21, 28, 62,
  // Ex: cpx#, sbc(ix), nop#imm, isb(ix), cpx zp, sbc zp, inc zp, isb zp, inx, sbc#, nop, usbc#, cpx abs, sbc abs, inc abs, isb abs
  22, 20, 0, 63, 22, 20, 27, 63, 15, 20, 0, 69, 22, 20, 27, 63,
  // Fx: beq, sbc(iy), jam, isb(iy), nop zx, sbc zx, inc zx, isb zx, sed, sbc ay, nop#imm, isb ay, nop ax, sbc ax, inc ax, isb ax
  46, 20, 1, 63, 0, 20, 27, 63, 57, 20, 0, 63, 0, 20, 27, 63,
]);

export interface RunResult {
  steps: number;
  cycles: number;
  halted: boolean;
  returned: boolean;
}

export class CPU6502 {
  readonly mem: Uint8Array;
  a = 0;
  x = 0;
  y = 0;
  pc = 0;
  sp = 0xfd;
  status = ST_I | ST_U;
  halted = false;
  cycles = 0;
  io: CpuIo | null = null;

  private irqPending = false;
  private nmiPending = false;
  private pageCross = false;

  constructor(mem?: Uint8Array | null) {
    this.mem = new Uint8Array(0x10000);
    if (mem) this.mem.set(mem.subarray(0, 0x10000));
  }

  // -- memory ------------------------------------------------------------

  read8(addr: number): number {
    const v = this.io?.read?.(addr & 0xffff);
    if (v !== undefined) return v & 0xff;
    return this.mem[addr & 0xffff];
  }

  write8(addr: number, value: number): void {
    if (this.io?.write?.(addr & 0xffff, value & 0xff)) return;
    this.mem[addr & 0xffff] = value & 0xff;
  }

  read16(addr: number): number {
    return this.read8(addr) | (this.read8((addr + 1) & 0xffff) << 8);
  }

  private push(value: number): void {
    this.mem[0x100 + this.sp] = value & 0xff;
    this.sp = (this.sp - 1) & 0xff;
  }

  private pull(): number {
    this.sp = (this.sp + 1) & 0xff;
    return this.mem[0x100 + this.sp];
  }

  // -- flags -------------------------------------------------------------

  private setNZ(value: number): void {
    this.status =
      (this.status & ~(ST_N | ST_Z)) | (value & ST_N) | (value === 0 ? ST_Z : 0);
  }

  private setCarry(on: boolean): void {
    this.status = on ? this.status | ST_C : this.status & ~ST_C;
  }

  private get carry(): number {
    return this.status & ST_C;
  }

  // -- addressing --------------------------------------------------------

  private zp(): number {
    return this.read8(this.pc++);
  }

  private abs(): number {
    const lo = this.read8(this.pc++);
    return lo | (this.read8(this.pc++) << 8);
  }

  private absX(): number {
    const base = this.abs();
    const addr = (base + this.x) & 0xffff;
    if ((base & 0xff00) !== (addr & 0xff00)) this.pageCross = true;
    return addr;
  }

  private absY(): number {
    const base = this.abs();
    const addr = (base + this.y) & 0xffff;
    if ((base & 0xff00) !== (addr & 0xff00)) this.pageCross = true;
    return addr;
  }

  /** (zp,X): zero-page pointer + X, then 16-bit indirect read. */
  private preIndX(): number {
    const ptr = (this.zp() + this.x) & 0xff;
    return this.read8(ptr) | (this.read8((ptr + 1) & 0xff) << 8);
  }

  /** (zp),Y: 16-bit indirect read from zp, then + Y. */
  private postIndY(): number {
    const z = this.zp();
    const base = this.read8(z) | (this.read8((z + 1) & 0xff) << 8);
    const addr = (base + this.y) & 0xffff;
    if ((base & 0xff00) !== (addr & 0xff00)) this.pageCross = true;
    return addr;
  }

  /**
   * ($xxxx): 16-bit indirect. The 6502 wraps the high-byte fetch within the
   * pointer's page (the famous $xxFF boundary quirk): ptr $37FF reads $37FF
   * and $3700, NOT $3800.
   */
  private absInd(): number {
    const ptr = this.abs();
    const hiPtr = (ptr & 0xff00) | ((ptr + 1) & 0xff);
    return this.read8(ptr) | (this.read8(hiPtr) << 8);
  }

  // -- ALU ---------------------------------------------------------------

  private adc(value: number): void {
    if (this.status & ST_D) {
      const c = this.carry;
      let lo = (this.a & 0x0f) + (value & 0x0f) + c;
      let hi = (this.a >> 4) + (value >> 4);
      if (lo > 9) {
        lo -= 10;
        hi += 1;
      }
      let carry = false;
      if (hi > 9) {
        hi -= 10;
        carry = true;
      }
      const result = ((hi << 4) | lo) & 0xff;
      const v = (~(this.a ^ value) & (this.a ^ result)) & 0x80 ? ST_V : 0;
      this.a = result;
      this.setNZ(result);
      this.setCarry(carry);
      this.status = (this.status & ~ST_V) | v;
      return;
    }
    const c = this.carry;
    const sum = this.a + value + c;
    const result = sum & 0xff;
    const v = (~(this.a ^ value) & (this.a ^ result)) & 0x80 ? ST_V : 0;
    this.a = result;
    this.setNZ(result);
    this.setCarry(sum > 0xff);
    this.status = (this.status & ~ST_V) | v;
  }

  private sbc(value: number): void {
    if (this.status & ST_D) {
      const borrow = this.carry ? 0 : 1;
      let lo = (this.a & 0x0f) - (value & 0x0f) - borrow;
      let hi = (this.a >> 4) - (value >> 4);
      if (lo < 0) {
        lo += 10;
        hi -= 1;
      }
      let under = false;
      if (hi < 0) {
        hi += 10;
        under = true;
      }
      const result = ((hi << 4) | lo) & 0xff;
      const v = ((this.a ^ value) & (this.a ^ result)) & 0x80 ? ST_V : 0;
      this.a = result;
      this.setNZ(result);
      this.setCarry(!under);
      this.status = (this.status & ~ST_V) | v;
      return;
    }
    const borrow = this.carry ? 0 : 1;
    const sum = this.a - value - borrow;
    const result = sum & 0xff;
    const v = ((this.a ^ value) & (this.a ^ result)) & 0x80 ? ST_V : 0;
    this.a = result;
    this.setNZ(result);
    this.setCarry(sum >= 0);
    this.status = (this.status & ~ST_V) | v;
  }

  private compare(left: number, value: number): void {
    const r = (left - value) & 0xff;
    this.setNZ(r);
    this.setCarry(left >= value);
  }

  // -- read-modify-write helpers ------------------------------------------

  private rmw(addr: number, op: (value: number) => number): number {
    const old = this.read8(addr);
    this.write8(addr, old);
    const value = op(old) & 0xff;
    this.write8(addr, value);
    return value;
  }

  private aslM(value: number): number {
    this.setCarry((value & 0x80) !== 0);
    return (value << 1) & 0xff;
  }

  private lsrM(value: number): number {
    this.setCarry((value & 0x01) !== 0);
    return value >> 1;
  }

  private rolM(value: number): number {
    const out = ((value << 1) | this.carry) & 0xff;
    this.setCarry((value & 0x80) !== 0);
    return out;
  }

  private rorM(value: number): number {
    const out = ((value >> 1) | (this.carry << 7)) & 0xff;
    this.setCarry((value & 0x01) !== 0);
    return out;
  }

  // -- interrupts / reset ---------------------------------------------------

  requestIrq(): void {
    this.irqPending = true;
  }

  requestNmi(): void {
    this.nmiPending = true;
  }

  private doInterrupt(vector: number, maskI: boolean): void {
    this.push((this.pc >> 8) & 0xff);
    this.push(this.pc & 0xff);
    this.push(this.status | ST_B | ST_U);
    if (maskI) this.status |= ST_I;
    this.pc = this.read16(vector);
    this.cycles += 7;
  }

  reset(): void {
    this.halted = false;
    this.irqPending = false;
    this.nmiPending = false;
    this.status = ST_I | ST_U;
    this.pc = this.read16(0xfffc);
  }

  // -- one instruction -----------------------------------------------------

  /** Execute one instruction; returns its cycle count. */
  step(): number {
    if (this.halted) return 0;
    if (this.nmiPending) {
      this.nmiPending = false;
      this.doInterrupt(0xfffa, false);
      return 13;
    }
    if (this.irqPending && !(this.status & ST_I)) {
      this.irqPending = false;
      this.doInterrupt(0xfffe, true);
      return 10;
    }
    const before = this.cycles;
    this.pageCross = false;
    const op = this.read8(this.pc++);
    const mode = MODES[op];
    const kind = KINDS[op];

    // -- operand resolution per addressing mode --
    let addr = 0;
    let immValue = 0;
    let pageCrossed = false;
    switch (mode) {
      case M_IMP:
      case M_ACC:
      case M_IND: // JMP ($xxxx): operands are consumed inside the kind dispatch
        break;
      case M_IMM:
        immValue = this.read8(this.pc++);
        break;
      case M_ZP:
        addr = this.zp();
        break;
      case M_ZPX:
        addr = (this.zp() + this.x) & 0xff;
        break;
      case M_ZPY:
        addr = (this.zp() + this.y) & 0xff;
        break;
      case M_ABS:
        addr = this.abs();
        break;
      case M_ABSX:
        addr = this.absX();
        pageCrossed = this.pageCross;
        break;
      case M_ABSY:
        addr = this.absY();
        pageCrossed = this.pageCross;
        break;
      case M_INDX:
        addr = this.preIndX();
        break;
      case M_INDY:
        addr = this.postIndY();
        pageCrossed = this.pageCross;
        break;
      case M_REL: {
        const off = (this.read8(this.pc++) << 24) >> 24; // sign-extend
        let taken = false;
        switch (kind) {
          case K_BPL: taken = !(this.status & ST_N); break;
          case K_BMI: taken = !!(this.status & ST_N); break;
          case K_BVC: taken = !(this.status & ST_V); break;
          case K_BVS: taken = !!(this.status & ST_V); break;
          case K_BCC: taken = !(this.status & ST_C); break;
          case K_BCS: taken = !!(this.status & ST_C); break;
          case K_BNE: taken = !(this.status & ST_Z); break;
          case K_BEQ: taken = !!(this.status & ST_Z); break;
        }
        const target = (this.pc + off) & 0xffff;
        if (taken) {
          if ((this.pc & 0xff00) !== (target & 0xff00)) this.cycles += 1;
          this.cycles += 1;
          this.pc = target;
        } else {
          this.cycles += 2;
        }
        return this.cycles - before;
      }
    }

    const operand = mode === M_IMM ? immValue : this.read8(addr);

    // -- execute --
    switch (kind) {
      case K_NOP:
        break;
      case K_JAM:
        this.halted = true;
        break;
      case K_LDA: this.a = operand; this.setNZ(this.a); break;
      case K_LDX: this.x = operand; this.setNZ(this.x); break;
      case K_LDY: this.y = operand; this.setNZ(this.y); break;
      case K_STA: this.write8(addr, this.a); break;
      case K_STX: this.write8(addr, this.x); break;
      case K_STY: this.write8(addr, this.y); break;
      case K_SAX: this.write8(addr, this.a & this.x); break;
      case K_TAX: this.x = this.a; this.setNZ(this.x); break;
      case K_TAY: this.y = this.a; this.setNZ(this.y); break;
      case K_TSX: this.x = this.sp; this.setNZ(this.x); break;
      case K_TXA: this.a = this.x; this.setNZ(this.a); break;
      case K_TYA: this.a = this.y; this.setNZ(this.a); break;
      case K_TXS: this.sp = this.x; break;
      case K_INX: this.x = (this.x + 1) & 0xff; this.setNZ(this.x); break;
      case K_DEX: this.x = (this.x - 1) & 0xff; this.setNZ(this.x); break;
      case K_INY: this.y = (this.y + 1) & 0xff; this.setNZ(this.y); break;
      case K_DEY: this.y = (this.y - 1) & 0xff; this.setNZ(this.y); break;
      case K_ADC: this.adc(operand); break;
      case K_SBC:
      case K_USBC: this.sbc(operand); break;
      case K_CMP: this.compare(this.a, operand); break;
      case K_CPX: this.compare(this.x, operand); break;
      case K_CPY: this.compare(this.y, operand); break;
      case K_AND: this.a &= operand; this.setNZ(this.a); break;
      case K_ORA: this.a |= operand; this.setNZ(this.a); break;
      case K_EOR: this.a ^= operand; this.setNZ(this.a); break;
      case K_BIT: {
        const r = this.a & operand;
        this.status =
          (this.status & ~(ST_N | ST_V | ST_Z)) |
          (operand & ST_N) |
          (operand & ST_V) |
          (r === 0 ? ST_Z : 0);
        break;
      }
      case K_INC: { const v = this.rmw(addr, (m) => (m + 1) & 0xff); this.setNZ(v); break; }
      case K_DEC: { const v = this.rmw(addr, (m) => (m - 1) & 0xff); this.setNZ(v); break; }
      case K_ASL:
        if (mode === M_ACC) {
          this.setCarry((this.a & 0x80) !== 0);
          this.a = (this.a << 1) & 0xff;
          this.setNZ(this.a);
        } else {
          const v = this.rmw(addr, (m) => this.aslM(m));
          this.setNZ(v);
        }
        break;
      case K_LSR:
        if (mode === M_ACC) {
          this.setCarry((this.a & 0x01) !== 0);
          this.a >>= 1;
          this.setNZ(this.a);
        } else {
          const v = this.rmw(addr, (m) => this.lsrM(m));
          this.setNZ(v);
        }
        break;
      case K_ROL:
        if (mode === M_ACC) {
          const out = ((this.a << 1) | this.carry) & 0xff;
          this.setCarry((this.a & 0x80) !== 0);
          this.a = out;
          this.setNZ(out);
        } else {
          const v = this.rmw(addr, (m) => this.rolM(m));
          this.setNZ(v);
        }
        break;
      case K_ROR:
        if (mode === M_ACC) {
          const out = ((this.a >> 1) | (this.carry << 7)) & 0xff;
          this.setCarry((this.a & 0x01) !== 0);
          this.a = out;
          this.setNZ(out);
        } else {
          const v = this.rmw(addr, (m) => this.rorM(m));
          this.setNZ(v);
        }
        break;
      case K_JMP:
        this.pc = mode === M_IND ? this.absInd() : addr;
        break;
      case K_JSR:
        this.push(((this.pc - 1) >> 8) & 0xff);
        this.push((this.pc - 1) & 0xff);
        this.pc = addr;
        break;
      case K_RTS: {
        const lo = this.pull();
        const hi = this.pull();
        this.pc = (((hi << 8) | lo) + 1) & 0xffff;
        break;
      }
      case K_RTI: {
        const pulled = this.pull();
        this.status = (pulled & ~(ST_B | ST_U)) | ST_U;
        const lo = this.pull();
        const hi = this.pull();
        this.pc = (hi << 8) | lo;
        break;
      }
      case K_BRK:
        this.pc++; // the operand byte is skipped, like a 2-byte opcode
        this.push((this.pc >> 8) & 0xff);
        this.push(this.pc & 0xff);
        this.push(this.status | ST_B | ST_U);
        this.status |= ST_I;
        this.pc = this.read16(0xfffe);
        break;
      case K_PHP: this.push(this.status | ST_B | ST_U); break;
      case K_PLP: {
        const p = this.pull();
        this.status = (p & ~(ST_B | ST_U)) | ST_U;
        break;
      }
      case K_PHA: this.push(this.a); break;
      case K_PLA: this.a = this.pull(); this.setNZ(this.a); break;
      case K_CLC: this.setCarry(false); break;
      case K_SEC: this.setCarry(true); break;
      case K_CLI: this.status &= ~ST_I; break;
      case K_SEI: this.status |= ST_I; break;
      case K_CLV: this.status &= ~ST_V; break;
      case K_CLD: this.status &= ~ST_D; break;
      case K_SED: this.status |= ST_D; break;

      // -- undocumented but stable (C64 players use these constantly) --
      case K_SLO:
        this.rmw(addr, (m) => {
          const r2 = this.aslM(m);
          const o = this.a | r2;
          this.a = o;
          this.setNZ(o);
          return r2;
        });
        break;
      case K_RLA:
        this.rmw(addr, (m) => {
          const r2 = this.rolM(m);
          const o = this.a & r2;
          this.a = o;
          this.setNZ(o);
          return r2;
        });
        break;
      case K_SRE:
        this.rmw(addr, (m) => {
          const r2 = this.lsrM(m);
          const o = this.a ^ r2;
          this.a = o;
          this.setNZ(o);
          return r2;
        });
        break;
      case K_RRA:
        this.rmw(addr, (m) => {
          const r2 = this.rorM(m);
          this.adc(r2); // uses the carry the ROR produced
          return r2;
        });
        break;
      case K_DCP:
        this.rmw(addr, (m) => {
          const r2 = (m - 1) & 0xff;
          this.compare(this.a, r2);
          return r2;
        });
        break;
      case K_ISB:
        this.rmw(addr, (m) => {
          const r2 = (m + 1) & 0xff;
          this.sbc(r2);
          return r2;
        });
        break;
      case K_LAX:
        this.a = operand;
        this.x = operand;
        this.setNZ(this.a);
        break;
      case K_ANC:
        this.a &= immValue;
        this.setNZ(this.a);
        this.setCarry((this.a & 0x80) !== 0);
        break;
      case K_ALR: {
        const t = this.a & immValue;
        this.setCarry((t & 1) !== 0);
        this.a = t >> 1;
        this.setNZ(this.a);
        break;
      }
      case K_ARR: {
        let t = this.a & immValue;
        const cin = this.carry;
        t = (t >> 1) | (cin << 7);
        this.a = t;
        this.setCarry((t & 0x40) !== 0);
        const v = ((t & 0x40) !== 0) !== ((t & 0x20) !== 0) ? ST_V : 0;
        this.status = (this.status & ~ST_V) | v;
        this.setNZ(t);
        break;
      }
      case K_AXS: {
        const t = this.a & this.x;
        const r = (t - immValue) & 0xff;
        this.setCarry(t >= immValue);
        this.x = r;
        this.setNZ(r);
        break;
      }
      case K_LAS: {
        const m = operand & this.sp;
        this.a = m;
        this.x = m;
        this.sp = m;
        this.setNZ(m);
        break;
      }

      // -- unstable conventions (documented in the file header) --
      case K_XAA:
        this.a = (this.a | 0xee) & this.x & immValue;
        this.setNZ(this.a);
        break;
      case K_LXA: {
        const v = (this.a | 0xee) & immValue;
        this.a = v;
        this.x = v;
        this.setNZ(v);
        break;
      }
      case K_SHXHI: {
        const hi = (addr >> 8) & 0xff;
        let v: number;
        if (op === 0x9c) v = this.y & hi; // SHY abs,Y
        else if (op === 0x9e) v = this.x & hi; // SHX abs,X
        else v = this.a & this.x & hi; // SHA/SHS
        this.write8(addr, v);
        break;
      }
    }

    this.cycles += this.cyclesFor(mode, kind, pageCrossed);
    return this.cycles - before;
  }

  private cyclesFor(mode: number, kind: number, pageCrossed: boolean): number {
    if (kind === K_JMP) return mode === M_IND ? 5 : 3;
    if (mode === M_IMM) return 2;
    if (mode === M_IMP || mode === M_ACC) {
      switch (kind) {
        case K_JSR:
        case K_RTS:
        case K_RTI:
          return 6;
        case K_BRK:
          return 7;
        case K_PHA:
        case K_PHP:
          return 3;
        case K_PLA:
        case K_PLP:
          return 4;
        default:
          return 2; // transfers, flag ops, INX/DEX/INY/DEY, NOP, JAM
      }
    }
    // read-modify-write families: longer, with their own cycle table
    if ((kind >= K_INC && kind <= K_ROR) || (kind >= K_SLO && kind <= K_ISB)) {
      switch (mode) {
        case M_ZP: return 5;
        case M_ZPX: return 6;
        case M_ABS: return 6;
        case M_ABSX:
        case M_ABSY: return 7 + (pageCrossed ? 1 : 0);
        case M_INDX: return 8;
        case M_INDY: return 8 + (pageCrossed ? 1 : 0);
        default: return 5;
      }
    }
    switch (mode) {
      case M_ZP: return 3;
      case M_ZPX: return 4;
      case M_ZPY: return 4;
      case M_ABS: return kind === K_NOP ? 3 : 4;
      case M_ABSX: return 4 + (pageCrossed ? 1 : 0);
      case M_ABSY: return 4 + (pageCrossed ? 1 : 0);
      case M_INDX: return 6;
      case M_INDY: return 5 + (pageCrossed ? 1 : 0);
      default: return 3;
    }
  }

  // -- subroutine-style run (init/play of PSID tunes) ----------------------

  /**
   * Push `returnAddr - 1` as the return address, jump to `startAddr` and
   * step until the routine RTSes back (or the budget/halt stops us).
   */
  runUntilRet(
    startAddr: number,
    returnAddr: number,
    maxSteps = 4_000_000
  ): RunResult {
    const ret = returnAddr & 0xffff;
    this.push(((ret - 1) >> 8) & 0xff);
    this.push((ret - 1) & 0xff);
    this.pc = startAddr & 0xffff;
    let steps = 0;
    let cycles = 0;
    while (steps < maxSteps) {
      if (this.pc === ret) {
        return { steps, cycles, halted: false, returned: true };
      }
      cycles += this.step();
      steps++;
      if (this.halted) break;
    }
    return { steps, cycles, halted: this.halted, returned: false };
  }
}