import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CPU6502,
  ST_C,
  ST_Z,
  ST_I,
  ST_V,
  ST_N,
} from "../music/cpu6502.ts";

const here = dirname(fileURLToPath(import.meta.url));
const ROM = join(here, "fixtures", "roms", "6502_functional_test.bin");

/** Assemble a tiny program into cpu memory at $0400. */
function prog(cpu: CPU6502, bytes: number[], at = 0x0400): void {
  for (let i = 0; i < bytes.length; i++) cpu.mem[at + i] = bytes[i];
}

test("Klaus Dormann 6502 functional test ROM passes", () => {
  const image = readFileSync(ROM);
  assert.equal(image.length, 0x10000, "test ROM must be a flat 64KB image");
  const cpu = new CPU6502(image);
  cpu.pc = 0x0400;
  // The test ends by jumping to a self-loop at $3469 on success; any other
  // self-loop (or JAM) means failure. Stop the moment we hit $3469.
  let steps = 0;
  const MAX = 60_000_000;
  while (steps < MAX) {
    if (cpu.pc === 0x3469) break;
    cpu.step();
    steps++;
    if (cpu.halted) break;
  }
  assert.equal(cpu.pc, 0x3469, "PC should stop at the success self-loop");
  assert.ok(steps > 1_000_000, `expected a long run, got ${steps} steps`);
});

test("shift/rotate accumulator instructions", () => {
  const cpu = new CPU6502();
  prog(cpu, [
    0xa9, 0x01, // LDA #$01
    0x0a,      // ASL A -> $02, C=0
    0x2a,      // ROL A -> $04 (carry-in was 0)
    0x38,      // SEC
    0x6a,      // ROR A -> $82 (carry-in 1 into bit7), C=0
    0xa9, 0x00, // LDA #0 -> Z=1
  ]);
  cpu.pc = 0x0400;
  cpu.step();
  assert.equal(cpu.a, 0x01);
  cpu.step();
  assert.equal(cpu.a, 0x02);
  assert.equal(cpu.status & ST_C, 0);
  cpu.step();
  assert.equal(cpu.a, 0x04);
  cpu.step(); // SEC
  cpu.step(); // ROR
  assert.equal(cpu.a, 0x82);
  assert.equal(cpu.status & ST_C, 0);
  assert.equal(cpu.status & ST_N, ST_N);
  cpu.step();
  assert.equal(cpu.status & ST_Z, ST_Z);
});

test("ADC/SBC binary and BCD, V flag", () => {
  const cpu = new CPU6502();
  prog(cpu, [
    0x38,       // SEC
    0xa9, 0xff, // LDA #$FF
    0x69, 0x01, // ADC #$01 -> $FF+$01+C(1)=$101: a=$01, C=1, V=0
    0x18,       // CLC
    0xa9, 0x40, // LDA #$40
    0x69, 0x40, // ADC #$40 -> $80, C=0, V=1
    0x18,       // CLC
    0xa9, 0x00, // LDA #0
    0xe9, 0x01, // SBC #1 -> $00-$01-1(borrow) = $FE, C=0
    0xf8,       // SED
    0xa9, 0x59, // LDA #$59
    0x69, 0x59, // ADC #$59 -> BCD $18, C=1
  ]);
  cpu.pc = 0x0400;
  cpu.step(); cpu.step(); cpu.step();
  assert.equal(cpu.a, 0x01);
  assert.equal(cpu.status & ST_C, ST_C);
  assert.equal(cpu.status & ST_V, 0);
  cpu.step(); cpu.step(); cpu.step();
  assert.equal(cpu.a, 0x80);
  assert.equal(cpu.status & ST_C, 0);
  assert.equal(cpu.status & ST_V, ST_V);
  cpu.step(); cpu.step(); cpu.step();
  assert.equal(cpu.a, 0xfe);
  assert.equal(cpu.status & ST_C, 0);
  cpu.step(); cpu.step(); cpu.step();
  assert.equal(cpu.a, 0x18);
  assert.equal(cpu.status & ST_C, ST_C);
});

