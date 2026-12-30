export type AssessmentStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';

export type ScaleOptionValue = string | number | boolean;

export type ScaleTextChoiceAnswer = {
  value: ScaleOptionValue;
  text?: string;
};

export type ScaleAnswerValue =
  | ScaleOptionValue
  | ScaleTextChoiceAnswer
  | Array<ScaleOptionValue | ScaleTextChoiceAnswer>
  | Record<string, string>
  | null;

export type ScaleAnswers = Record<string, ScaleAnswerValue | undefined>;

export interface AssessmentCatalogItem {
  batteryCode: string;
  title: string;
  subtitle?: string | null;
  duration: string;
  questionCount: number;
  isEnabled: boolean;
}

export interface ScaleSummaryDto {
  code: string;
  title: string;
  subtitle?: string;
  description: string;
  questionCount: number;
  estimatedMinutes: number;
  status: AssessmentStatus;
  answeredCount?: number;
  completionPercentage?: number;
  trialTimepoint?: string | null;
}

export interface ScaleDraftDto {
  scaleCode: string;
  answers: ScaleAnswers;
  updatedAt: number;
}

export interface ScaleOption {
  value: ScaleOptionValue;
  label: string;
  hasTextInput?: boolean;
  textInputPlaceholder?: string;
  textInputLabel?: string;
}

export interface AssessmentMatrixRow {
  key: string;
  label: string;
}

export interface ScaleQuestion {
  id: string;
  text: string;
  orderNum: number;
  type: string; // 'single_choice' | 'multiple_choice' | 'number' | 'slider' | 'text' | 'select' | 'date' | 'matrix_single'
  field?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  minLabel?: string;
  maxLabel?: string;
  options: ScaleOption[];
  sectionCode?: string;
  sectionTitle?: string;
  icon?: string;
  zeroOptionLabel?: string;
  required?: boolean;
  exclusiveOptions?: string[];
  matrixRows?: AssessmentMatrixRow[];
  multiline?: boolean;
}

export interface BatterySection {
  code: string;
  title: string;
  questionCount: number;
  orderNum: number;
}

export interface ScaleIntroItem {
  icon?: string;
  title: string;
  description: string;
}

export interface ScaleDetail {
  code: string;
  title: string;
  subtitle?: string;
  description: string;
  estimatedMinutes: number;
  instructions?: string;
  introItems?: ScaleIntroItem[];
  questions: ScaleQuestion[];
  sections?: BatterySection[];
  noPrefill?: boolean;
}

export interface SubmitScaleResponse {
  scaleCode: string;
  status: string;
  completedAt: string;
}

export interface ScaleSubmissionDto {
  scaleCode: string;
  status: string;
  completedAt: string;
  answers: ScaleAnswers;
  trialTimepoint?: string | null;
}
