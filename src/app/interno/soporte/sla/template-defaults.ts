import {
  SUPPORT_TICKET_PRIORITIES,
  statutoryHolidays,
  type SlaMinutesField,
  type SlaTemplateView,
} from "@/platform/support";

import type { TemplateFormValues } from "./actions";

export function holidayHintFor(now: Date): string {
  const year = now.getUTCFullYear() + 1;
  return `Una fecha AAAA-MM-DD por renglón, hasta 60. Los de la Ley Federal del Trabajo en ${year}, sin elecciones ni cambio de Ejecutivo: ${statutoryHolidays(year).join(", ")}.`;
}

export const EMPTY_TEMPLATE: TemplateFormValues = {
  name: "",
  minutes: {},
  workDays: ["1", "2", "3", "4", "5"],
  startTime: "09:00",
  endTime: "18:00",
  timeZone: "America/Mexico_City",
  holidays: "",
  contractual: false,
  makeDefault: false,
};

export function valuesOfTemplate(
  template: SlaTemplateView,
): TemplateFormValues {
  const minutes: Partial<Record<SlaMinutesField, string>> = {};
  for (const priority of SUPPORT_TICKET_PRIORITIES) {
    const key = priority.toLowerCase() as Lowercase<typeof priority>;
    minutes[`${key}First`] = String(
      template.targets[priority].firstResponseMinutes,
    );
    minutes[`${key}Resolution`] = String(
      template.targets[priority].resolutionMinutes,
    );
  }
  return {
    name: template.name,
    minutes,
    workDays: template.workDays.map(String),
    startTime: template.startTime,
    endTime: template.endTime,
    timeZone: template.timeZone,
    holidays: template.holidays.join("\n"),
    contractual: template.contractual,
    makeDefault: template.isDefault,
  };
}