test("page-cross penalty on ABS,X loads", () => {
  const cpu = new CPU6502();
  prog(cpu, [
    0xa2, 0x01,      // LDX #1
    0xbd, 0x00, 0x10, // LDA $1000,X -> $1001, no page cross
    0xbd, 0xff, 0x10, // LDA $10ff,X -> $1100, page cross
  ]);
  cpu.pc = 0x0400;
  cpu.step(); // LDX
  const c2 = cpu.step();
  const c3 = cpu.step();
  assert.equal(c2, 4);
  assert.equal(c3, 5);
});

test("BRK pushes B flag, forces I, returns via RTI", () => {
  const cpu = new CPU6502();
  prog(cpu, [
    0x58, // CLI
    0x00, // BRK (operand $00)
    0xea, 0xea, // NOP NOP (must not execute)
  ]);
  cpu.mem[0x0410] = 0x40; // RTI
  cpu.mem[0xfffe] = 0x10; // IRQ/BRK vector -> $0410
  cpu.mem[0xffff] = 0x04;
  cpu.pc = 0x0400;
  cpu.step(); // CLI
  cpu.step(); // BRK
  assert.equal(cpu.pc, 0x0410);
  assert.equal(cpu.status & ST_I, ST_I);
  // Status was pushed with B set: it sits at $01FB (sp ended at $FA).
  const pushedStatus = cpu.mem[0x0100 + cpu.sp + 1];
  assert.equal(pushedStatus & 0x10, 0x10); // B flag
  cpu.step(); // RTI restores flags and pc = after the BRK operand
  assert.equal(cpu.pc, 0x0403);
  assert.equal(cpu.status & ST_I, 0);
});

test("IRQ respects I flag, NMI does not", () => {
  const cpu = new CPU6502();
  prog(cpu, [0x78, 0xea, 0xea, 0x58]); // SEI; NOP; NOP; CLI
  cpu.mem[0x0410] = 0x40; // RTI
  cpu.mem[0xfffe] = 0x10; cpu.mem[0xffff] = 0x04; // IRQ -> $0410
  cpu.mem[0xfffa] = 0x10; cpu.mem[0xfffb] = 0x04; // NMI -> $0410
  cpu.pc = 0x0400;
  cpu.step(); // SEI
  cpu.requestIrq();
  cpu.step(); // NOP — IRQ must NOT fire (I set)
  assert.equal(cpu.pc, 0x0402);
  cpu.requestNmi();
  cpu.step(); // NMI fires even with I set, interrupting before the NOP at $0402
  assert.equal(cpu.pc, 0x0410);
  cpu.step(); // RTI -> back to $0402
  assert.equal(cpu.pc, 0x0402);
  assert.equal(cpu.status & ST_I, ST_I);
  cpu.step(); // NOP at $0402; pending IRQ still masked
  assert.equal(cpu.pc, 0x0403);
  cpu.step(); // CLI at $0403
  assert.equal(cpu.status & ST_I, 0);
  cpu.step(); // now the pending IRQ fires
  assert.equal(cpu.pc, 0x0410);
});

test("undocumented LAX/DCP/ISB behave per common convention", () => {
  const cpu = new CPU6502();
  cpu.mem[0x0020] = 0xc0;
  prog(cpu, [
    0xa7, 0x20, // LAX $20 -> A=X=$C0
    0xa9, 0x00, // LDA #0
    0xc7, 0x20, // DCP $20 -> mem=$BF; CMP: $00-$BF borrows (C=0), result $41 (N=0)
    0xe7, 0x20, // ISB $20 -> mem=$C0; SBC: $00-$C0 borrows
  ]);
  cpu.pc = 0x0400;
  cpu.step();
  assert.equal(cpu.a, 0xc0);
  assert.equal(cpu.x, 0xc0);
  cpu.step(); // LDA #0
  cpu.step(); // DCP
  assert.equal(cpu.mem[0x0020], 0xbf);
  assert.equal(cpu.status & ST_C, 0);
  assert.equal(cpu.status & ST_N, 0);
  cpu.step(); // ISB
  assert.equal(cpu.mem[0x0020], 0xc0);
  assert.equal(cpu.status & ST_C, 0);
});

test("JAM halts the core", () => {
  const cpu = new CPU6502();
  prog(cpu, [0x02, 0xea]); // JAM at $0400
  cpu.pc = 0x0400;
  cpu.step();
  assert.equal(cpu.halted, true);
  assert.equal(cpu.step(), 0); // no further execution
});