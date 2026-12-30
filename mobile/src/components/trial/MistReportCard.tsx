import React from 'react';

export interface ParsedDimensionScore {
  dimension: string;
  score: number;
  justification?: string;
  suggestion?: string;
}

export interface ParsedMistReport {
  strengths: string[];
  dimensions: ParsedDimensionScore[];
  summary?: string;
  overallScore?: number;
}

const STRENGTH_KEYS = ['strengths_01', 'strengths_02', 'strengths_03'] as const;

function collectNumberedStrengths(obj: Record<string, unknown>, target: string[]): void {
  for (const key of STRENGTH_KEYS) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      target.push(val.trim());
    }
  }
}

function toDimensionScore(
  obj: Record<string, unknown>,
  trimDimension: boolean
): ParsedDimensionScore | null {
  if (typeof obj.dimension !== 'string') return null;
  const dimension = trimDimension ? obj.dimension.trim() : obj.dimension;
  if (trimDimension && !dimension) return null;

  const raw = typeof obj.score === 'number' ? obj.score : Number(obj.score ?? 0);
  const score = Number.isFinite(raw) ? Math.min(10, Math.max(0, raw)) : 0;

  return {
    dimension,
    score,
    justification: typeof obj.justification === 'string' ? obj.justification : undefined,
    suggestion: typeof obj.suggestion === 'string' ? obj.suggestion : undefined,
  };
}

export function parseMistReport(rawReport: unknown): ParsedMistReport | null {
  if (!rawReport) return null;

  const listCandidate = Array.isArray(rawReport) ? rawReport
    : typeof rawReport === 'object' && Array.isArray((rawReport as Record<string, unknown>).items)
      ? ((rawReport as Record<string, unknown>).items as unknown[]) : null;

  if (listCandidate) {
    const strengths: string[] = [];
    const dimensions: ParsedDimensionScore[] = [];
    for (const item of listCandidate) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      collectNumberedStrengths(obj, strengths);
      const parsedDim = toDimensionScore(obj, true);
      if (parsedDim) dimensions.push(parsedDim);
    }
    if (strengths.length > 0 || dimensions.length > 0) {
      return { strengths, dimensions };
    }
  }

  if (typeof rawReport === 'object') {
    const obj = rawReport as Record<string, unknown>;
    const strengths: string[] = [];
    collectNumberedStrengths(obj, strengths);
    if (Array.isArray(obj.strengths)) {
      for (const s of obj.strengths) {
        if (typeof s === 'string' && s.trim()) strengths.push(s.trim());
      }
    }

    const dimensions: ParsedDimensionScore[] = [];
    if (Array.isArray(obj.dimensions)) {
      for (const d of obj.dimensions) {
        if (!d || typeof d !== 'object') continue;
        const parsedDim = toDimensionScore(d as Record<string, unknown>, false);
        if (parsedDim) dimensions.push(parsedDim);
      }
    }

    const summary = typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : undefined;
    const overallScore = typeof obj.overall_score === 'number' ? obj.overall_score : undefined;

    if (
      strengths.length === 0 &&
      dimensions.length === 0 &&
      summary === undefined &&
      overallScore === undefined
    ) {
      return null;
    }

    return {
      strengths,
      dimensions,
      summary,
      overallScore,
    };
  }

  return null;
}

const DimensionScoreRow: React.FC<{ dim: ParsedDimensionScore }> = ({ dim }) => (
  <div className="rounded-xl p-3 bg-[var(--md-sys-color-surface)] space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-bold text-[var(--md-sys-color-on-surface)]">{dim.dimension}</span>
      <span className="text-xs font-mono font-bold text-[var(--md-sys-color-primary)]">{dim.score} / 10</span>
    </div>
    <md-linear-progress value={dim.score} max={10} />
    {dim.justification && (
      <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
        评价：{dim.justification}
      </p>
    )}
    {dim.suggestion && (
      <p className="text-[11px] text-[var(--md-sys-color-primary)]">
        建议：{dim.suggestion}
      </p>
    )}
  </div>
);

export const MistReportCard: React.FC<{ report: ParsedMistReport }> = ({ report }) => (
  <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)]">练习复盘报告</h3>
      {typeof report.overallScore === 'number' && (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
          综合 {report.overallScore} 分
        </span>
      )}
    </div>

    {report.summary && (
      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {report.summary}
      </p>
    )}

    {report.strengths.length > 0 && (
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[var(--md-sys-color-primary)]">本次表现亮点</div>
        <ul className="space-y-1.5">
          {report.strengths.map((item, idx) => (
            <li key={idx} className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface)] bg-[var(--md-sys-color-primary-container)]/40 px-3 py-2 rounded-xl">
              {item}
            </li>
          ))}
        </ul>
      </div>
    )}

    {report.dimensions.length > 0 && (
      <div className="space-y-2 pt-1">
        <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
          四维能力评估（0–10 分）
        </div>
        {report.dimensions.map((dim, idx) => (
          <DimensionScoreRow key={`${dim.dimension}-${idx}`} dim={dim} />
        ))}
      </div>
    )}
  </div>
);
