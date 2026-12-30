import { CheckCircle2, AlertTriangle } from 'lucide-react';

export interface WorkflowStepDef {
  id: number;
  label: string;
  hint: string;
}

export const WORKFLOW_STEPS: WorkflowStepDef[] = [
  { id: 1, label: '需求', hint: '设定串并电压、电芯规格与持续电流' },
  { id: 2, label: '电芯', hint: '拖拽排布、复制与翻转极性' },
  { id: 3, label: '支架', hint: '查看上下定位支架与间隙壁厚' },
  { id: 4, label: '汇流排', hint: '查看紫铜/纯镍排与电流走向' },
  { id: 5, label: 'BMS', hint: '查看保护板、B0–Bn 采样线与 NTC' },
  { id: 6, label: '箱体', hint: '调整形态配色与面板组件开孔' },
  { id: 7, label: '体检·BOM', hint: 'DFM 规则校验、报价与 CAD/SOP 导出' },
];

interface WorkflowStripProps {
  activeStep: number;
  onSelectStep: (step: number) => void;
  issueCount: number;
  hasFail: boolean;
}

export function WorkflowStrip({
  activeStep,
  onSelectStep,
  issueCount,
  hasFail,
}: WorkflowStripProps) {
  return (
    <nav
      aria-label="PACK 工艺流程导航"
      className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-(--border) bg-(--header) p-0.5"
    >
      {WORKFLOW_STEPS.map((step) => {
        const active = activeStep === step.id;
        const isAuditStep = step.id === 7;
        return (
          <button
            key={step.id}
            type="button"
            title={step.hint}
            onClick={() => onSelectStep(step.id)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-all whitespace-nowrap shrink-0 ${
              active
                ? 'bg-(--surface) text-(--accent) shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-(--accent-border)'
                : 'text-(--ink-2) hover:bg-(--surface)/70 hover:text-(--ink)'
            }`}
          >
            <span
              className={`font-mono-num text-[11px] font-semibold ${
                active ? 'text-(--accent)' : 'text-(--faint)'
              }`}
            >
              {step.id}
            </span>
            <span>{step.label}</span>
            {isAuditStep && (
              issueCount > 0 ? (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    hasFail ? 'text-(--fail)' : 'text-(--warn)'
                  }`}
                />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-(--pass)" />
              )
            )}
          </button>
        );
      })}
    </nav>
  );
}
