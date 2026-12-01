import { describe, expect, it } from "bun:test";
import { courtMixOf, mixedRoundSizes, mixedSeparatePlan, nextKind, sizesLabel, type QueuedKind } from "./court-mix";

const mix31 = { courts: 3, singles: 1 };

describe("courtMixOf — 섞기는 줄서기·복식·코트·단식 코트가 다 있을 때만", () => {
  it("코트 3·단식 1·복식 → 섞기", () => {
    expect(courtMixOf({ court_count: 3, single_courts: 1, match_type: "double" })).toEqual(mix31);
  });
  it("단식 코트가 없거나·코트를 안 세거나·단식 수업·다 같이면 지금 그대로(null)", () => {
    expect(courtMixOf({ court_count: 3, single_courts: null, match_type: "double" })).toBeNull();
    expect(courtMixOf({ court_count: 3, single_courts: 0, match_type: "double" })).toBeNull();
    expect(courtMixOf({ court_count: null, single_courts: 1, match_type: "double" })).toBeNull();
    expect(courtMixOf({ court_count: 3, single_courts: 1, match_type: "single" })).toBeNull();
    expect(courtMixOf({ court_count: 3, single_courts: 1, match_type: "double", queue_mode: "simultaneous" })).toBeNull();
    expect(courtMixOf({ court_count: 3, single_courts: 3, match_type: "double" })).toBeNull();
    expect(courtMixOf(null)).toBeNull();
  });
});

describe("nextKind — 줄의 비율을 코트 비율에 맞춘다", () => {
  it("코트 3·단식 1이면 복·단·복·복·단·복", () => {
    const q = { d: 0, s: 0 };
    const seq: number[] = [];
    for (let i = 0; i < 6; i++) {
      const t = nextKind(q, mix31);
      seq.push(t);
      if (t === 2) q.d++;
      else q.s++;
    }
    expect(seq).toEqual([2, 1, 2, 2, 1, 2]);
  });
  it("줄에 단식이 모자라면 단식", () => {
    expect(nextKind({ d: 4, s: 0 }, mix31)).toBe(1);
    expect(nextKind({ d: 0, s: 2 }, mix31)).toBe(2);
  });
});

describe("mixedRoundSizes — 섞기의 [다음 경기 채우기]", () => {
  it("수업 첫 채우기(줄 없음) 23명: 코트 비율 차례대로(복·단·복·복·단·복)", () => {
    const sizes = mixedRoundSizes(23, { d: 0, s: 0 }, mix31);
    expect(sizes).toEqual([2, 1, 2, 2, 1, 2]);
  });
  it("줄이 있으면 4명은 밖에 남기고, 차례가 복식인데 모자라면 단식으로 빠지지 않고 멈춘다", () => {
    // 13 − 4 = 9명. 줄 복2·단1 → 차례 복식(4) → 복3·단1 이면 단식(2) → 복3·단2 → 복식(4)은 3명이라 멈춤.
    expect(mixedRoundSizes(13, { d: 2, s: 1 }, mix31)).toEqual([2, 1]);
    // 청림초 12/1: 줄 복2·단2, 복식 하나 끝나 7명 놂 → 예전엔 단식, 이제 복식 하나.
    expect(mixedRoundSizes(7, { d: 1, s: 2 }, mix31)).toEqual([2]);
    expect(mixedRoundSizes(9, { d: 1, s: 2 }, mix31)).toEqual([2]);
  });
  it("남길 몫을 채우느라 0경기면, 방금 끝난 넷 말고도 놀고 있을 때 한 경기는 넣는다", () => {
    expect(mixedRoundSizes(5, { d: 2, s: 1 }, mix31)).toEqual([2]);
    expect(mixedRoundSizes(5, { d: 2, s: 0 }, mix31)).toEqual([1]);
    // 차례가 복식인데 5명뿐이어도 복식 하나(단식으로 빠지지 않음).
    expect(mixedRoundSizes(6, { d: 1, s: 1 }, mix31)).toEqual([2]);
    // 방금 끝난 넷(또는 그보다 적게)뿐이면 기다린다 — 끝난 친구들끼리 또 붙는다.
    expect(mixedRoundSizes(4, { d: 2, s: 1 }, mix31)).toEqual([]);
    expect(mixedRoundSizes(3, { d: 2, s: 0 }, mix31)).toEqual([]);
  });
});

describe("mixedSeparatePlan — 남녀 따로 + 섞기", () => {
  const count = (p: { m: number[]; f: number[] }) => {
    const all = [...p.m, ...p.f];
    return { d: all.filter((t) => t === 2).length, s: all.filter((t) => t === 1).length };
  };
  it("여 13·남 10, 줄 없음: 단식이 코트 비율(3경기 중 1)을 넘지 않는다", () => {
    const c = count(mixedSeparatePlan({ m: 10, f: 13, u: 0 }, [], mix31));
    expect(c.s * 2).toBeLessThanOrEqual(c.d);
    expect(c.d + c.s).toBeGreaterThanOrEqual(6);
  });
  it("종류 차례는 줄 전체로 센다 — 남녀가 각자 단식을 만들지 않는다", () => {
    const rows: QueuedKind[] = [
      { size: 2, gender: "M" }, { size: 1, gender: "F" }, { size: 1, gender: "M" },
    ];
    // 줄 복1·단2 → 복식 코트가 모자라다 → 복식만. 남 6·여 6(남김 2·2) → 복식 2.
    expect(count(mixedSeparatePlan({ m: 6, f: 6, u: 0 }, rows, mix31))).toEqual({ d: 2, s: 0 });
    // 복식 한 판 끝나 남2·여2 풀림, 다른 아이 남2·여1 → 예전엔 남단·여단, 이제 복식 하나 또는 대기.
    expect(count(mixedSeparatePlan({ m: 4, f: 3, u: 0 }, rows, mix31)).s).toBe(0);
  });
});
