/**
 * 단식 코트 섞기 — 복식 수업에서 코트 몇 개를 단식으로 돌릴 때 무엇을 몇 경기 넣나(2026-11-26).
 *
 * 선생님은 코트 3개 중 하나를 단식으로 쓰면서 [+복식][+복식][+단식]을 손으로 눌렀다(한 수업 23번).
 * [다음 경기 채우기]·자동 채우기는 복식만 만들어서 쓸 수가 없었다. 단식 코트 수를 정해 두면
 * 채우기가 줄(경기 중 + 대기)의 종류 비율을 코트 비율에 맞춰 섞는다.
 * 어느 줄이 어느 코트로 가는지는 서버가 정한다(db/migrations/2026-11-26_single_courts.sql).
 *
 * 순수 계산이라 스토어(실제 채우기)와 화면(안내 문구·버튼 잠금)이 같은 답을 낸다.
 */
import type { TeamSize } from "./assignment-calculator";
import type { GenderCounts } from "./gender-split";
import { keepOutCount } from "./round-size";

export interface CourtMix {
  courts: number;
  singles: number;
}

/**
 * 섞기인가. 줄서기 + 복식 + 코트 + 단식 코트 1개 이상(코트 수 미만)일 때만.
 * 그 밖에는 null — 지금과 똑같이 한 종류로 채운다.
 */
export function courtMixOf(s?: {
  court_count?: number | null;
  single_courts?: number | null;
  match_type?: string | null;
  queue_mode?: string | null;
} | null): CourtMix | null {
  const courts = s?.court_count ?? 0;
  const singles = s?.single_courts ?? 0;
  if (!s || s.queue_mode === "simultaneous" || s.match_type === "single") return null;
  if (courts <= 0 || singles <= 0 || singles >= courts) return null;
  return { courts, singles };
}

/** 줄에 든 종류별 경기 수. d = 복식, s = 단식. */
export interface KindCounts {
  d: number;
  s: number;
}

/**
 * 다음 한 경기의 종류 — 넣은 뒤의 비율이 코트 비율(단식 S : 복식 N−S)에 더 가까워지는 쪽.
 * 같으면 복식. 코트 3·단식 1이면 복·단·복·복·단·복… 으로 간다.
 */
export function nextKind(q: KindCounts, mix: CourtMix): TeamSize {
  const t = q.d + q.s + 1;
  const wantS = mix.singles * t - mix.courts * q.s;
  const wantD = (mix.courts - mix.singles) * t - mix.courts * q.d;
  return wantS > wantD ? 1 : 2;
}

/**
 * 섞기의 [다음 경기 채우기] — 넣을 순서대로 종류 목록.
 *
 * 차례(nextKind)를 그대로 지킨다: 복식 코트가 비면 복식, 단식 코트가 비면 단식(2026-12-01).
 * 차례가 복식인데 4명이 안 되면 단식으로 빠지지 않고 멈춘다 — 빠지면 단식만 줄에 쌓이고
 * 단식 코트 하나 앞에서 기다리는 동안 복식 코트가 빈다(청림초 리그 11/27~12/1 단단·단단).
 *
 * 줄에 경기가 남아 있으면 복식 한 경기 분량(4명)은 밖에 남긴다(round-size.ts 와 같은 까닭).
 * 남길 몫을 채우느라 0경기가 되면, 5명 이상 놀고 있을 때 차례 종류로 한 경기는 넣는다.
 */
export function mixedRoundSizes(
  free: number,
  queued: KindCounts,
  mix: CourtMix,
  keep: number = queued.d + queued.s > 0 ? keepOutCount(4) : 0,
): TeamSize[] {
  const q = { ...queued };
  const out: TeamSize[] = [];
  let budget = free - keep;
  for (;;) {
    const t = nextKind(q, mix);
    if (t * 2 > budget) break;
    out.push(t);
    budget -= t * 2;
    if (t === 2) q.d++;
    else q.s++;
  }
  if (out.length === 0 && free > 4) {
    const t = nextKind(queued, mix);
    if (t * 2 <= free) out.push(t);
  }
  return out;
}

/** 줄 한 줄의 종류와 성별(남녀 따로일 때). 성별을 모르는 줄은 null — 남녀 양쪽에 센다. */
export interface QueuedKind {
  size: TeamSize;
  gender: "M" | "F" | null;
}

export function kindCounts(rows: QueuedKind[]): KindCounts {
  const c = { d: 0, s: 0 };
  for (const r of rows) {
    if (r.size === 2) c.d++;
    else c.s++;
  }
  return c;
}

/**
 * 남녀 따로 + 섞기 — 종류 차례는 줄 전체로 한 번만 정하고(코트는 남녀가 같이 쓴다),
 * 그 경기를 남는 인원이 많은 성별에 준다. 성별마다 따로 차례를 세면 남녀가 각자 남는
 * 2~3명으로 단식을 만들어 단식이 두 배가 됐다(2026-12-01).
 * 남기는 인원은 성별 인원에 비례(separateGamesKeepingOut 과 같은 규칙).
 * 미지정(u)은 쓰는 인원이 가장 많아지는 쪽에 붙인다.
 */
export function mixedSeparatePlan(
  free: GenderCounts,
  rows: QueuedKind[],
  mix: CourtMix,
): { m: TeamSize[]; f: TeamSize[]; uToM: number } {
  const queued = kindCounts(rows);
  const hasQueue = rows.length > 0;
  const used = (p: TeamSize[]) => p.reduce((n, t) => n + t * 2, 0);
  let best = { m: [] as TeamSize[], f: [] as TeamSize[], uToM: 0 };
  for (let a = 0; a <= free.u; a++) {
    const mFree = free.m + a;
    const fFree = free.f + free.u - a;
    const total = mFree + fFree;
    const keepOf = (n: number) => (hasQueue && total > 0 ? Math.ceil((keepOutCount(4) * n) / total) : 0);
    const budget = { m: mFree - keepOf(mFree), f: fFree - keepOf(fFree) };
    const m: TeamSize[] = [];
    const f: TeamSize[] = [];
    const q = { ...queued };
    for (;;) {
      const t = nextKind(q, mix);
      const g = budget.m >= budget.f ? (budget.m >= t * 2 ? "m" : budget.f >= t * 2 ? "f" : null)
        : budget.f >= t * 2 ? "f" : budget.m >= t * 2 ? "m" : null;
      if (!g) break;
      (g === "m" ? m : f).push(t);
      budget[g] -= t * 2;
      if (t === 2) q.d++;
      else q.s++;
    }
    if (m.length + f.length === 0 && total > 4) {
      const t = nextKind(queued, mix);
      const [big, small] = mFree >= fFree ? [m, f] : [f, m];
      const [bigFree, smallFree] = mFree >= fFree ? [mFree, fFree] : [fFree, mFree];
      if (bigFree >= t * 2) big.push(t);
      else if (smallFree >= t * 2) small.push(t);
    }
    const better =
      used(m) + used(f) > used(best.m) + used(best.f) ||
      (used(m) + used(f) === used(best.m) + used(best.f) && m.length + f.length > best.m.length + best.f.length);
    if (better) best = { m, f, uToM: a };
  }
  return best;
}

/** 안내 문구용 — 종류 목록을 "복식 3 · 단식 2" 로. */
export function sizesLabel(sizes: TeamSize[]): string {
  const d = sizes.filter((t) => t === 2).length;
  const s = sizes.length - d;
  return [d ? `복식 ${d}` : "", s ? `단식 ${s}` : ""].filter(Boolean).join(" · ");
}
