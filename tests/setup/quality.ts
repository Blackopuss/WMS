import * as quality from "@/modules/quality";
import { producedOrigin } from "@/modules/registry";

type Rest<F> = F extends (...args: [...infer Head, infer _Port]) => infer R
  ? (...args: Head) => R
  : never;

export const getInspectionStart: Rest<typeof quality.getInspectionStart> = (
  actor,
  input,
) => quality.getInspectionStart(actor, input, producedOrigin);

export const startInspection: Rest<typeof quality.startInspection> = (
  actor,
  input,
) => quality.startInspection(actor, input, producedOrigin);

export const getInspection: Rest<typeof quality.getInspection> = (
  actor,
  inspectionId,
) => quality.getInspection(actor, inspectionId, producedOrigin);

export const decideInspection: Rest<typeof quality.decideInspection> = (
  actor,
  input,
) => quality.decideInspection(actor, input, producedOrigin);

export const reportVerifications: Rest<typeof quality.reportVerifications> = (
  actor,
  reportId,
) => quality.reportVerifications(actor, reportId, producedOrigin);

export const getQualityIndicators: Rest<typeof quality.getQualityIndicators> = (
  actor,
  options,
) => quality.getQualityIndicators(actor, options, producedOrigin);
